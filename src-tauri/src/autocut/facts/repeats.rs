//! Repeats inside a line: a phrase of one to six words said again right after itself ("the the",
//! "I want I want to"). Retakes across lines are `similar::groups`; repeats far apart are style, not stumbles.

use super::Repeat;

/// A restarted sentence is often five or six words before the speaker restarts ("you take the flour and").
const LONGEST: usize = 6;

/// Each repeat once, longest phrase first where two overlap; positions 1-based.
pub fn in_line(words: &[String]) -> Vec<Repeat> {
    let mut found = Vec::new();
    let mut i = 0;
    while i < words.len() {
        match (1..=LONGEST).rev().find(|&n| said_again(words, i, n)) {
            Some(n) => {
                found.push(Repeat { first: (i + 1, i + n), again: (i + n + 1, i + 2 * n) });
                i += n;
            }
            None => i += 1,
        }
    }
    found
}

fn said_again(words: &[String], at: usize, n: usize) -> bool {
    let (a, b) = (&words.get(at..at + n), &words.get(at + n..at + 2 * n));
    let same = matches!((a, b), (Some(a), Some(b)) if a == b && a.iter().all(|w| !w.is_empty()));
    same && !(n == 1 && EMPHASIS.contains(&words[at].as_str()))
}

/// Words said twice on purpose ("really really", "no no", "sehr sehr"): a double of one is emphasis, not a stutter.
const EMPHASIS: [&str; 22] = [
    "really", "very", "so", "much", "many", "way", "far", "super", "too", "more", "no", "yes", "yeah", "please", "bye", "ha",
    "sehr", "ganz", "viel", "ja", "nein", "nie",
];

/// Whether the word at `pos` (1-based) is one copy of an emphasis double; `pos` of its twin if so.
pub fn emphasis_twin(words: &[String], pos: usize) -> Option<usize> {
    let w = words.get(pos.checked_sub(1)?)?;
    if !EMPHASIS.contains(&w.as_str()) {
        return None;
    }
    [pos.checked_sub(1), Some(pos + 1)].into_iter().flatten().filter(|&p| p >= 1).find(|&p| words.get(p - 1) == Some(w))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repeats(text: &str) -> Vec<((usize, usize), (usize, usize))> {
        let words: Vec<String> = text.split_whitespace().map(crate::autocut::similar::token).collect();
        in_line(&words).iter().map(|r| (r.first, r.again)).collect()
    }

    #[test]
    fn a_doubled_word_is_a_repeat() {
        assert_eq!(repeats("So the the plan"), [((2, 2), (3, 3))]);
    }

    #[test]
    fn the_longest_phrase_said_again_wins() {
        assert_eq!(repeats("I want, I want to show you"), [((1, 2), (3, 4))]);
    }

    #[test]
    fn each_restart_of_a_sentence_is_a_repeat_even_five_words_long() {
        // Eval case 02: two false starts, the second five words long, before the full sentence.
        let got = repeats("You take the you take the flour and you take the flour and sift it");
        assert_eq!(got, [((1, 3), (4, 6)), ((4, 8), (9, 13))]);
    }

    #[test]
    fn an_emphasis_double_is_not_a_repeat() {
        // Eval case 06: "really really" for emphasis was tagged and then cut as a stutter.
        assert!(repeats("I really really like how fast it is").is_empty());
        assert!(repeats("No, no, that is wrong").is_empty());
        assert_eq!(repeats("It is so so the the best"), [((5, 5), (6, 6))]);
    }

    #[test]
    fn an_emphasis_twin_is_found_on_either_side() {
        let words: Vec<String> = "I really really like it".split_whitespace().map(crate::autocut::similar::token).collect();
        assert_eq!((emphasis_twin(&words, 2), emphasis_twin(&words, 3)), (Some(3), Some(2)));
        assert_eq!((emphasis_twin(&words, 1), emphasis_twin(&words, 4), emphasis_twin(&words, 9)), (None, None, None));
    }

    #[test]
    fn the_same_word_apart_is_not_a_repeat() {
        assert!(repeats("The cat saw the dog").is_empty());
        assert!(repeats("one two three").is_empty());
    }
}
