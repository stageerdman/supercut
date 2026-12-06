//! Strong unheard spots: speech the transcript has no words for, long enough to be real or confirmed by a second
//! listen (`heard`). Claude sees them as tags so a kept line with missed speech gets a check, never a silent cut.
//! Faint spots stay in the panel only. Spec: design/unrecognised-words.md.

use super::place;
use crate::autocut::lines::{Line, PartWords};
use crate::heard;
use serde::Serialize;

/// Spot `s`–`e` in part `part`, inside line `line` after word `after_word` (1-based), or at the line's end when
/// None; `guess` = what the second listen heard there.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Unheard {
    pub part: u32,
    pub line: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub after_word: Option<usize>,
    pub s: f64,
    pub e: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guess: Option<String>,
}

impl Unheard {
    pub fn seconds(&self) -> f64 {
        self.e - self.s
    }
}

/// The words are those Magic receives, written ones included, so a spot the user wrote into is gone.
pub fn find(parts: &[PartWords], lines: &[Line]) -> Vec<Unheard> {
    parts.iter().flat_map(|part| in_part(part, lines)).collect()
}

fn in_part(part: &PartWords, lines: &[Line]) -> Vec<Unheard> {
    heard::spots(&part.speech, &part.words)
        .into_iter()
        .filter_map(|spot| {
            let guess = heard::guess(&spot, &part.heard);
            if !heard::is_strong(&spot, guess.as_deref()) {
                return None;
            }
            let (line, after_word) = place(part, lines, spot.s, spot.e)?;
            Some(Unheard { part: part.id, line, after_word, s: spot.s, e: spot.e, guess })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::autocut::lines::{sample::part, split};
    use crate::heard::Heard;
    use crate::speech::Span;

    /// "a b c d e." talked through, with a hole of `gap` s after word 3 (from 1.4 s) that has no words.
    fn with_hole(gap: f64, heard: Vec<Heard>) -> PartWords {
        let mut p = part(1, "a b c d e.");
        let shift = gap - 0.1; // words sit 0.1 s apart already
        for w in &mut p.words[3..] {
            (w.s, w.e) = (w.s + shift, w.e + shift);
        }
        PartWords { speech: vec![Span { s: 0.0, e: 2.4 + shift }], heard, ..p }
    }

    fn found(p: PartWords) -> Vec<Unheard> {
        find(&[p.clone()], &split(&[p]))
    }

    fn heard(s: f64, e: f64, text: &str) -> Heard {
        Heard { s, e, text: text.into() }
    }

    #[test]
    fn a_long_spot_is_placed_after_the_word_before_it() {
        // 0.9 s: strong, yet under the 1 s word gap that would end the line there.
        let got = found(with_hole(0.9, vec![]));
        assert_eq!(got.len(), 1);
        let u = &got[0];
        assert_eq!((u.part, u.line, u.after_word, u.guess.as_deref()), (1, 1, Some(3), None));
        assert!((u.s - 1.4).abs() < 1e-9 && (u.seconds() - 0.9).abs() < 1e-9, "{u:?}");
    }

    #[test]
    fn a_short_spot_is_strong_only_with_a_guess() {
        assert!(found(with_hole(0.6, vec![])).is_empty(), "0.6 s alone is faint");
        let got = found(with_hole(0.6, vec![heard(1.5, 2.1, "ale"), heard(1.6, 2.0, "to")]));
        assert_eq!(got.iter().map(|u| u.guess.as_deref()).collect::<Vec<_>>(), [Some("ale to")]);
    }

    #[test]
    fn a_guess_outside_the_spot_does_not_count() {
        assert!(found(with_hole(0.6, vec![heard(5.0, 6.0, "far")])).is_empty());
    }

    #[test]
    fn a_spot_the_user_wrote_words_into_is_gone() {
        let mut p = with_hole(0.9, vec![heard(1.4, 2.3, "ale to")]);
        p.words.insert(3, crate::words::Word { w: "ale".into(), s: 1.4, e: 2.3 });
        assert!(found(p).is_empty());
    }

    #[test]
    fn speech_after_the_last_word_is_at_the_lines_end() {
        let p = PartWords { speech: vec![Span { s: 0.0, e: 3.5 }], ..part(1, "a b c d e.") };
        assert_eq!(found(p).iter().map(|u| (u.line, u.after_word)).collect::<Vec<_>>(), [(1, None)]);
    }
}
