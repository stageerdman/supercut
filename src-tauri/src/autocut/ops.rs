//! Cut operations → cuts. Claude names words by position; the user's tighten setting names a pause rule.
//! The app turns both into exact times from the words and the real pauses, and refuses what doesn't fit.

use super::decide::{Cut, Op, Source};
use super::facts::{self, Facts, Pause};
use super::lines::{Line, PartWords};
use super::tighten::ShortenPauses;
use crate::claude::picks::{Kind, WordCut};

/// Never shorten a pause to less than this: the cut would sound like a jump.
const MIN_KEEP_S: f64 = 0.15;

/// Word cuts that pass, plus a warning per one refused (a dropped line, or words that aren't what Claude read).
/// Words the app tagged as fillers are a filler cut, whatever Claude called them.
pub fn word_cuts(lines: &[Line], parts: &[PartWords], dropped: &[u32], asked: &[WordCut], facts: &Facts) -> (Vec<Cut>, Vec<String>) {
    let mut cuts = Vec::new();
    let mut skipped = Vec::new();
    for wc in asked {
        let line = lines.iter().find(|l| l.id == wc.line).expect("picks::parse checked the line");
        let Some(wc) = &guarded(line, wc, facts) else { continue };
        let tagged = facts.of_line(wc.line).is_some_and(|f| (wc.from..=wc.to).all(|w| f.fillers.contains(&w)));
        match word_cut(line, parts, dropped, wc) {
            Ok(cut) if tagged => cuts.push(Cut { kind: Kind::Filler, ..cut }),
            Ok(cut) => cuts.push(cut),
            Err(why) => skipped.push(format!("Skipped “{}” in line {}: {why}", wc.text, wc.line)),
        }
    }
    (cuts, skipped)
}

/// Claude's word cut, kept from taking words that carry the sentence (eval case 06):
/// - one copy of an emphasis double ("really really") stays: the cut is left out, quietly, as it was never needed;
/// - a cut around a tagged filler loses the untagged words at its edges ("So um" → "um"): the sentence's first word stays.
/// Positions or text that don't fit are left for `word_cut` to refuse.
fn guarded(line: &Line, wc: &WordCut, facts: &Facts) -> Option<WordCut> {
    let tokens = facts::words_of(line);
    if wc.from < 1 || wc.to < wc.from || wc.to > tokens.len() {
        return Some(wc.clone());
    }
    let cut = wc.from..=wc.to;
    if cut.clone().any(|w| facts::emphasis_twin(&tokens, w).is_some_and(|twin| !cut.contains(&twin))) {
        return None;
    }
    let fillers = facts.of_line(wc.line).map(|f| f.fillers.as_slice()).unwrap_or_default();
    let (Some(&first), Some(&last)) = (fillers.iter().find(|&&w| cut.contains(&w)), fillers.iter().rev().find(|&&w| cut.contains(&w))) else {
        return Some(wc.clone());
    };
    if (first, last) == (wc.from, wc.to) {
        return Some(wc.clone());
    }
    let said: Vec<&str> = line.text.split_whitespace().collect();
    let read: Vec<String> = wc.text.split_whitespace().map(super::similar::token).collect();
    if read != tokens[wc.from - 1..wc.to] {
        return Some(wc.clone());
    }
    let text = said[first - 1..last].join(" ");
    Some(WordCut { from: first, to: last, text, ..wc.clone() })
}

/// Every tagged filler (a pure hesitation sound) in a line that stays, cut by the app, except where another
/// cut already covers it. Claude no longer has to list each "um".
pub fn filler_cuts(lines: &[Line], parts: &[PartWords], dropped: &[u32], facts: &Facts, taken: &[Cut]) -> Vec<Cut> {
    let free = |c: &Cut| !taken.iter().any(|t| t.part == c.part && t.s < c.e && c.s < t.e);
    facts
        .lines
        .iter()
        .flat_map(|f| f.fillers.iter().map(move |&w| (f.line, w)))
        .filter_map(|(id, w)| {
            let line = lines.iter().find(|l| l.id == id).expect("facts are found in these lines");
            let text = facts::words_of(line).get(w - 1)?.clone();
            let ask = WordCut { line: id, from: w, to: w, text, kind: Kind::Filler, reason: "Filler".into() };
            word_cut(line, parts, dropped, &ask).ok()
        })
        .filter(free)
        .map(|c| Cut { source: Source::Rule, ..c })
        .collect()
}

fn word_cut(line: &Line, parts: &[PartWords], dropped: &[u32], wc: &WordCut) -> Result<Cut, &'static str> {
    if dropped.contains(&line.id) {
        return Err("the whole line goes");
    }
    let tokens = facts::words_of(line);
    if tokens.len() != line.to - line.from {
        return Err("its words can't be counted");
    }
    let said = tokens[wc.from - 1..wc.to].join(" ");
    let read: Vec<String> = wc.text.split_whitespace().map(super::similar::token).collect();
    if said != read.join(" ") {
        return Err("the words there are different");
    }
    let part = parts.iter().find(|p| p.id == line.part).expect("lines come from these parts");
    let (from, to) = (line.from + wc.from - 1, line.from + wc.to);
    let (s, e) = (part.words[from].s, part.words[to - 1].e);
    Ok(Cut { line: line.id, part: line.part, from, to, s, e, reason: wc.reason.clone(), kind: wc.kind, source: Source::Claude, op: Op::Words, instead: None })
}

/// Every pause of `min_s` or more, shortened to `keep_s` (half before, half after the cut), except where
/// another cut already covers it.
pub fn pause_cuts(lines: &[Line], pauses: &[Pause], rule: ShortenPauses, taken: &[Cut]) -> Vec<Cut> {
    let keep = rule.keep_s.max(MIN_KEEP_S);
    pauses
        .iter()
        .filter(|p| p.seconds() >= rule.min_s.max(keep))
        .filter_map(|p| {
            let (s, e) = (p.s + keep / 2.0, p.e - keep / 2.0);
            let free = !taken.iter().any(|c| c.part == p.part && c.s < e && s < c.e);
            free.then(|| pause_cut(lines, p, s, e))
        })
        .filter(|c| c.e > c.s)
        .collect()
}

fn pause_cut(lines: &[Line], p: &Pause, s: f64, e: f64) -> Cut {
    let line = lines.iter().find(|l| l.id == p.line).expect("pauses are placed in lines");
    let at = line.from + p.after_word.unwrap_or(line.to - line.from);
    Cut { line: p.line, part: p.part, from: at, to: at, s, e, reason: "Long pause".into(), kind: Kind::Pause, source: Source::Rule, op: Op::Pause, instead: None }
}

#[cfg(test)]
mod tests {
    use super::super::lines::{sample::part, split};
    use super::*;

    fn ask(line: u32, from: usize, to: usize, text: &str) -> WordCut {
        WordCut { line, from, to, text: text.into(), kind: Kind::Filler, reason: "Filler".into() }
    }

    #[test]
    fn a_word_cut_takes_the_words_times() {
        let parts = [part(1, "Hi. So um we start.")]; // "So" 0.5 · "um" 1.0–1.4
        let (cuts, skipped) = word_cuts(&split(&parts), &parts, &[], &[ask(2, 2, 2, "um")], &Facts::default());
        assert!(skipped.is_empty());
        assert_eq!((cuts[0].from, cuts[0].to, cuts[0].s, cuts[0].e, cuts[0].kind), (2, 3, 1.0, 1.4, Kind::Filler));
    }

    #[test]
    fn tagged_fillers_are_a_filler_cut_whatever_claude_called_them() {
        let parts = [part(1, "So um we we start.")];
        let facts = Facts { lines: vec![facts::LineFacts { line: 1, fillers: vec![2], ..Default::default() }], ..Default::default() };
        let other = |from, to, text| WordCut { kind: Kind::Other, ..ask(1, from, to, text) };
        let (cuts, _) = word_cuts(&split(&parts), &parts, &[], &[other(2, 2, "um"), other(3, 3, "we")], &facts);
        assert_eq!(cuts.iter().map(|c| c.kind).collect::<Vec<_>>(), [Kind::Filler, Kind::Other], "an untagged word keeps Claude's kind");
    }

    #[test]
    fn one_copy_of_an_emphasis_double_is_never_cut() {
        // Eval case 06 run 2: "really" of "I really really like" cut as a "stuttered repeat".
        let parts = [part(1, "I really really like it.")];
        let stumble = |from, to, text| WordCut { kind: Kind::Stumble, ..ask(1, from, to, text) };
        let (cuts, skipped) = word_cuts(&split(&parts), &parts, &[], &[stumble(2, 2, "really"), stumble(3, 3, "really")], &Facts::default());
        assert!(cuts.is_empty() && skipped.is_empty(), "{cuts:?} {skipped:?}");
        let (cuts, _) = word_cuts(&split(&parts), &parts, &[], &[stumble(4, 4, "like")], &Facts::default());
        assert_eq!(cuts.len(), 1, "other words of the line may still go");
    }

    #[test]
    fn a_cut_around_a_tagged_filler_keeps_the_words_at_its_edges() {
        // Eval case 06 run 2: "So um" cut as one filler; "So" starts the sentence and stays.
        let parts = [part(1, "So, um, the app has three screens.")]; // "So," 0.0–0.4 · "um," 0.5–0.9
        let facts = Facts { lines: vec![facts::LineFacts { line: 1, fillers: vec![2], ..Default::default() }], ..Default::default() };
        let (cuts, skipped) = word_cuts(&split(&parts), &parts, &[], &[ask(1, 1, 2, "So, um,")], &facts);
        assert!(skipped.is_empty(), "{skipped:?}");
        assert_eq!((cuts[0].from, cuts[0].to, cuts[0].s, cuts[0].e, cuts[0].kind), (1, 2, 0.5, 0.9, Kind::Filler));
        let (cuts, _) = word_cuts(&split(&parts), &parts, &[], &[ask(1, 3, 4, "the app")], &facts);
        assert_eq!((cuts[0].from, cuts[0].to), (2, 4), "a cut without a filler is Claude's as it is");
    }

    #[test]
    fn tagged_fillers_in_kept_lines_are_cut_once_by_the_app() {
        let parts = [part(1, "So um we start. Uh bye.")]; // "um" 0.5–0.9 · "Uh" 2.0–2.4
        let lines = split(&parts);
        let tag = |line, fillers| facts::LineFacts { line, fillers, ..Default::default() };
        let facts = Facts { lines: vec![tag(1, vec![2]), tag(2, vec![1])], ..Default::default() };
        let got = filler_cuts(&lines, &parts, &[2], &facts, &[]);
        assert_eq!(got.iter().map(|c| (c.line, c.s, c.e, c.kind, c.source)).collect::<Vec<_>>(), [(1, 0.5, 0.9, Kind::Filler, Source::Rule)], "line 2 is dropped");
        assert!(filler_cuts(&lines, &parts, &[2], &facts, &got).is_empty(), "already cut by Claude: not cut twice");
    }

    #[test]
    fn a_word_cut_that_names_other_words_or_a_dropped_line_is_skipped() {
        let parts = [part(1, "So um we start.")];
        let lines = split(&parts);
        let none = Facts::default();
        let (cuts, skipped) = word_cuts(&lines, &parts, &[], &[ask(1, 3, 3, "um")], &none);
        assert!(cuts.is_empty() && skipped[0].contains("different"), "{skipped:?}");
        let (cuts, skipped) = word_cuts(&lines, &parts, &[1], &[ask(1, 2, 2, "um,")], &none);
        assert!(cuts.is_empty() && skipped[0].contains("whole line"), "{skipped:?}");
    }

    #[test]
    fn long_pauses_shrink_to_what_is_kept_and_short_ones_stay() {
        let lines = split(&[part(1, "One. Two. Three.")]);
        let pause = |line, s, e| Pause { part: 1, line, after_word: None, s, e };
        let pauses = [pause(1, 0.5, 2.5), pause(2, 3.0, 3.5)];
        let cuts = pause_cuts(&lines, &pauses, ShortenPauses { min_s: 0.8, keep_s: 0.5 }, &[]);
        assert_eq!(cuts.len(), 1);
        assert_eq!((cuts[0].s, cuts[0].e, cuts[0].from, cuts[0].kind), (0.75, 2.25, 1, Kind::Pause));
    }

    #[test]
    fn a_pause_already_inside_a_cut_is_left_alone_and_keep_has_a_floor() {
        let lines = split(&[part(1, "One. Two.")]);
        let pauses = [Pause { part: 1, line: 1, after_word: None, s: 0.4, e: 2.4 }];
        let rule = ShortenPauses { min_s: 0.5, keep_s: 0.0 };
        let got = pause_cuts(&lines, &pauses, rule, &[]);
        assert!((got[0].s - 0.475).abs() < 1e-9, "keeps at least 0.15 s");
        assert!(pause_cuts(&lines, &pauses, rule, &got).is_empty());
    }
}
