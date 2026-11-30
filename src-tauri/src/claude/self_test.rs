//! A real round trip on a tiny sample transcript: proves this Mac's `claude` runs on the
//! subscription and answers in our JSON shape. Catches CLI changes (e.g. `--bare` becoming
//! the default for `-p`) before the user presses Magic.

use super::ask::{ask, Ask, Usage};
use super::picks::{self, Picks};
use crate::error::AppError;
use std::path::Path;
use std::time::Duration;

/// A take with a false start and a retake: sentence 1 should go, 2 and 3 stay.
pub const SENTENCES: [&str; 3] = [
    "So today I want to show you, uh, how",
    "So today I want to show you how SuperCut works.",
    "It cuts the boring parts out of your video for you.",
];

const LIMIT: Duration = Duration::from_secs(120);

pub fn prompt(sentences: &[&str]) -> String {
    sentences.iter().enumerate().map(|(i, s)| format!("{}: {s}\n", i + 1)).collect()
}

/// A passed self-test: Claude's picks, and what the call cost (for the usage ledger).
pub struct Passed {
    pub picks: Picks,
    pub model: Option<String>,
    pub usage: Usage,
}

pub fn run(bin: &Path, trace: &str) -> Result<Passed, AppError> {
    let schema = picks::schema();
    let prompt = prompt(&SENTENCES);
    // Magic's own rules, so the self-test proves what Magic will ask.
    let reply = ask(bin, &Ask { prompt: &prompt, system: crate::autocut::RULES, schema: &schema }, LIMIT, trace)?;
    let sizes = SENTENCES.map(|s| s.split_whitespace().count());
    let picks = picks::parse(reply.answer, &sizes)?;
    Ok(Passed { picks, model: reply.model, usage: reply.usage })
}

#[cfg(test)]
mod tests {
    use super::super::ask::fake;
    use super::super::setup::locate;
    use super::*;

    #[test]
    fn sentences_are_numbered_from_one() {
        assert_eq!(prompt(&["Hi.", "Bye."]), "1: Hi.\n2: Bye.\n");
    }

    #[test]
    fn a_good_answer_from_claude_becomes_picks() {
        let bin = fake::claude(
            "picker",
            r#"cat > /dev/null; echo '{"type":"result","is_error":false,"structured_output":{"drop":[{"id":1,"reason":"false start"}]}}'"#,
        );
        let picks = run(&bin, "test").unwrap().picks;
        assert!(picks.dropped(1) && !picks.dropped(2) && !picks.dropped(3));
    }

    /// The real thing: this Mac's `claude` on the user's subscription. Skipped if Claude
    /// Code isn't installed; fails loudly if it's installed but can't answer.
    #[test]
    fn live_sample_transcript_round_trip() {
        let Ok(bin) = locate() else { return println!("# skipped: Claude Code not installed") };
        let t0 = std::time::Instant::now();
        let picks = run(&bin, "live-test").unwrap().picks;
        println!("# claude answered in {:.1} s: {}", t0.elapsed().as_secs_f64(), serde_json::to_string(&picks).unwrap());
        assert!(!picks.dropped(2) && !picks.dropped(3), "kept the full take and the next sentence");
    }
}
