//! Speech the transcript has no words for ("unheard spots"), and a second listen to the longer ones.
//! Spots are the speech runs minus the time words cover: the same rule as `src/ui/unheard.js`, locked by the
//! shared fixture `test/fixtures/unheard-cases.json`. Spec: design/unrecognised-words.md; numbers: the wiki in
//! updates/2026-12-06 DETECT UNRECOGNISED WORDS.

use crate::audio::RATE;
use crate::log;
use crate::recognizer::SpeechRecognizer;
use crate::speech::Span;
use crate::transcribe::{hear, ms};
use crate::words::Word;
use serde::{Deserialize, Serialize};

/// Seconds: shorter pieces are word edges running long, not missed speech.
pub const MIN_UNHEARD: f64 = 0.3;
/// Seconds: shorter spots are mostly one clipped syllable, and a second listen rarely finds anything in them.
pub const LISTEN_MIN: f64 = 0.5;
/// Seconds: from here a spot is mostly real speech (`STRONG_UNHEARD` in unheard.js). Shorter ones are strong
/// only when a second listen heard words in them.
pub const STRONG: f64 = 0.8;
/// Seconds of audio on each side of a spot: alone, a short clip is heard as English ("Yeah.").
const CONTEXT: f64 = 2.0;
/// A word starting this much before the spot still belongs to it: word times are coarse.
const EARLY: f64 = 0.08;
/// Transcript words this close to a spot are what the context re-hear tends to repeat.
const NEAR: f64 = 1.0;
/// Float subtraction must not drop a spot of exactly `MIN_UNHEARD` (2.3 − 2.0 = 0.29999…).
const TOLERANCE: f64 = 1e-9;

/// What a second listen heard in one spot. `s`, `e` = the spot.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Heard {
    pub s: f64,
    pub e: f64,
    pub text: String,
}

/// Each speech run minus the time words cover, pieces of at least `MIN_UNHEARD`, in time order.
pub fn spots(speech: &[Span], words: &[Word]) -> Vec<Span> {
    let mut out = Vec::new();
    for run in speech {
        let mut at = run.s;
        for w in words {
            if w.e <= at || w.s >= run.e {
                continue;
            }
            push_long(&mut out, at, w.s);
            at = at.max(w.e);
        }
        push_long(&mut out, at, run.e);
    }
    out
}

fn push_long(out: &mut Vec<Span>, s: f64, e: f64) {
    if e - s >= MIN_UNHEARD - TOLERANCE {
        out.push(Span { s, e });
    }
}

/// Listens again to each spot of at least `LISTEN_MIN`, with `CONTEXT` around it, and keeps the new words that
/// start inside it. A recognizer error skips that spot: a guess is a bonus, never a reason to fail the transcript.
/// `each()` is called once per spot listened to, for progress.
pub fn listen(
    rec: &mut dyn SpeechRecognizer,
    samples: &[f32],
    words: &[Word],
    spots: &[Span],
    trace: &str,
    mut each: impl FnMut(),
) -> Vec<Heard> {
    let mut out = Vec::new();
    for spot in spots.iter().filter(|s| worth_listening(s)) {
        match listen_one(rec, samples, words, spot) {
            Ok(Some(h)) => out.push(h),
            Ok(None) => {}
            Err(e) => log::warn("transcribe", trace, format!("second listen at {:.2}-{:.2} s skipped: {e}", spot.s, spot.e)),
        }
        each();
    }
    out
}

/// What the second listen heard inside `spot`: the overlapping entries' text, joined (`withStrength` in
/// unheard.js). None when nothing was heard there.
pub fn guess(spot: &Span, heard: &[Heard]) -> Option<String> {
    let texts: Vec<&str> =
        heard.iter().filter(|h| !h.text.is_empty() && h.s < spot.e && h.e > spot.s).map(|h| h.text.as_str()).collect();
    (!texts.is_empty()).then(|| texts.join(" "))
}

/// Strong spots reach Magic; faint ones only show as a quiet mark.
pub fn is_strong(spot: &Span, guess: Option<&str>) -> bool {
    spot.e - spot.s >= STRONG - TOLERANCE || guess.is_some()
}

pub fn worth_listening(spot: &Span) -> bool {
    spot.e - spot.s >= LISTEN_MIN - TOLERANCE
}

fn listen_one(
    rec: &mut dyn SpeechRecognizer,
    samples: &[f32],
    words: &[Word],
    spot: &Span,
) -> Result<Option<Heard>, crate::error::AppError> {
    let sample = |t: f64| ((t.max(0.0) * RATE as f64) as usize).min(samples.len());
    let (a, b) = (sample(spot.s - CONTEXT), sample(spot.e + CONTEXT));
    let near: Vec<String> =
        words.iter().filter(|w| w.e > spot.s - NEAR && w.s < spot.e + NEAR).map(|w| normalised(&w.w)).collect();
    let text = hear(rec, samples, a, b)?
        .into_iter()
        .filter(|w| w.s >= spot.s - EARLY && w.s < spot.e)
        .filter(|w| !near.contains(&normalised(&w.w)))
        .map(|w| w.w)
        .collect::<Vec<_>>()
        .join(" ");
    let text = text.trim();
    Ok((!text.is_empty()).then(|| Heard { s: ms(spot.s), e: ms(spot.e), text: text.into() }))
}

/// "Ano," and "ano" are the same word heard twice.
fn normalised(word: &str) -> String {
    word.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::AppError;
    use crate::recognizer::Token;
    use crate::transcribe::fake::{spoken, Marked};
    use serde::Deserialize;

    fn span(s: f64, e: f64) -> Span {
        Span { s, e }
    }

    fn word(w: &str, s: f64, e: f64) -> Word {
        Word { w: w.into(), s, e }
    }

    #[derive(Deserialize)]
    struct Case {
        name: String,
        speech: Vec<Span>,
        words: Vec<Span>,
        want: Vec<Span>,
    }

    #[test]
    fn spots_match_the_js_model_on_the_shared_fixture() {
        let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures/unheard-cases.json");
        let cases: Vec<Case> = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
        assert!(cases.len() >= 5);
        for c in cases {
            let words: Vec<Word> = c.words.iter().map(|w| word("", w.s, w.e)).collect();
            assert_eq!(spots(&c.speech, &words), c.want, "{}", c.name);
        }
    }

    /// `Marked` underneath; counts the windows it is sent and fails the ones listed in `fail`.
    struct Spy {
        calls: usize,
        fail: Vec<usize>,
    }

    impl SpeechRecognizer for Spy {
        fn recognize(&mut self, samples: &[f32]) -> Result<Vec<Token>, AppError> {
            self.calls += 1;
            if self.fail.contains(&self.calls) {
                return Err(AppError::Recognize("out of memory".into()));
            }
            Marked.recognize(samples)
        }
    }

    fn spy() -> Spy {
        Spy { calls: 0, fail: vec![] }
    }

    /// w1 w2 w3 said; the transcript lost w2, so [0.7, 2.0) is a spot.
    fn lost_middle_word() -> (Vec<f32>, Vec<Word>) {
        let said = [span(0.2, 0.7), span(1.0, 1.6), span(2.0, 2.5)];
        (spoken(6.0, &said), vec![word("w1", 0.2, 0.7), word("w3", 2.0, 2.5)])
    }

    #[test]
    fn a_word_starting_inside_the_spot_comes_back_its_neighbours_do_not() {
        let (samples, words) = lost_middle_word();
        let got = listen(&mut spy(), &samples, &words, &[span(0.7, 2.0)], "test", || {});
        assert_eq!(got, [Heard { s: 0.7, e: 2.0, text: "w2".into() }]);
    }

    #[test]
    fn a_word_that_repeats_a_neighbour_is_dropped() {
        let (mut samples, _) = lost_middle_word();
        samples[RATE..RATE * 16 / 10].fill(1.0); // "w1" again inside the spot: a context echo
        let words = [word("W1,", 0.2, 0.7), word("w3", 2.0, 2.5)];
        assert!(listen(&mut spy(), &samples, &words, &[span(0.7, 2.0)], "test", || {}).is_empty());
    }

    #[test]
    fn spots_under_half_a_second_are_never_sent() {
        let (samples, words) = lost_middle_word();
        let mut rec = spy();
        let mut listened = 0;
        listen(&mut rec, &samples, &words, &[span(0.7, 1.19), span(3.0, 3.49)], "test", || listened += 1);
        assert_eq!((rec.calls, listened), (0, 0));
    }

    #[test]
    fn one_failing_spot_skips_only_that_spot() {
        let said = [span(1.0, 1.6), span(5.0, 5.6)];
        let samples = spoken(8.0, &said);
        let mut rec = Spy { calls: 0, fail: vec![1] };
        let mut listened = 0;
        let got = listen(&mut rec, &samples, &[], &[span(0.9, 1.7), span(4.9, 5.7)], "test", || listened += 1);
        assert_eq!(got, [Heard { s: 4.9, e: 5.7, text: "w2".into() }]);
        assert_eq!(listened, 2, "a failed spot still counts as listened, so progress finishes");
    }

    /// Live (skips until `npm run fetch-model`): drop one word from a real transcript; listening again to the
    /// hole it leaves brings that word back.
    #[test]
    fn live_a_removed_word_is_heard_again() {
        use crate::{audio, parakeet, transcribe::fake::ffmpeg, vad};
        let wav = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../models/en.wav");
        if !(parakeet::model_ready(&parakeet::model_dir()) && wav.is_file()) {
            return println!("# skipped: model not downloaded");
        }
        let samples = audio::decode(&ffmpeg(), &wav).unwrap();
        let speech = vad::speech(&samples).unwrap();
        let t = parakeet::with_model(&parakeet::model_dir(), |p| {
            crate::transcribe::transcribe_samples(p, &samples, &speech, "test", |_, _| {})
        })
        .unwrap();
        let k = (0..t.words.len()).max_by(|&a, &b| (t.words[a].e - t.words[a].s).total_cmp(&(t.words[b].e - t.words[b].s))).unwrap();
        let mut words = t.words.clone();
        let gone = words.remove(k);
        let spot = [span(gone.s, gone.e.max(gone.s + LISTEN_MIN))];
        let got = parakeet::with_model(&parakeet::model_dir(), |p| Ok(listen(p, &samples, &words, &spot, "test", || {}))).unwrap();
        println!("# removed {:?}, heard {got:?}", gone.w);
        let close_spelling: String = normalised(&gone.w).chars().take(3).collect();
        assert!(got.iter().any(|h| normalised(&h.text).contains(&close_spelling)));
    }

    #[test]
    fn the_window_is_clamped_to_the_recording() {
        let samples = spoken(1.0, &[span(0.1, 0.8)]);
        let got = listen(&mut spy(), &samples, &[], &[span(0.0, 1.0)], "test", || {});
        assert_eq!(got, [Heard { s: 0.0, e: 1.0, text: "w1".into() }]);
    }
}
