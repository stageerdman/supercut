//! Real pauses: the silences between the part's speech runs (Silero on the audio). Never word gaps: a word's
//! end runs on into the silence after it (wiki: AUDIO PAUSES). A part without speech runs has no pauses.

use crate::autocut::lines::{Line, PartWords};
use serde::Serialize;

/// Shorter silences are the rhythm of speech, not something to cut (src/ui/unheard.js uses the same bar).
const MIN_PAUSE_S: f64 = 0.3;

/// Silence `s`–`e` in part `part`, inside line `line` after word `after_word` (1-based), or after the line
/// when `after_word` is None.
#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
pub struct Pause {
    pub part: u32,
    pub line: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub after_word: Option<usize>,
    pub s: f64,
    pub e: f64,
}

impl Pause {
    pub fn seconds(&self) -> f64 {
        self.e - self.s
    }
}

pub fn find(parts: &[PartWords], lines: &[Line]) -> Vec<Pause> {
    parts.iter().flat_map(|part| in_part(part, lines)).collect()
}

fn in_part(part: &PartWords, lines: &[Line]) -> Vec<Pause> {
    part.speech
        .windows(2)
        .filter(|w| w[1].s - w[0].e >= MIN_PAUSE_S)
        .filter_map(|w| place(part, lines, w[0].e, w[1].s))
        .collect()
}

/// Which line the silence belongs to: the word said last before its middle. None before the first word.
fn place(part: &PartWords, lines: &[Line], s: f64, e: f64) -> Option<Pause> {
    let middle = (s + e) / 2.0;
    let word = part.words.iter().rposition(|w| w.s < middle)?;
    let line = lines.iter().find(|l| l.part == part.id && l.from <= word && word < l.to)?;
    let after_word = (word + 1 < line.to).then_some(word - line.from + 1);
    Some(Pause { part: part.id, line: line.id, after_word, s, e })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::autocut::lines::{sample::part, split};
    use crate::speech::Span;

    fn with_speech(text: &str, runs: &[(f64, f64)]) -> PartWords {
        PartWords { speech: runs.iter().map(|&(s, e)| Span { s, e }).collect(), ..part(1, text) }
    }

    #[test]
    fn a_silence_between_sentences_is_a_pause_after_the_line() {
        // "One two." 0–0.9 s · "|" 2 s · "Three four." from 3.0 s
        let p = with_speech("One two. | Three four.", &[(0.0, 0.8), (3.1, 4.0)]);
        let got = find(&[p.clone()], &split(&[p]));
        assert_eq!(got, [Pause { part: 1, line: 1, after_word: None, s: 0.8, e: 3.1 }]);
    }

    #[test]
    fn a_silence_inside_a_sentence_names_the_word_before_it() {
        // A 0.5 s silence between words 2 and 3 of one line (under the 1 s that would end the line).
        let mut p = with_speech("And then we go.", &[(0.0, 0.95), (1.45, 2.4)]);
        for w in &mut p.words[2..] {
            (w.s, w.e) = (w.s + 0.5, w.e + 0.5);
        }
        let got = find(&[p.clone()], &split(&[p]));
        assert_eq!(got.iter().map(|p| (p.line, p.after_word)).collect::<Vec<_>>(), [(1, Some(2))]);
    }

    #[test]
    fn short_holes_and_parts_without_speech_runs_give_no_pauses() {
        let p = with_speech("And then we go.", &[(0.0, 0.85), (1.05, 2.0)]);
        assert!(find(&[p.clone()], &split(&[p])).is_empty(), "0.2 s is speech rhythm");
        let old = part(1, "One two. | Three four.");
        assert!(find(&[old.clone()], &split(&[old])).is_empty(), "an old transcript has no speech runs");
    }

    #[test]
    fn silence_before_the_first_word_is_not_a_pause() {
        let p = with_speech("Hi there.", &[(0.0, 0.0), (0.0, 0.9)]);
        assert!(find(&[p.clone()], &split(&[p])).is_empty());
    }
}
