//! What Claude reads: the editing rules (system prompt) and the numbered lines.

use super::facts::Facts;
use super::lines::Line;

pub const RULES: &str = "You edit spoken video transcripts. You get numbered lines. \
Decide for every line whether to keep it or drop it, and give every drop a short reason (a few words the user reads next to the cut; the user never sees line numbers, so don't mention them). \
Drop: earlier takes of a line that was said again (keep the last take), false starts, and obvious fumbles \
(a line abandoned midway, a stumble that is said again right after). \
Keep everything else, even casual speech: never drop something that isn't said again. \
Lines that look like takes of one line are listed after the transcript. They are hints: \
lines that only sound alike but say different things both stay. Answer with line numbers only.\n\n\
You may also list a few lines under check, where the user should listen or decide: \
two takes nearly as good as each other, a line you almost cut or almost kept (an aside, a tangent), \
or speech you couldn't make out. Never use check to explain a cut. \
Zero is the normal answer: at most one per 3 minutes of speech and never more than 5. \
Each why is one plain line under 70 characters that says what to do, like \"Two good takes. I kept the second. Listen to both?\" \
Leave color out unless the user's rules ask for a note colour (yellow, red, blue, violet or teal).\n\n\
The app measured some facts and shows them as tags after a line: [filler 2,5] (words 2 and 5 are fillers), \
[repeat 1-2=3-4] (words 1–2 said again as 3–4), [false start] (likely abandoned, said again next), \
[pause 1.4 s after] or [pause 0.6 s after word 3] (real silence, measured on the audio). Tags are hints; you judge. \
Give every drop a kind: retake, false_start, fumble, filler, pause or other. \
In lines you keep, you may cut words with cut_words: line, from and to (word positions as counted in that line, from 1), \
text (exactly those words), kind and reason. Use it for fillers and stutters that add nothing; \
keep repetition said on purpose for emphasis, and keep fillers that carry meaning. \
When pauses are listed and the speech drags, ask once for shorten_pauses (for example min_s 0.8, keep_s 0.3): \
the app shortens every pause that long. Never list pauses one by one.";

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
    let mut out: String = lines.iter().map(|l| format!("{}: {}{}\n", l.id, l.text, tags(l.id, facts))).collect();
    if !groups.is_empty() {
        let list = |g: &Vec<u32>| g.iter().map(u32::to_string).collect::<Vec<_>>().join(", ");
        out += &format!("\nLook like takes of one line: {}\n", groups.iter().map(list).collect::<Vec<_>>().join(" · "));
    }
    out
}

/// " [filler 2,5] [repeat 1-2=3-4] [false start] [pause 0.6 s after word 3] [pause 1.4 s after]", only what was found.
fn tags(line: u32, facts: &Facts) -> String {
    let mut tags = Vec::new();
    if let Some(f) = facts.of_line(line) {
        if !f.fillers.is_empty() {
            tags.push(format!("filler {}", f.fillers.iter().map(usize::to_string).collect::<Vec<_>>().join(",")));
        }
        tags.extend(f.repeats.iter().map(|r| format!("repeat {}={}", span(r.first), span(r.again))));
        if f.false_start {
            tags.push("false start".into());
        }
    }
    tags.extend(facts.pauses_in(line).map(|p| match p.after_word {
        Some(w) => format!("pause {:.1} s after word {w}", p.seconds()),
        None => format!("pause {:.1} s after", p.seconds()),
    }));
    tags.iter().map(|t| format!(" [{t}]")).collect()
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
                Pause { part: 1, line: 1, after_word: Some(3), s: 1.0, e: 1.6 },
                Pause { part: 1, line: 1, after_word: None, s: 2.4, e: 3.8 },
            ],
        };
        let want = "1: So um we we go. [filler 2] [repeat 3=4] [false start] [pause 0.6 s after word 3] [pause 1.4 s after]\n2: Bye.\n";
        assert_eq!(transcript(&lines, &[], &facts), want);
    }

    #[test]
    fn the_rules_explain_the_operations() {
        for rule in ["cut_words", "shorten_pauses", "Never list pauses one by one", "emphasis", "Give every drop a kind"] {
            assert!(RULES.contains(rule), "missing: {rule}");
        }
    }

    #[test]
    fn the_rules_say_when_to_ask_for_a_check_and_how_rarely() {
        for rule in ["Never use check to explain a cut", "Zero is the normal answer", "one per 3 minutes", "never more than 5", "under 70 characters"] {
            assert!(RULES.contains(rule), "missing: {rule}");
        }
    }

    #[test]
    fn custom_rules_come_after_the_built_in_ones() {
        assert_eq!(system(&[]), RULES);
        let s = system(&["Never cut jokes.".into(), "Keep the intro.".into()]);
        assert!(s.starts_with(RULES) && s.ends_with("they win:\n- Never cut jokes.\n- Keep the intro."), "{s}");
    }
}
