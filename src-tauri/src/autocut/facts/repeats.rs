//! Repeats inside a line: a phrase of one to four words said again right after itself ("the the",
//! "I want I want to"). Retakes across lines are `similar::groups`; repeats far apart are style, not stumbles.

use super::Repeat;

const LONGEST: usize = 4;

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
    matches!((a, b), (Some(a), Some(b)) if a == b && a.iter().all(|w| !w.is_empty()))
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
    fn the_same_word_apart_is_not_a_repeat() {
        assert!(repeats("The cat saw the dog").is_empty());
        assert!(repeats("one two three").is_empty());
    }
}
