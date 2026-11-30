//! The dry run: the proposed cuts checked before they are applied. It sums them up per kind and warns where
//! a cut may sound wrong (an edge inside speech, two cuts overlapping) or where Claude asked for one we skipped.

use super::decide::{Cut, Op};
use super::lines::PartWords;
use crate::claude::picks::Kind;
use crate::speech::Span;
use serde::Serialize;
use std::collections::BTreeMap;

/// An edge this close to a speech run's end counts as on it: word times are rough.
const EDGE_S: f64 = 0.05;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct KindTotal {
    pub kind: Kind,
    pub count: usize,
    pub seconds: f64,
}

#[derive(Serialize, Debug, Clone, Default, PartialEq)]
pub struct DryRun {
    pub kinds: Vec<KindTotal>,
    /// Seconds all cuts take out together.
    pub seconds: f64,
    pub warnings: Vec<String>,
}

/// `skipped`: Claude's asks that weren't turned into cuts, as `decide::cuts` explained them.
pub fn check(cuts: &[Cut], skipped: Vec<String>, parts: &[PartWords]) -> DryRun {
    let mut warnings = skipped;
    warnings.extend(overlaps(cuts));
    let mid_speech = cuts.iter().filter(|c| cuts_into_speech(c, parts)).count();
    match mid_speech {
        0 => {}
        1 => warnings.push("1 cut starts or ends while someone is talking: listen to where it joins".into()),
        n => warnings.push(format!("{n} cuts start or end while someone is talking: listen to where they join")),
    }
    let kinds = totals(cuts);
    let seconds = round(kinds.iter().map(|k| k.seconds).sum());
    DryRun { kinds, seconds, warnings }
}

fn totals(cuts: &[Cut]) -> Vec<KindTotal> {
    let mut by_kind: BTreeMap<Kind, (usize, f64)> = BTreeMap::new();
    for c in cuts {
        let t = by_kind.entry(c.kind).or_default();
        *t = (t.0 + 1, t.1 + (c.e - c.s));
    }
    by_kind.into_iter().map(|(kind, (count, seconds))| KindTotal { kind, count, seconds: round(seconds) }).collect()
}

fn overlaps(cuts: &[Cut]) -> Vec<String> {
    let mut sorted: Vec<&Cut> = cuts.iter().collect();
    sorted.sort_by(|a, b| (a.part, a.s).partial_cmp(&(b.part, b.s)).unwrap());
    sorted
        .windows(2)
        .filter(|w| w[0].part == w[1].part && w[1].s < w[0].e)
        .map(|w| format!("Cuts in lines {} and {} overlap", w[0].line, w[1].line))
        .collect()
}

/// Only line and pause cuts: a word cut is inside speech by design, so warning about it says nothing.
fn cuts_into_speech(cut: &Cut, parts: &[PartWords]) -> bool {
    if cut.op == Op::Words {
        return false;
    }
    let speech = parts.iter().find(|p| p.id == cut.part).map_or(&[][..], |p| &p.speech[..]);
    [cut.s, cut.e].iter().any(|&t| speech.iter().any(|run| inside(run, t)))
}

fn inside(run: &Span, t: f64) -> bool {
    t > run.s + EDGE_S && t < run.e - EDGE_S
}

fn round(seconds: f64) -> f64 {
    (seconds * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::super::decide::Source;
    use super::super::lines::sample::part;
    use super::*;

    fn cut(line: u32, s: f64, e: f64, kind: Kind) -> Cut {
        Cut { line, part: 1, from: 0, to: 1, s, e, reason: String::new(), kind, source: Source::Claude, op: Op::Line, instead: None }
    }

    fn talking(runs: &[(f64, f64)]) -> Vec<PartWords> {
        vec![PartWords { speech: runs.iter().map(|&(s, e)| Span { s, e }).collect(), ..part(1, "Hi.") }]
    }

    #[test]
    fn sums_cuts_per_kind() {
        let cuts = [cut(1, 0.0, 1.5, Kind::Retake), cut(2, 2.0, 2.3, Kind::Filler), cut(3, 3.0, 3.25, Kind::Filler)];
        let d = check(&cuts, vec![], &talking(&[]));
        let got: Vec<_> = d.kinds.iter().map(|k| (k.kind, k.count, k.seconds)).collect();
        assert_eq!(got, [(Kind::Retake, 1, 1.5), (Kind::Filler, 2, 0.55)]);
        assert_eq!((d.seconds, d.warnings.len()), (2.05, 0));
    }

    #[test]
    fn warns_once_for_all_cuts_whose_edges_fall_inside_speech() {
        let runs = talking(&[(0.0, 3.0), (6.0, 6.5)]);
        let near_an_end = cut(3, 6.02, 7.0, Kind::Other);
        let one = check(&[cut(1, 1.0, 2.0, Kind::Filler), near_an_end.clone()], vec![], &runs);
        assert_eq!(one.warnings, ["1 cut starts or ends while someone is talking: listen to where it joins"]);
        let two = check(&[cut(1, 1.0, 2.0, Kind::Filler), cut(2, 2.5, 5.0, Kind::Pause), near_an_end], vec![], &runs);
        assert_eq!(two.warnings, ["2 cuts start or end while someone is talking: listen to where they join"]);
    }

    #[test]
    fn a_word_cut_inside_speech_is_no_warning_a_line_cut_ending_mid_speech_is() {
        let runs = talking(&[(0.0, 3.0)]);
        let filler = Cut { op: Op::Words, ..cut(1, 1.0, 1.4, Kind::Filler) };
        assert!(check(&[filler], vec![], &runs).warnings.is_empty());
        assert_eq!(check(&[cut(1, 0.0, 1.4, Kind::Stumble)], vec![], &runs).warnings.len(), 1);
    }

    #[test]
    fn warns_about_overlaps_and_keeps_the_skipped_asks() {
        let cuts = [cut(2, 1.0, 2.0, Kind::Filler), cut(1, 0.0, 1.5, Kind::Retake)];
        let d = check(&cuts, vec!["Line 9 has no word 4".into()], &talking(&[]));
        assert_eq!(d.warnings, ["Line 9 has no word 4", "Cuts in lines 1 and 2 overlap"]);
    }
}
