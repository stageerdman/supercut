//! The app-side editing tools: facts worked out in code before Claude is asked, so Claude judges and never
//! measures. Claude reads them as short tags per line (`prompt`), and `decide` uses the pauses to run
//! "shorten pauses". Word positions are 1-based within a line, as Claude reads them.

mod false_starts;
mod fillers;
mod pauses;
mod repeats;

use super::lines::{Line, PartWords};
use serde::Serialize;

pub use pauses::Pause;
pub use repeats::emphasis_twin;

/// A phrase said twice in a row inside a line: words `first` then again as `again` (1-based, inclusive).
#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
pub struct Repeat {
    pub first: (usize, usize),
    pub again: (usize, usize),
}

/// What the tools found in one line.
#[derive(Serialize, Debug, Clone, Default, PartialEq)]
pub struct LineFacts {
    pub line: u32,
    pub fillers: Vec<usize>,
    pub repeats: Vec<Repeat>,
    pub false_start: bool,
}

impl LineFacts {
    pub fn is_empty(&self) -> bool {
        self.fillers.is_empty() && self.repeats.is_empty() && !self.false_start
    }
}

/// Everything found: per-line facts (only lines with something to say) and the real pauses.
#[derive(Serialize, Debug, Clone, Default, PartialEq)]
pub struct Facts {
    pub lines: Vec<LineFacts>,
    pub pauses: Vec<Pause>,
}

impl Facts {
    pub fn of_line(&self, id: u32) -> Option<&LineFacts> {
        self.lines.iter().find(|f| f.line == id)
    }

    pub fn pauses_in(&self, id: u32) -> impl Iterator<Item = &Pause> {
        self.pauses.iter().filter(move |p| p.line == id)
    }
}

pub fn find(parts: &[PartWords], lines: &[Line]) -> Facts {
    let tokens: Vec<Vec<String>> = lines.iter().map(words_of).collect();
    let per_line = lines.iter().enumerate().map(|(i, l)| LineFacts {
        line: l.id,
        fillers: fillers::positions(&tokens[i]),
        repeats: repeats::in_line(&tokens[i]),
        false_start: false_starts::is_false_start(l, lines.get(i + 1), &tokens[i], tokens.get(i + 1)),
    });
    Facts { lines: per_line.filter(|f| !f.is_empty()).collect(), pauses: pauses::find(parts, lines) }
}

/// The line's words as compared, one per word Claude sees, so index + 1 is the word's position.
/// A word that is only punctuation stays as "" to keep the positions.
pub fn words_of(line: &Line) -> Vec<String> {
    line.text.split_whitespace().map(super::similar::token).collect()
}

#[cfg(test)]
mod tests {
    use super::super::lines::{sample::part, split};
    use super::*;

    #[test]
    fn only_lines_with_facts_are_listed() {
        let parts = [part(1, "Hello there. So um the the plan is simple.")];
        let facts = find(&parts, &split(&parts));
        assert_eq!(facts.lines.len(), 1);
        let f = &facts.lines[0];
        assert_eq!((f.line, f.fillers.as_slice()), (2, &[2][..]));
        assert_eq!(f.repeats, [Repeat { first: (3, 3), again: (4, 4) }]);
        assert!(facts.pauses.is_empty(), "no speech runs, no pauses");
    }
}
