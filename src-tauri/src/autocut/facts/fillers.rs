//! Filler words: sounds that carry no meaning in any sentence. Words that are fillers only sometimes
//! ("like", "so", "you know") stay out: telling those apart is Claude's job, not a list's.

/// English and German hesitation sounds, as `similar::token` writes them.
const FILLERS: [&str; 12] = ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "hmm", "mm", "äh", "ähm"];

/// 1-based positions of the filler words in a line's words.
pub fn positions(words: &[String]) -> Vec<usize> {
    words.iter().enumerate().filter(|(_, w)| FILLERS.contains(&w.as_str())).map(|(i, _)| i + 1).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(text: &str) -> Vec<String> {
        text.split_whitespace().map(crate::autocut::similar::token).collect()
    }

    #[test]
    fn hesitation_sounds_are_found_with_their_positions() {
        assert_eq!(positions(&words("So, um, today uh I want ähm")), [2, 4, 7]);
    }

    #[test]
    fn words_that_are_fillers_only_sometimes_are_left_to_claude() {
        assert!(positions(&words("I like it, you know, so")).is_empty());
        assert!(positions(&words("Umbrella and errand")).is_empty(), "whole words only");
    }
}
