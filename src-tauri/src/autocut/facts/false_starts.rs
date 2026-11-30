//! A likely false start: a line broken off without a sentence mark (so it ended at a pause or the end of the
//! part), whose next line, in the same part, starts the same way: "So today I want, um, | So today I want to…".

use crate::autocut::lines::Line;

/// How many first words must match. One ("so", "and") is too common to mean anything.
const SAME_START: usize = 2;

pub fn is_false_start(line: &Line, next: Option<&Line>, words: &[String], next_words: Option<&Vec<String>>) -> bool {
    let (Some(next), Some(next_words)) = (next, next_words) else { return false };
    let broken_off = !line.text.trim_end().ends_with(['.', '?', '!']);
    let start = |w: &[String]| w.iter().filter(|w| !w.is_empty()).take(SAME_START).cloned().collect::<Vec<_>>();
    let (mine, theirs) = (start(words), start(next_words));
    broken_off && next.part == line.part && mine.len() == SAME_START && mine == theirs
}

#[cfg(test)]
mod tests {
    use crate::autocut::facts::find;
    use crate::autocut::lines::{sample::part, split};

    fn starts(parts: &[crate::autocut::lines::PartWords]) -> Vec<u32> {
        let lines = split(parts);
        find(parts, &lines).lines.iter().filter(|f| f.false_start).map(|f| f.line).collect()
    }

    #[test]
    fn a_line_broken_off_and_started_again_is_a_false_start() {
        assert_eq!(starts(&[part(1, "So today I want, um, | So today I want to show you.")]), [1]);
    }

    #[test]
    fn a_finished_sentence_is_not_one() {
        assert!(starts(&[part(1, "So today we start. So today we end.")]).is_empty());
    }

    #[test]
    fn a_different_next_line_or_another_part_is_not_one() {
        assert!(starts(&[part(1, "So today I want | Then we go.")]).is_empty());
        assert!(starts(&[part(1, "So today I want"), part(2, "So today I want more.")]).is_empty());
    }
}
