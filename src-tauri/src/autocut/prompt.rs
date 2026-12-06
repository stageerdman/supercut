//! What Claude reads: the editing rules (system prompt) and the numbered lines.

use super::facts::{Facts, Unheard};
use super::lines::Line;

pub const RULES: &str = "You edit spoken video transcripts. You get numbered lines. \
List the lines to drop; every line you don't list stays. Give every drop a short reason (a few words the user reads next to the cut; the user never sees line numbers, so don't mention them). \
Drop: earlier takes of a line that was said again (keep the last take), false starts, and obvious fumbles \
(a line abandoned midway, a stumble that is said again right after). \
Keep everything else, even casual speech: never drop something that isn't said again. \
Lines that look like takes of one line are listed after the transcript (\"2 broken off\": take 2 was abandoned midway). They are hints: \
lines that only sound alike but say different things both stay. Answer with line numbers only.\n\n\
You may also list a few lines under check, where the user should listen or decide: \
two takes nearly as good as each other, a line you almost cut or almost kept (an aside, a tangent), \
or speech you couldn't make out. Never use check to explain a cut, and don't flag emphasis you kept. \
Zero is the normal answer: at most one per 3 minutes of speech and never more than 5. \
Each why is one plain line under 70 characters that says what to do, like \"Two good takes. I kept the second. Listen to both?\" \
Leave color out unless the user's rules ask for a note colour (yellow, red, blue, violet or teal).\n\n\
The app measured some facts and shows them as tags after a line: [filler 2,5] (words 2 and 5 are fillers), \
[repeat 1-2=3-4] (words 1–2 said again as 3–4), [false start] (likely abandoned, said again next), \
[pause 1.8 s after word 3] (a long silence mid-sentence: often the speaker lost the thread, look at what follows), \
[unheard 1.4 s after word 3: \"maybe\"] (speech the transcript has no words for, with what a second listen heard, if anything): \
if it's in a line you keep, list that line under check. Tags are hints; you judge. \
Give every drop a kind: stumble (a false start, fumble or stutter), filler or other; the app marks retakes itself. \
In lines you keep, you may cut words with cut_words: line, from and to (word positions as counted in that line, from 1), \
text (exactly those words), kind and reason. Use it for fillers and stutters that add nothing; \
keep repetition said on purpose for emphasis, and keep fillers that carry meaning. \
The app shortens long pauses itself: never cut a pause.";

/// The built-in rules, then the user's own rules (feature "Custom AI editing rules"), which win where they differ.
pub fn system(custom: &[String]) -> String {
    if custom.is_empty() {
        return RULES.to_owned();
    }
    let mine: String = custom.iter().map(|r| format!("\n- {r}")).collect();
    format!("{RULES}\n\nThe user's own rules. Follow them; where they differ from the rules above, they win:{mine}")
}

/// "1: text" per line with the facts found as tags after it, then the groups found by `similar::groups`.
pub fn transcript(lines: &[Line], groups: &[Vec<u32>], facts: &Facts) -> String {
    let grouped = |id| groups.iter().any(|g| g.contains(&id));
    let mut out: String = lines.iter().map(|l| format!("{}: {}{}\n", l.id, l.text, tags(l.id, facts, grouped(l.id)))).collect();
    if !groups.is_empty() {
        let list = |g: &Vec<u32>| group(g, facts);
        out += &format!("\nLook like takes of one line: {}\n", groups.iter().map(list).collect::<Vec<_>>().join(" · "));
    }
    out
}

/// "2, 3, 4 (2 broken off)": the takes, and which were false starts (one fact, shown once).
fn group(takes: &[u32], facts: &Facts) -> String {
    let list = |ids: Vec<u32>| ids.iter().map(u32::to_string).collect::<Vec<_>>().join(", ");
    let broken: Vec<u32> = takes.iter().copied().filter(|&id| facts.of_line(id).is_some_and(|f| f.false_start)).collect();
    let takes = list(takes.to_vec());
    if broken.is_empty() { takes } else { format!("{takes} ({} broken off)", list(broken)) }
}

/// Silences inside a sentence this long may be a stumble: Claude sees them. Shorter ones, and those between
/// sentences, are the app's to shorten and would only cost tokens.
const STUMBLE_PAUSE_S: f64 = 1.5;

/// " [filler 2,5] [repeat 1-2=3-4] [false start] [pause 1.8 s after word 3]", only what was found.
/// A false start in a take group is told in the group list instead.
fn tags(line: u32, facts: &Facts, grouped: bool) -> String {
    let mut tags = Vec::new();
    if let Some(f) = facts.of_line(line) {
        if !f.fillers.is_empty() {
            tags.push(format!("filler {}", f.fillers.iter().map(usize::to_string).collect::<Vec<_>>().join(",")));
        }
        tags.extend(f.repeats.iter().map(|r| format!("repeat {}={}", span(r.first), span(r.again))));
        if f.false_start && !grouped {
            tags.push("false start".into());
        }
    }
    let stumbles = facts.pauses_in(line).filter(|p| p.seconds() >= STUMBLE_PAUSE_S);
    tags.extend(stumbles.filter_map(|p| p.after_word.map(|w| format!("pause {:.1} s after word {w}", p.seconds()))));
    tags.extend(facts.unheard_in(line).map(unheard));
    tags.iter().map(|t| format!(" [{t}]")).collect()
}

/// Longer guesses cost tokens and say no more about whether to listen.
const GUESS_CHARS: usize = 40;

/// "unheard 1.4 s after word 3: \"ale to\"" or "unheard 1.4 s at the end".
fn unheard(u: &Unheard) -> String {
    let at = u.after_word.map_or("at the end".into(), |w| format!("after word {w}"));
    let guess = u.guess.as_deref().map_or(String::new(), |g| format!(": \"{}\"", short(&g.replace('"', "'"))));
    format!("unheard {:.1} s {at}{guess}", u.seconds())
}

fn short(text: &str) -> String {
    match text.char_indices().nth(GUESS_CHARS) {
        Some((cut, _)) => format!("{}…", &text[..cut]),
        None => text.into(),
    }
}

fn span((a, b): (usize, usize)) -> String {
    if a == b { a.to_string() } else { format!("{a}-{b}") }
}

#[cfg(test)]
mod tests {
    use super::super::facts::{LineFacts, Pause, Repeat};
    use super::super::lines::{sample::part, split};
    use super::*;

    #[test]
    fn lines_are_numbered_and_groups_listed() {
        let lines = split(&[part(1, "Hi. Hi again. Bye.")]);
        let none = Facts::default();
        assert_eq!(transcript(&lines, &[vec![1, 2]], &none), "1: Hi.\n2: Hi again.\n3: Bye.\n\nLook like takes of one line: 1, 2\n");
        assert_eq!(transcript(&lines, &[], &none), "1: Hi.\n2: Hi again.\n3: Bye.\n");
    }

    #[test]
    fn facts_are_tags_after_their_line() {
        let lines = split(&[part(1, "So um we we go. Bye.")]);
        let facts = Facts {
            lines: vec![LineFacts { line: 1, fillers: vec![2], repeats: vec![Repeat { first: (3, 3), again: (4, 4) }], false_start: true }],
            pauses: vec![
                Pause { part: 1, line: 1, after_word: Some(3), s: 1.0, e: 2.8 },
                Pause { part: 1, line: 1, after_word: Some(4), s: 3.0, e: 3.6 },
                Pause { part: 1, line: 1, after_word: None, s: 4.0, e: 6.0 },
            ],
            ..Default::default()
        };
        let want = "1: So um we we go. [filler 2] [repeat 3=4] [false start] [pause 1.8 s after word 3]\n2: Bye.\n";
        assert_eq!(transcript(&lines, &[], &facts), want, "only long silences mid-sentence are shown");
    }

    fn spot(after_word: Option<usize>, s: f64, e: f64, guess: Option<&str>) -> Unheard {
        Unheard { part: 1, line: 1, after_word, s, e, guess: guess.map(Into::into) }
    }

    fn tagged(unheard: Vec<Unheard>) -> String {
        transcript(&split(&[part(1, "So we go on.")]), &[], &Facts { unheard, ..Default::default() })
    }

    #[test]
    fn strong_unheard_spots_are_tags_after_their_line() {
        assert_eq!(tagged(vec![spot(Some(3), 1.0, 2.4, None)]), "1: So we go on. [unheard 1.4 s after word 3]\n");
        assert_eq!(
            tagged(vec![spot(Some(3), 1.0, 2.4, Some("ale to"))]),
            "1: So we go on. [unheard 1.4 s after word 3: \"ale to\"]\n"
        );
        assert_eq!(tagged(vec![spot(None, 3.0, 4.0, None)]), "1: So we go on. [unheard 1.0 s at the end]\n");
    }

    #[test]
    fn a_long_guess_is_cut_to_40_characters_and_keeps_the_tag_quoted() {
        let long = "ale to \"bylo\" opravdu hodně dlouhé a tohle je moc";
        let got = tagged(vec![spot(Some(1), 0.5, 1.1, Some(long))]);
        assert_eq!(got, "1: So we go on. [unheard 0.6 s after word 1: \"ale to 'bylo' opravdu hodně dlouhé a toh…\"]\n");
    }

    #[test]
    fn a_false_start_in_a_group_is_told_once_in_the_group_list() {
        let lines = split(&[part(1, "Hi. So we. So we go. Bye.")]);
        let facts = Facts { lines: vec![LineFacts { line: 2, false_start: true, ..Default::default() }], ..Default::default() };
        let want = "1: Hi.\n2: So we.\n3: So we go.\n4: Bye.\n\nLook like takes of one line: 2, 3 (2 broken off)\n";
        assert_eq!(transcript(&lines, &[vec![2, 3]], &facts), want);
    }

    #[test]
    fn the_rules_explain_the_operations() {
        for rule in ["cut_words", "shortens long pauses itself", "never cut a pause", "emphasis", "broken off", "don't flag emphasis you kept"] {
            assert!(RULES.contains(rule), "missing: {rule}");
        }
    }

    #[test]
    fn the_rules_say_when_to_ask_for_a_check_and_how_rarely() {
        for rule in ["unheard", "list that line under check", "Never use check to explain a cut", "don't flag emphasis you kept", "Zero is the normal answer", "one per 3 minutes", "never more than 5", "under 70 characters"] {
            assert!(RULES.contains(rule), "missing: {rule}");
        }
    }

    /// The schema carries no descriptions: in the eval they competed with these rules (fillers became notes,
    /// a fumble stayed). The rules are the one place that says when and how to use each field.
    #[test]
    fn the_rules_describe_every_answer_field() {
        for field in ["drop", "reason", "kind", "check", "why", "color", "cut_words", "from and to", "text"] {
            assert!(RULES.contains(field), "missing: {field}");
        }
        assert!(!crate::claude::picks::schema().to_string().contains("description"));
    }

    #[test]
    fn custom_rules_come_after_the_built_in_ones() {
        assert_eq!(system(&[]), RULES);
        let s = system(&["Never cut jokes.".into(), "Keep the intro.".into()]);
        assert!(s.starts_with(RULES) && s.ends_with("they win:\n- Never cut jokes.\n- Keep the intro."), "{s}");
    }
}
