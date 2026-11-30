//! Claude's drops → cuts. The built-in rule lives here, in code: Claude decides how many
//! takes of a re-recorded line stay; which ones is ours — the last.

use super::facts::Facts;
use super::lines::{Line, PartWords};
use super::ops;
use super::tighten::Tighten;
use crate::claude::picks::{Dropped, Kind, Picks};
use serde::Serialize;

/// The hover adds which take was kept ("· kept “…”"), so the reason doesn't say it again.
pub const EARLIER_TAKE: &str = "Earlier take";

/// Who made a cut: Claude, or one of our rules (the last take overriding Claude, the user's pause setting).
/// Tells "Claude was wrong" from "our rule was".
#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Claude,
    Rule,
}

/// What a cut takes out: a whole line, words inside a line that stays, or part of a pause. Word cuts sit inside
/// speech by design; the other two should start and end in silence.
#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Line,
    Words,
    Pause,
}

/// A proposed cut: line `line` = words `from..to` of part `part`, `s`–`e` seconds in that part's own time.
/// `instead`: the take of the same line that stays, when the cut is an earlier take.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Cut {
    pub line: u32,
    pub part: u32,
    pub from: usize,
    pub to: usize,
    pub s: f64,
    pub e: f64,
    pub reason: String,
    pub kind: Kind,
    pub source: Source,
    pub op: Op,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instead: Option<u32>,
}

/// Claude's picks after our rule, and the lines the rule dropped in Claude's place.
pub struct Decided {
    pub picks: Picks,
    pub by_rule: Vec<u32>,
}

/// In a group where Claude kept some take but not the last one, its latest kept take
/// hands the keep to the last take — unless the last take is a fragment: under half the kept take's words
/// ("Tak já." after a full sentence is a trailing start, not a retake). Then Claude's choice stands.
pub fn keep_last_takes(mut picks: Picks, groups: &[Vec<u32>], lines: &[Line]) -> Decided {
    let words = |id: u32| lines.iter().find(|l| l.id == id).map(|l| l.to - l.from);
    let mut by_rule = Vec::new();
    for group in groups {
        let last = *group.last().expect("groups have two or more takes");
        let Some(&latest_kept) = group.iter().rev().find(|&&id| !picks.dropped(id)) else { continue };
        if latest_kept == last {
            continue;
        }
        if let (Some(last_n), Some(kept_n)) = (words(last), words(latest_kept)) {
            if last_n * 2 < kept_n {
                continue;
            }
        }
        picks.drop.retain(|d| d.id != last);
        picks.drop.push(Dropped { id: latest_kept, reason: EARLIER_TAKE.into(), kind: Kind::Retake });
        by_rule.push(latest_kept);
    }
    Decided { picks, by_rule }
}

/// All of a run's cuts in play order: dropped lines, words cut from kept lines, tagged fillers, then pauses shortened as the
/// user's `tighten` setting asks, where nothing else cuts. Also the warnings for word cuts refused.
/// Times come from the words and the audio, never from Claude.
pub fn cuts(lines: &[Line], parts: &[PartWords], decided: &Decided, groups: &[Vec<u32>], facts: &Facts, tighten: Tighten) -> (Vec<Cut>, Vec<String>) {
    let picks = &decided.picks;
    let dropped: Vec<u32> = picks.drop.iter().map(|d| d.id).collect();
    let mut all = line_cuts(lines, decided, groups);
    let (words, skipped) = ops::word_cuts(lines, parts, &dropped, &picks.cut_words, facts);
    all.extend(words);
    let fillers = ops::filler_cuts(lines, parts, &dropped, facts, &all);
    all.extend(fillers);
    if let Some(rule) = tighten.rule() {
        let pauses = ops::pause_cuts(lines, &facts.pauses, rule, &all);
        all.extend(pauses);
    }
    // By line, not part id: lines run in play order, part ids need not.
    all.sort_by(|a, b| (a.line, a.s).partial_cmp(&(b.line, b.s)).expect("cut times are numbers"));
    (all, skipped)
}

/// One cut per dropped line, in line order. A line with another take that stays is a retake, whatever Claude
/// called it: the app knows the groups.
fn line_cuts(lines: &[Line], decided: &Decided, groups: &[Vec<u32>]) -> Vec<Cut> {
    let Decided { picks, by_rule } = decided;
    lines
        .iter()
        .filter_map(|l| picks.drop.iter().find(|d| d.id == l.id).map(|d| (l, d)))
        .map(|(l, d)| {
            let instead = kept_take(l.id, picks, groups);
            Cut {
                line: l.id,
                part: l.part,
                from: l.from,
                to: l.to,
                s: l.s,
                e: l.e,
                reason: d.reason.clone(),
                kind: if instead.is_some() { Kind::Retake } else { d.kind },
                source: if by_rule.contains(&l.id) { Source::Rule } else { Source::Claude },
                op: Op::Line,
                instead,
            }
        })
        .collect()
}

/// The take that stays in the dropped line's group: its latest kept take. None outside a group, or if all went.
fn kept_take(line: u32, picks: &Picks, groups: &[Vec<u32>]) -> Option<u32> {
    let group = groups.iter().find(|g| g.contains(&line))?;
    group.iter().rev().find(|&&id| !picks.dropped(id)).copied()
}

#[cfg(test)]
mod tests {
    use super::super::facts::Pause;
    use super::super::lines::{sample::part, split};
    use super::*;
    use crate::claude::picks::WordCut;

    fn picks(drop: &[u32]) -> Picks {
        let drop = drop.iter().map(|&id| Dropped { id, reason: "claude".into(), kind: Kind::Stumble }).collect();
        Picks { drop, ..Default::default() }
    }

    /// Cuts of the lines in `parts`, with no facts found.
    fn line_cuts_of(parts: &[PartWords], d: &Decided, groups: &[Vec<u32>]) -> Vec<Cut> {
        cuts(&split(parts), parts, d, groups, &Facts::default(), Tighten::Off).0
    }

    /// The dropped lines, sorted; every other line stays.
    fn sorted(d: &Decided) -> Vec<u32> {
        let mut drop: Vec<u32> = d.picks.drop.iter().map(|d| d.id).collect();
        drop.sort_unstable();
        drop
    }

    #[test]
    fn an_earlier_take_kept_over_the_last_is_swapped() {
        let d = keep_last_takes(picks(&[3]), &[vec![2, 3]], &[]);
        assert_eq!(sorted(&d), [2]);
        assert_eq!(d.picks.drop[0].reason, EARLIER_TAKE);
        assert_eq!(d.by_rule, [2], "the rule, not Claude, dropped take 2");
    }

    #[test]
    fn each_cut_says_who_made_it_and_which_take_stayed() {
        // Lines: 1 "Hi." · 2, 3, 4 three takes · 5 "Um." (a fumble outside any group).
        let parts = [part(1, "Hi. Take a. Take b. Take c. Um.")];
        let groups = [vec![2, 3, 4]];
        let d = keep_last_takes(picks(&[2, 4, 5]), &groups, &split(&parts)); // Claude kept take 3: the rule moves it to 4
        let got: Vec<_> = line_cuts_of(&parts, &d, &groups).iter().map(|c| (c.line, c.source, c.instead, c.kind)).collect();
        // Claude called take 2 a stumble; another take stays, so the app calls it a retake.
        assert_eq!(got, [(2, Source::Claude, Some(4), Kind::Retake), (3, Source::Rule, Some(4), Kind::Retake), (5, Source::Claude, None, Kind::Stumble)]);
    }

    #[test]
    fn no_take_stays_when_claude_drops_them_all() {
        let parts = [part(1, "Take a. Take b.")];
        let groups = [vec![1, 2]];
        let d = keep_last_takes(picks(&[1, 2]), &groups, &[]);
        assert!(line_cuts_of(&parts, &d, &groups).iter().all(|c| c.instead.is_none()));
    }

    #[test]
    fn word_and_pause_cuts_join_the_line_cuts_in_play_order() {
        let parts = [part(1, "Take one. So um yes.")];
        let mut p = picks(&[1]);
        p.cut_words = vec![WordCut { line: 2, from: 2, to: 2, text: "um".into(), kind: Kind::Filler, reason: "Filler".into() }];
        let facts = Facts { pauses: vec![Pause { part: 1, line: 2, after_word: None, s: 2.4, e: 4.0 }], ..Default::default() };
        let d = Decided { picks: p, by_rule: vec![] };
        let (got, skipped) = cuts(&split(&parts), &parts, &d, &[], &facts, Tighten::Natural);
        assert_eq!(got.iter().map(|c| (c.line, c.kind)).collect::<Vec<_>>(), [(1, Kind::Stumble), (2, Kind::Filler), (2, Kind::Pause)]);
        assert!(skipped.is_empty());
        assert_eq!(got[2].source, Source::Rule, "the user's setting cut the pause, not Claude");
        assert_eq!(cuts(&split(&parts), &parts, &d, &[], &facts, Tighten::Off).0.len(), 2, "off keeps every pause");
    }

    #[test]
    fn a_short_fragment_last_does_not_overrule_a_full_sentence() {
        // Real call: Claude kept the full sentence (7 words) and dropped the trailing fragment (2 words).
        let lines = split(&[part(1, "Dobře, tak já jsem to připravím večer. Tak já.")]);
        let d = keep_last_takes(picks(&[2]), &[vec![1, 2]], &lines);
        assert_eq!(sorted(&d), [2]);
        assert!(d.by_rule.is_empty(), "Claude's choice stands");
    }

    #[test]
    fn a_retake_of_half_the_words_or_more_still_wins() {
        let lines = split(&[part(1, "Then the eggs go in the pan. Then the eggs go.")]);
        assert_eq!(sorted(&keep_last_takes(picks(&[2]), &[vec![1, 2]], &lines)), [1]);
    }

    #[test]
    fn claudes_choice_stands_when_it_kept_the_last_take() {
        assert_eq!(sorted(&keep_last_takes(picks(&[1, 2]), &[vec![1, 2, 3]], &[])), [1, 2]);
    }

    #[test]
    fn claude_may_keep_both_when_they_only_sound_alike() {
        assert!(sorted(&keep_last_takes(picks(&[]), &[vec![1, 2]], &[])).is_empty());
    }

    #[test]
    fn claude_may_drop_every_take() {
        assert_eq!(sorted(&keep_last_takes(picks(&[1, 2]), &[vec![1, 2]], &[])), [1, 2]);
    }

    #[test]
    fn of_three_takes_the_latest_kept_one_moves_to_the_last() {
        // Claude kept takes 1 and 2: it wanted two lines; the rule keeps 1 and 3.
        assert_eq!(sorted(&keep_last_takes(picks(&[3]), &[vec![1, 2, 3]], &[])), [2]);
    }

    #[test]
    fn dropped_lines_become_cuts_with_word_ranges_and_times() {
        let parts = [part(1, "Take one. Take two."), part(2, "Bye now.")];
        let dropped = vec![Dropped { id: 3, reason: "fumble".into(), kind: Kind::Stumble }, Dropped { id: 1, reason: "earlier take".into(), kind: Kind::Other }];
        let d = Decided { picks: Picks { drop: dropped, ..Default::default() }, by_rule: vec![] };
        let cut = |line, part, reason: &str, kind| Cut { line, part, from: 0, to: 2, s: 0.0, e: 0.9, reason: reason.into(), kind, source: Source::Claude, op: Op::Line, instead: None };
        assert_eq!(line_cuts_of(&parts, &d, &[]), [cut(1, 1, "earlier take", Kind::Other), cut(3, 2, "fumble", Kind::Stumble)], "outside a group, Claude's kind stands");
    }
}
