//! Claude's answer: which sentences to drop, plus a few cut operations inside kept sentences. Every line not
//! dropped stays. Times stay in the app: Claude names lines and word positions by number only, so it can never
//! invent a timestamp.

use crate::error::AppError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Older answers and run records also carry a `keep` list; it is ignored (kept = not dropped).
#[derive(Serialize, Deserialize, Debug, PartialEq, Default)]
pub struct Picks {
    pub drop: Vec<Dropped>,
    /// Lines Claude wants the user to listen to or decide on (Magic's notes). Optional: zero is normal.
    #[serde(default)]
    pub check: Vec<Check>,
    /// Words to cut out of lines that stay (fillers, stutters).
    #[serde(default)]
    pub cut_words: Vec<WordCut>,
}

impl Picks {
    pub fn dropped(&self, line: u32) -> bool {
        self.drop.iter().any(|d| d.id == line)
    }
}

/// What a cut is, so Review can accept or reject a whole kind at once. Retake and pause are the app's to set
/// (it knows the take groups and the silences); Claude picks one of `KINDS`.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Hash, Default, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Retake,
    /// A false start, a fumble or a stutter. Older answers and traces named the first two apart.
    #[serde(alias = "false_start", alias = "fumble")]
    Stumble,
    Filler,
    Pause,
    #[default]
    Other,
}

/// The kinds Claude may pick.
pub const KINDS: [&str; 3] = ["stumble", "filler", "other"];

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

/// The answer's shape. Each field says when and how to use it: this is the tool description Claude reads.
pub fn schema() -> Value {
    let kind = json!({"type": "string", "enum": KINDS, "description": "stumble (a false start, fumble or stutter), filler or other."});
    let reason = json!({"type": "string", "description": "At most 6 words the user reads on the cut. No line numbers."});
    let line = |what: &str| json!({"type": "integer", "description": what});
    json!({
        "type": "object",
        "properties": {
            "drop": {
                "type": "array",
                "description": "Lines to cut whole, as the rules say. Every line not listed stays.",
                "items": {
                    "type": "object",
                    "properties": {"id": line("The line's number."), "reason": reason, "kind": kind},
                    "required": ["id", "reason", "kind"]
                }
            },
            "check": {
                "type": "array",
                "description": "Lines the user should listen to or decide on. Zero is normal; never more than 5.",
                "items": {
                    "type": "object",
                    "properties": {
                        "line": line("The line's number."),
                        "why": {"type": "string", "description": "One plain line under 70 characters that says what to do."},
                        "color": {"type": "string", "enum": NOTE_COLORS, "description": "Only when the user's rules ask for a note colour."}
                    },
                    "required": ["line", "why"]
                }
            },
            "cut_words": {
                "type": "array",
                "description": "Words to cut from a line that stays: stutters and fillers that add nothing. Never emphasis.",
                "items": {
                    "type": "object",
                    "properties": {
                        "line": line("The line's number."),
                        "from": line("First word to cut: its position in that line, from 1."),
                        "to": line("Last word to cut (inclusive)."),
                        "text": {"type": "string", "description": "Exactly those words, as written; the app checks them."},
                        "kind": kind,
                        "reason": reason
                    },
                    "required": ["line", "from", "to", "text", "kind", "reason"]
                }
            }
        },
        "required": ["drop"]
    })
}

/// Checks the answer against the sentences that were sent: `sizes[i]` is how many words line i + 1 has.
/// Drops name known lines, each once; word cuts stay inside their line.
pub fn parse(answer: Value, sizes: &[usize]) -> Result<Picks, AppError> {
    let bad = |why: String| AppError::ClaudeFailed(format!("the answer didn't fit the transcript ({why})"));
    let picks: Picks = serde_json::from_value(answer).map_err(|e| bad(e.to_string()))?;
    let count = sizes.len() as u32;
    let mut ids: Vec<u32> = picks.drop.iter().map(|d| d.id).collect();
    ids.sort_unstable();
    if let Some(id) = ids.iter().find(|&&id| id == 0 || id > count) {
        return Err(bad(format!("dropped line {id} of 1–{count}")));
    }
    if let Some(pair) = ids.windows(2).find(|p| p[0] == p[1]) {
        return Err(bad(format!("dropped line {} twice", pair[0])));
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
        let p = parse(json!({"drop": [{"id": 1, "reason": "false start", "kind": "stumble"}]}), &[3, 3, 3]).unwrap();
        assert!(p.dropped(1) && !p.dropped(2) && !p.dropped(3), "every line not dropped stays");
        assert_eq!(p.drop[0], Dropped { id: 1, reason: "false start".into(), kind: Kind::Stumble });
        assert!(p.check.is_empty() && p.cut_words.is_empty(), "all optional");
    }

    #[test]
    fn an_older_answer_without_kinds_reads_as_other() {
        let p = parse(json!({"keep": [], "drop": [{"id": 1, "reason": "x"}]}), &[1]).unwrap();
        assert_eq!(p.drop[0].kind, Kind::Other);
    }

    #[test]
    fn older_kind_names_read_as_stumble_and_claude_picks_only_three() {
        let d = |id, kind| json!({"id": id, "reason": "x", "kind": kind});
        let p = parse(json!({"drop": [d(1, "false_start"), d(2, "fumble"), d(3, "retake")]}), &[1, 1, 1]).unwrap();
        assert_eq!(p.drop.iter().map(|d| d.kind).collect::<Vec<_>>(), [Kind::Stumble, Kind::Stumble, Kind::Retake]);
        assert_eq!(schema()["properties"]["drop"]["items"]["properties"]["kind"]["enum"], json!(["stumble", "filler", "other"]));
    }

    #[test]
    fn word_cuts_are_read_and_an_older_pause_rule_is_ignored() {
        let answer = json!({"drop": [], "cut_words": [{"line": 1, "from": 2, "to": 2, "text": "um", "kind": "filler", "reason": "Filler"}],
            "shorten_pauses": {"min_s": 0.8, "keep_s": 0.3}});
        let p = parse(answer, &[4]).unwrap();
        assert_eq!(p.cut_words, [WordCut { line: 1, from: 2, to: 2, text: "um".into(), kind: Kind::Filler, reason: "Filler".into() }]);
        assert!(schema()["properties"].get("shorten_pauses").is_none(), "pauses are the app's job");
    }

    #[test]
    fn word_cuts_outside_their_line_are_rejected() {
        for (line, from, to) in [(2, 1, 1), (0, 1, 1), (1, 0, 1), (1, 3, 2), (1, 1, 5)] {
            let answer = json!({"drop": [], "cut_words": [{"line": line, "from": from, "to": to, "text": "", "kind": "filler", "reason": ""}]});
            assert!(matches!(parse(answer, &[4]), Err(AppError::ClaudeFailed(_))), "{line} {from}-{to}");
        }
    }

    #[test]
    fn the_check_list_is_read_when_there() {
        let p = parse(json!({"drop": [], "check": [{"line": 1, "why": "Listen?"}]}), &[1]).unwrap();
        assert_eq!(p.check, [Check { line: 1, why: "Listen?".into(), color: None }]);
    }

    #[test]
    fn a_check_may_name_a_note_colour() {
        let p = parse(json!({"drop": [], "check": [{"line": 1, "why": "Fix", "color": "red"}]}), &[1]).unwrap();
        assert_eq!(p.check[0].color.as_deref(), Some("red"));
        assert_eq!(schema()["properties"]["check"]["items"]["properties"]["color"]["enum"][1], "red");
    }

    #[test]
    fn doubled_or_unknown_drop_ids_are_rejected() {
        let d = |id| json!({"id": id, "reason": "x"});
        for drop in [vec![d(1), d(1)], vec![d(9)], vec![d(0)]] {
            assert!(matches!(parse(json!({"drop": drop}), &[1, 1]), Err(AppError::ClaudeFailed(_))), "{drop:?}");
        }
    }

    #[test]
    fn an_older_answer_with_a_keep_list_still_reads() {
        assert!(parse(json!({"keep": [1], "drop": []}), &[1, 1]).unwrap().drop.is_empty());
    }

    /// Every field Claude can fill in, and every list, says when and how to use it.
    #[test]
    fn every_schema_field_has_a_description() {
        fn walk(path: &str, v: &Value, missing: &mut Vec<String>) {
            for (name, field) in v["properties"].as_object().into_iter().flatten() {
                let at = format!("{path}.{name}");
                if field["description"].as_str().is_none_or(str::is_empty) {
                    missing.push(at.clone());
                }
                walk(&at, &field["items"], missing);
            }
        }
        let mut missing = Vec::new();
        walk("", &schema(), &mut missing);
        assert!(missing.is_empty(), "no description: {missing:?}");
    }

    #[test]
    fn a_wrong_shape_is_rejected() {
        assert!(matches!(parse(json!({"drop": "all"}), &[1, 1]), Err(AppError::ClaudeFailed(_))));
    }
}
