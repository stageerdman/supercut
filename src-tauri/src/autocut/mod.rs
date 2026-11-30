//! Magic's engine: transcript words → proposed cuts.
//! `lines` splits the words, `similar` finds repeated takes, `prompt` is what Claude reads,
//! `decide` turns Claude's keep/drop (plus the last-take rule) into cuts, `notes` its check list into notes,
//! and `record` keeps what Claude read and answered: the run's trace.

pub mod decide;
pub mod dry_run;
#[cfg(test)]
mod eval;
pub mod facts;
pub mod lines;
#[cfg(test)]
mod live_tests;
pub mod notes;
mod ops;
mod prompt;
#[cfg(test)]
mod real_videos;
pub mod record;
mod similar;
pub mod tighten;

use crate::claude::ask::{self, Ask, Reply, Usage};
use crate::claude::picks;
use crate::error::AppError;
use crate::log;
use decide::Cut;
use dry_run::DryRun;
use lines::PartWords;
use notes::Note;
use record::Run;
use serde::Serialize;
use std::path::Path;
use std::time::Duration;
use tighten::Tighten;

pub use prompt::RULES;

/// A long recording is a few hundred lines; Claude needs more than the self-test's 120 s.
const LIMIT: Duration = Duration::from_secs(300);

/// What one Magic run proposes: the cuts, the few places it wants the user to check, and the run's record
/// (None when there was nothing to ask Claude about).
#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Proposal {
    pub cuts: Vec<Cut>,
    pub notes: Vec<Note>,
    /// The cuts checked before they are applied: totals per kind and what to listen to.
    pub dry_run: DryRun,
    pub run: Option<Run>,
    /// What asking Claude cost: the caller records it in the usage ledger.
    #[serde(skip)]
    pub usage: Usage,
}

/// The engine without I/O. `custom_rules` are the user's own editing rules (they win over the built-in ones);
/// `tighten` is how far the app shortens pauses; `ask_claude` gets the question and returns Claude's reply.
pub fn propose(
    parts: &[PartWords],
    custom_rules: &[String],
    tighten: Tighten,
    ask_claude: impl FnOnce(&Ask) -> Result<Reply, AppError>,
) -> Result<Proposal, AppError> {
    let lines = lines::split(parts);
    if lines.is_empty() {
        return Ok(Proposal::default());
    }
    let groups = similar::groups(&lines);
    let facts = facts::find(parts, &lines);
    let (schema, system, transcript) = (picks::schema(), prompt::system(custom_rules), prompt::transcript(&lines, &groups, &facts));
    let Reply { answer, model, usage } = ask_claude(&Ask { prompt: &transcript, system: &system, schema: &schema })?;
    let sizes: Vec<usize> = lines.iter().map(|l| facts::words_of(l).len()).collect();
    let decided = decide::keep_last_takes(picks::parse(answer.clone(), &sizes)?, &groups, &lines);
    let (cuts, skipped) = decide::cuts(&lines, parts, &decided, &groups, &facts, tighten);
    let dry_run = dry_run::check(&cuts, skipped, parts);
    let notes = notes::notes(&lines, &decided.picks.check);
    let (app, rules, custom) = (record::app_build(), record::rules_version(), custom_rules.to_vec());
    let run = Run { app, model, rules, custom, tighten, lines, groups, facts, answer, dry_run: dry_run.clone() };
    Ok(Proposal { cuts, notes, dry_run, run: Some(run), usage })
}

/// The real thing: this Mac's `claude` at `bin`, with the user's `custom_rules` and `tighten` setting.
/// `trace` tags the log lines.
pub fn run(bin: &Path, parts: &[PartWords], custom_rules: &[String], tighten: Tighten, trace: &str) -> Result<Proposal, AppError> {
    let p = propose(parts, custom_rules, tighten, |q| ask::ask(bin, q, LIMIT, trace))?;
    let counts = format!("{} cuts, {} notes proposed, {} custom rules, pauses {tighten:?}", p.cuts.len(), p.notes.len(), custom_rules.len());
    log::info("autocut", trace, counts);
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::lines::sample::part;
    use super::*;
    use crate::claude::ask::fake;
    use crate::claude::picks::Kind;
    use decide::Source;
    use serde_json::{json, Value};

    const RETAKES: &str = "Hello there. This is my new video. This is my brand new video. Bye.";

    fn reply(answer: Value) -> Result<Reply, AppError> {
        Ok(Reply { answer, model: Some("claude-test-1".into()), usage: Default::default() })
    }

    #[test]
    fn claude_sees_numbered_lines_and_the_groups() {
        let mut seen = String::new();
        let answer = json!({"drop": []});
        propose(&[part(1, RETAKES)], &[], Tighten::Off, |q| {
            seen = q.prompt.to_owned();
            reply(answer)
        })
        .unwrap();
        assert!(seen.starts_with("1: Hello there.\n2: This is my new video.\n") && seen.ends_with("one line: 2, 3\n"), "{seen}");
    }

    #[test]
    fn the_last_take_is_kept_even_if_claude_picks_the_first() {
        let answer = json!({"drop": [{"id": 3, "reason": "worse"}]});
        let cuts = propose(&[part(1, RETAKES)], &[], Tighten::Off, |_| reply(answer)).unwrap().cuts;
        assert_eq!(cuts.len(), 1);
        assert_eq!((cuts[0].from, cuts[0].to, cuts[0].reason.as_str()), (2, 7, decide::EARLIER_TAKE));
        assert_eq!((cuts[0].source, cuts[0].instead), (Source::Rule, Some(3)));
    }

    #[test]
    fn the_run_record_keeps_what_claude_read_and_answered() {
        let answer = json!({"drop": [{"id": 3, "reason": "worse"}]});
        let run = propose(&[part(1, RETAKES)], &["Keep every joke.".into()], Tighten::Tight, |_| reply(answer.clone())).unwrap().run.unwrap();
        assert_eq!((run.model.as_deref(), run.tighten), (Some("claude-test-1"), Tighten::Tight));
        assert_eq!((run.rules, run.custom), (record::rules_version(), vec!["Keep every joke.".to_owned()]));
        assert_eq!(run.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>()[1], "This is my new video.");
        assert_eq!((run.groups, run.answer), (vec![vec![2, 3]], answer), "the raw answer, before the last-take rule");
    }

    #[test]
    fn custom_rules_reach_claude() {
        let mut system = String::new();
        let answer = json!({"drop": []});
        propose(&[part(1, "Hi.")], &["Keep every joke.".into()], Tighten::Off, |q| {
            system = q.system.to_owned();
            reply(answer)
        })
        .unwrap();
        assert!(system.ends_with("- Keep every joke."));
    }

    #[test]
    fn nothing_said_means_no_call() {
        assert_eq!(propose(&[part(1, "")], &[], Tighten::Off, |_| panic!("asked Claude about nothing")), Ok(Proposal::default()));
    }

    #[test]
    fn claudes_check_list_becomes_notes_beside_the_cuts() {
        let answer = json!({"drop": [{"id": 2, "reason": "earlier take"}], "check": [{"line": 3, "why": "Two good takes. Listen?"}]});
        let p = propose(&[part(1, RETAKES)], &[], Tighten::Off, |_| reply(answer)).unwrap();
        assert_eq!(p.cuts.len(), 1);
        assert_eq!(p.notes, [Note { part: 1, s: 3.5, e: 6.4, text: "Two good takes. Listen?".into(), color: None }]);
    }

    #[test]
    fn an_answer_that_drops_an_unknown_line_is_an_error() {
        let err = propose(&[part(1, RETAKES)], &[], Tighten::Off, |_| reply(json!({"drop": [{"id": 9, "reason": "x"}]}))).unwrap_err();
        assert!(matches!(err, AppError::ClaudeFailed(_)));
    }

    #[test]
    fn end_to_end_through_a_fake_claude() {
        let bin = fake::claude(
            "autocut",
            r#"cat > /dev/null; echo '{"type":"system","subtype":"init","model":"claude-sonnet-x"}'; echo '{"type":"result","is_error":false,"structured_output":{"drop":[{"id":2,"reason":"earlier take"}]}}'"#,
        );
        let p = run(&bin, &[part(5, RETAKES)], &[], Tighten::Off, "test").unwrap();
        let cut = Cut { line: 2, part: 5, from: 2, to: 7, s: 1.0, e: 3.4, reason: "earlier take".into(), kind: Kind::Retake, source: Source::Claude, op: decide::Op::Line, instead: Some(3) };
        assert_eq!(p.cuts, [cut]);
        assert!(p.notes.is_empty());
        assert_eq!(p.run.unwrap().model.as_deref(), Some("claude-sonnet-x"), "the model id travels from the stream to the record");
    }

    #[test]
    fn end_to_end_with_every_cut_operation_and_the_dry_run() {
        let bin = fake::claude(
            "autocut-ops",
            r#"cat > /dev/null; echo '{"type":"result","is_error":false,"structured_output":{"drop":[{"id":3,"reason":"Outro","kind":"other"}],"cut_words":[{"line":2,"from":2,"to":2,"text":"um","kind":"filler","reason":"Filler"}]}}'"#,
        );
        // Hi 0–0.4 · 2 s silence · So 2.5, um 3.0–3.4, we, start. · Bye. 4.5–4.9
        let talking = vec![crate::speech::Span { s: 0.0, e: 0.45 }, crate::speech::Span { s: 2.45, e: 4.95 }];
        let p = run(&bin, &[PartWords { speech: talking, ..part(1, "Hi. | So um we start. Bye.") }], &[], Tighten::Natural, "test").unwrap();
        let got: Vec<_> = p.cuts.iter().map(|c| (c.line, c.kind, (c.s * 100.0).round() / 100.0, (c.e * 100.0).round() / 100.0)).collect();
        assert_eq!(got, [(1, Kind::Pause, 0.65, 2.25), (2, Kind::Filler, 3.0, 3.4), (3, Kind::Other, 4.5, 4.9)]);
        let totals: Vec<_> = p.dry_run.kinds.iter().map(|k| (k.kind, k.count, k.seconds)).collect();
        assert_eq!(totals, [(Kind::Filler, 1, 0.4), (Kind::Pause, 1, 1.6), (Kind::Other, 1, 0.4)]);
        assert_eq!(p.dry_run.seconds, 2.4);
        // The "um" cut is inside speech by design; only the dropped last line ends while someone talks.
        assert_eq!(p.dry_run.warnings, ["1 cut starts or ends while someone is talking: listen to where it joins"]);
        let run = p.run.unwrap();
        assert_eq!((run.facts.pauses.len(), run.dry_run), (1, p.dry_run), "the trace keeps the facts and the check");
    }

    #[test]
    fn the_real_call_carries_the_users_rules() {
        // Answers only when the user's rule is in its arguments (the system prompt).
        let bin = fake::claude(
            "autocut-rules",
            r#"cat > /dev/null; case "$*" in *"- Keep every joke."*) echo '{"type":"result","is_error":false,"structured_output":{"drop":[]}}';; *) echo 'rule missing' >&2; exit 3;; esac"#,
        );
        let p = run(&bin, &[part(1, "Hi.")], &["Keep every joke.".into()], Tighten::Off, "test").unwrap();
        assert!(p.cuts.is_empty() && p.run.is_some());
    }
}
