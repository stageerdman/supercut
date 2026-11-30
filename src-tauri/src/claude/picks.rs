//! Claude's answer: which sentences to keep, plus a few cut operations inside kept sentences. Times stay in
//! the app: Claude names lines and word positions by number only, so it can never invent a timestamp.

use crate::error::AppError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Serialize, Deserialize, Debug, PartialEq, Default)]
pub struct Picks {
    pub keep: Vec<u32>,
    pub drop: Vec<Dropped>,
    /// Lines Claude wants the user to listen to or decide on (Magic's notes). Optional: zero is normal.
    #[serde(default)]
    pub check: Vec<Check>,
    /// Words to cut out of lines that stay (fillers, stutters).
    #[serde(default)]
    pub cut_words: Vec<WordCut>,
    /// The one rule-style operation: the app shortens every pause of `min_s` or more down to `keep_s`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shorten_pauses: Option<ShortenPauses>,
}

/// What a cut is, so Review can accept or reject a whole kind at once.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Hash, Default, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Retake,
    FalseStart,
    Fumble,
    Filler,
    Pause,
    #[default]
    Other,
}

pub const KINDS: [&str; 6] = ["retake", "false_start", "fumble", "filler", "pause", "other"];

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Dropped {
    pub id: u32,
    pub reason: String,
    #[serde(default)]
    pub kind: Kind,
}

/// Words `from`–`to` (1-based, inclusive, as counted in the line) of line `line`; `text` is those words as
/// Claude read them, so the app can check it cuts what Claude meant.
#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
pub struct WordCut {
    pub line: u32,
    pub from: usize,
    pub to: usize,
    pub text: String,
    #[serde(default)]
    pub kind: Kind,
    pub reason: String,
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone, Copy)]
pub struct ShortenPauses {
    pub min_s: f64,
    pub keep_s: f64,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Check {
    pub line: u32,
    pub why: String,
    /// One of the note colours (`NOTE_COLORS` in the app), only when the user's rules ask for one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// The note colours, as the app names them (src/ui/notes.js `NOTE_COLORS`).
pub const NOTE_COLORS: [&str; 5] = ["yellow", "red", "blue", "violet", "teal"];

pub fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "keep": {"type": "array", "items": {"type": "integer"}},
            "drop": {"type": "array", "items": {
                "type": "object",
                "properties": {"id": {"type": "integer"}, "reason": {"type": "string"}, "kind": {"type": "string", "enum": KINDS}},
                "required": ["id", "reason", "kind"]
            }},
            "check": {"type": "array", "items": {
                "type": "object",
                "properties": {"line": {"type": "integer"}, "why": {"type": "string"}, "color": {"type": "string", "enum": NOTE_COLORS}},
                "required": ["line", "why"]
            }},
            "cut_words": {"type": "array", "items": {
                "type": "object",
                "properties": {
                    "line": {"type": "integer"}, "from": {"type": "integer"}, "to": {"type": "integer"},
                    "text": {"type": "string"}, "kind": {"type": "string", "enum": KINDS}, "reason": {"type": "string"}
                },
                "required": ["line", "from", "to", "text", "kind", "reason"]
            }},
            "shorten_pauses": {
                "type": "object",
                "properties": {"min_s": {"type": "number"}, "keep_s": {"type": "number"}},
                "required": ["min_s", "keep_s"]
            }
        },
        "required": ["keep", "drop"]
    })
}

/// Checks the answer against the sentences that were sent: `sizes[i]` is how many words line i + 1 has.
/// Every sentence decided exactly once, no unknown ids, word cuts inside their line.
pub fn parse(answer: Value, sizes: &[usize]) -> Result<Picks, AppError> {
    let bad = |why: String| AppError::ClaudeFailed(format!("the answer didn't fit the transcript ({why})"));
    let picks: Picks = serde_json::from_value(answer).map_err(|e| bad(e.to_string()))?;
    let count = sizes.len() as u32;
    let mut ids: Vec<u32> = picks.keep.iter().copied().chain(picks.drop.iter().map(|d| d.id)).collect();
    ids.sort_unstable();
    if ids != (1..=count).collect::<Vec<_>>() {
        return Err(bad(format!("decided {ids:?} for sentences 1–{count}")));
    }
    if let Some(c) = picks.cut_words.iter().find(|c| !fits(c, sizes)) {
        return Err(bad(format!("words {}–{} of line {} don't exist", c.from, c.to, c.line)));
    }
    Ok(picks)
}

fn fits(cut: &WordCut, sizes: &[usize]) -> bool {
    let size = (cut.line as usize).checked_sub(1).and_then(|i| sizes.get(i));
    size.is_some_and(|&n| 1 <= cut.from && cut.from <= cut.to && cut.to <= n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_complete_answer_is_accepted() {
        let p = parse(json!({"keep": [2, 3], "drop": [{"id": 1, "reason": "false start", "kind": "false_start"}]}), &[3, 3, 3]).unwrap();
        assert_eq!(p.keep, [2, 3]);
        assert_eq!(p.drop[0], Dropped { id: 1, reason: "false start".into(), kind: Kind::FalseStart });
        assert!(p.check.is_empty() && p.cut_words.is_empty() && p.shorten_pauses.is_none(), "all optional");
    }

    #[test]
    fn an_older_answer_without_kinds_reads_as_other() {
        let p = parse(json!({"keep": [], "drop": [{"id": 1, "reason": "x"}]}), &[1]).unwrap();
        assert_eq!(p.drop[0].kind, Kind::Other);
    }

    #[test]
    fn word_cuts_and_shorten_pauses_are_read() {
        let answer = json!({"keep": [1], "drop": [], "cut_words": [{"line": 1, "from": 2, "to": 2, "text": "um", "kind": "filler", "reason": "Filler"}],
            "shorten_pauses": {"min_s": 0.8, "keep_s": 0.3}});
        let p = parse(answer, &[4]).unwrap();
        assert_eq!(p.cut_words[0], WordCut { line: 1, from: 2, to: 2, text: "um".into(), kind: Kind::Filler, reason: "Filler".into() });
        assert_eq!(p.shorten_pauses, Some(ShortenPauses { min_s: 0.8, keep_s: 0.3 }));
    }

    #[test]
    fn word_cuts_outside_their_line_are_rejected() {
        for (line, from, to) in [(2, 1, 1), (0, 1, 1), (1, 0, 1), (1, 3, 2), (1, 1, 5)] {
            let answer = json!({"keep": [1], "drop": [], "cut_words": [{"line": line, "from": from, "to": to, "text": "", "kind": "filler", "reason": ""}]});
            assert!(matches!(parse(answer, &[4]), Err(AppError::ClaudeFailed(_))), "{line} {from}-{to}");
        }
    }

    #[test]
    fn the_check_list_is_read_when_there() {
        let p = parse(json!({"keep": [1], "drop": [], "check": [{"line": 1, "why": "Listen?"}]}), &[1]).unwrap();
        assert_eq!(p.check, [Check { line: 1, why: "Listen?".into(), color: None }]);
    }

    #[test]
    fn a_check_may_name_a_note_colour() {
        let p = parse(json!({"keep": [1], "drop": [], "check": [{"line": 1, "why": "Fix", "color": "red"}]}), &[1]).unwrap();
        assert_eq!(p.check[0].color.as_deref(), Some("red"));
        assert_eq!(schema()["properties"]["check"]["items"]["properties"]["color"]["enum"][1], "red");
    }

    #[test]
    fn missing_doubled_or_unknown_ids_are_rejected() {
        for answer in [json!({"keep": [1], "drop": []}), json!({"keep": [1, 1, 2], "drop": []}), json!({"keep": [1, 2, 9], "drop": []})] {
            assert!(matches!(parse(answer, &[1, 1]), Err(AppError::ClaudeFailed(_))));
        }
    }

    #[test]
    fn a_wrong_shape_is_rejected() {
        assert!(matches!(parse(json!({"keep": "all"}), &[1, 1]), Err(AppError::ClaudeFailed(_))));
    }
}
