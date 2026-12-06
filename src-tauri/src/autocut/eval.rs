//! The editing-quality check (`npm run eval`): Magic's real engine and this Mac's Claude on the
//! transcripts in `eval/cases`, scored against the cuts a good editor would make.
//!
//! A case is plain text. Words get made-up times (0.3 s each, 0.1 s apart); `[1.8]` is 1.8 s of silence;
//! `{…}` wraps the words (or a pause) a good editor cuts. The first `# ` line names the case.
//! Words are scored one by one: right (meant to go and went), wrong (meant to stay and went),
//! missed (meant to go and stayed), broken (cut through the middle of a word). A pause counts as cut
//! when at least half its silence is gone; pauses next to a word that goes are not scored (either is fine).
//!
//! The parser and scorer are tested in `npm test`; the live run is `#[ignore]`d and only runs from `npm run eval`.

use super::decide::Cut;
use super::lines::PartWords;
use crate::speech::Span;
use crate::words::Word;
use serde::Serialize;
use std::path::{Path, PathBuf};

const WORD_S: f64 = 0.3;
const GAP_S: f64 = 0.1;
/// Gaps this long or longer are silences (the same bar as `facts::pauses`).
const SILENCE_S: f64 = 0.3;

/// One scored unit of a case, `s`–`e` seconds: a word, or the silence before the next word.
#[derive(Debug, Clone, PartialEq)]
struct Unit {
    s: f64,
    e: f64,
    cut: bool,
    /// The word's text, or None for a pause.
    word: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Case {
    pub name: String,
    pub about: String,
    units: Vec<Unit>,
}

impl Case {
    /// The transcript Magic sees: one part with words and speech runs.
    pub fn part(&self) -> PartWords {
        let words: Vec<Word> = self.units.iter().filter_map(|u| u.word.as_ref().map(|w| Word { w: w.clone(), s: u.s, e: u.e })).collect();
        let mut speech: Vec<Span> = Vec::new();
        for w in &words {
            match speech.last_mut() {
                Some(run) if w.s - run.e < SILENCE_S => run.e = w.e,
                _ => speech.push(Span { s: w.s, e: w.e }),
            }
        }
        PartWords { id: 1, words, speech, heard: vec![] }
    }
}

pub fn parse(name: &str, text: &str) -> Case {
    let mut about = String::new();
    let (mut units, mut t, mut inside, mut gap) = (Vec::new(), 0.0, false, None::<(f64, bool)>);
    for line in text.lines() {
        if let Some(c) = line.trim().strip_prefix('#') {
            if about.is_empty() {
                about = c.trim().to_owned();
            }
            continue;
        }
        for token in line.split_whitespace() {
            let mut tok = token;
            if let Some(rest) = tok.strip_prefix('{') {
                (inside, tok) = (true, rest);
            }
            let closes = tok.ends_with('}');
            tok = tok.trim_end_matches('}');
            if let Some(secs) = tok.strip_prefix('[').and_then(|x| x.strip_suffix(']')) {
                let secs: f64 = secs.parse().unwrap_or_else(|_| panic!("{name}: bad pause {token}"));
                gap = Some((secs, inside));
            } else if !tok.is_empty() {
                let s = if units.is_empty() { 0.0 } else { t + gap.map_or(GAP_S, |g| g.0) };
                if let (Some((secs, cut)), false) = (gap, units.is_empty()) {
                    units.push(Unit { s: s - secs, e: s, cut, word: None });
                }
                units.push(Unit { s, e: s + WORD_S, cut: inside, word: Some(tok.to_owned()) });
                (t, gap) = (s + WORD_S, None);
            }
            if closes {
                inside = false;
            }
        }
    }
    Case { name: name.to_owned(), about, units }
}

pub fn cases_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../eval")
}

pub fn load() -> Vec<Case> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(cases_dir().join("cases")).unwrap().map(|e| e.unwrap().path()).collect();
    files.retain(|p| p.extension().is_some_and(|x| x == "txt"));
    files.sort();
    files.iter().map(|p| parse(&p.file_stem().unwrap().to_string_lossy(), &std::fs::read_to_string(p).unwrap())).collect()
}

/// Seconds of `s`–`e` inside any cut.
fn covered(s: f64, e: f64, cuts: &[Cut]) -> f64 {
    let mut spans: Vec<(f64, f64)> = cuts.iter().map(|c| (c.s.max(s), c.e.min(e))).filter(|(a, b)| b > a).collect();
    spans.sort_by(|a, b| a.0.total_cmp(&b.0));
    let (mut sum, mut end) = (0.0, s);
    for (a, b) in spans {
        let a = a.max(end);
        if b > a {
            sum += b - a;
            end = b;
        }
    }
    sum
}

#[derive(Serialize, Debug, Default, Clone, PartialEq)]
pub struct Score {
    pub right: usize,
    pub wrong: usize,
    pub missed: usize,
    pub broken: usize,
    pub pauses_right: usize,
    pub pauses_wrong: usize,
    pub pauses_missed: usize,
    /// Words a good editor cuts / keeps, and pauses scored.
    pub to_cut: usize,
    pub to_keep: usize,
    pub pauses: usize,
    /// The words behind wrong / missed / broken, to read what went wrong.
    pub wrong_words: Vec<String>,
    pub missed_words: Vec<String>,
    pub broken_words: Vec<String>,
}

impl Score {
    /// Share of scored units handled right: 1.0 is a perfect edit.
    pub fn accuracy(&self) -> f64 {
        let units = self.to_cut + self.to_keep + self.pauses;
        let bad = self.wrong + self.missed + self.broken + self.pauses_wrong + self.pauses_missed;
        if units == 0 { 1.0 } else { 1.0 - bad as f64 / units as f64 }
    }

    pub fn add(&mut self, o: &Score) {
        self.right += o.right;
        self.wrong += o.wrong;
        self.missed += o.missed;
        self.broken += o.broken;
        self.pauses_right += o.pauses_right;
        self.pauses_wrong += o.pauses_wrong;
        self.pauses_missed += o.pauses_missed;
        self.to_cut += o.to_cut;
        self.to_keep += o.to_keep;
        self.pauses += o.pauses;
    }
}

/// The same word said twice in a row ("the the") gives the same video whichever copy goes, so within
/// such a run the editor's cuts are lined up with the copies that went before scoring.
fn line_up_repeats(u: &[Unit], went: &[bool]) -> Vec<bool> {
    let mut expect: Vec<bool> = u.iter().map(|x| x.cut).collect();
    let norm = |w: &str| w.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
    let words: Vec<usize> = (0..u.len()).filter(|&i| u[i].word.is_some()).collect();
    let mut a = 0;
    while a < words.len() {
        let key = norm(u[words[a]].word.as_deref().unwrap());
        let mut b = a + 1;
        while b < words.len() && norm(u[words[b]].word.as_deref().unwrap()) == key {
            b += 1;
        }
        let run = &words[a..b];
        let mut left = run.iter().filter(|&&i| u[i].cut).count();
        for pass_went in [true, false] {
            for &i in run.iter().filter(|&&i| went[i] == pass_went) {
                expect[i] = left > 0;
                left = left.saturating_sub(1);
            }
        }
        a = b;
    }
    expect
}

pub fn score(case: &Case, cuts: &[Cut]) -> Score {
    let mut sc = Score::default();
    let u = &case.units;
    let shares: Vec<f64> = u.iter().map(|x| covered(x.s, x.e, cuts) / (x.e - x.s)).collect();
    let expect = line_up_repeats(u, &shares.iter().map(|&s| s >= 0.5).collect::<Vec<_>>());
    for (i, unit) in u.iter().enumerate() {
        let share = shares[i];
        let went = share >= 0.5;
        let unit = &Unit { cut: expect[i], ..unit.clone() };
        match &unit.word {
            Some(w) => {
                if unit.cut { sc.to_cut += 1 } else { sc.to_keep += 1 }
                if share > 0.1 && share < 0.9 {
                    sc.broken += 1;
                    sc.broken_words.push(w.clone());
                } else if went && unit.cut {
                    sc.right += 1;
                } else if went {
                    sc.wrong += 1;
                    sc.wrong_words.push(w.clone());
                } else if unit.cut {
                    sc.missed += 1;
                    sc.missed_words.push(w.clone());
                }
            }
            None => {
                let next_to_a_cut = [i.checked_sub(1), Some(i + 1)].iter().flatten().any(|&j| u.get(j).is_some_and(|n| expect[j] && n.word.is_some()));
                if next_to_a_cut && !unit.cut {
                    continue;
                }
                sc.pauses += 1;
                let gap = format!("[{:.1}]", unit.e - unit.s);
                match (unit.cut, went) {
                    (true, true) => sc.pauses_right += 1,
                    (true, false) => {
                        sc.pauses_missed += 1;
                        sc.missed_words.push(gap);
                    }
                    (false, true) => {
                        sc.pauses_wrong += 1;
                        sc.wrong_words.push(gap);
                    }
                    (false, false) => {}
                }
            }
        }
    }
    sc
}

/// "2026-11-30T1405" in UTC, for the results file name.
fn stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
    let (days, rest) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}{:02}", rest / 3600, rest % 3600 / 60)
}

/// One case's live result.
#[derive(Serialize, Debug)]
struct Outcome {
    case: String,
    run: usize,
    error: Option<String>,
    accuracy: f64,
    score: Score,
    tokens: u64,
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
    cost_usd: f64,
    seconds: f64,
    cuts: Vec<Cut>,
}

/// One full pass over every case.
#[derive(Serialize, Debug)]
struct Pass {
    run: usize,
    accuracy: f64,
    score: Score,
    errors: usize,
    tokens: u64,
    output: u64,
    cost_usd: f64,
    seconds: f64,
}

#[test]
#[ignore = "asks the real Claude: run it with npm run eval"]
fn eval_live() {
    let bin = crate::claude::locate().expect("Claude Code is installed (run the app's setup first)");
    let runs: usize = std::env::var("EVAL_RUNS").ok().and_then(|n| n.parse().ok()).unwrap_or(1);
    let cases = load();
    let jobs: Vec<(usize, &Case)> = (1..=runs).flat_map(|r| cases.iter().map(move |c| (r, c))).collect();
    let outcomes: Vec<Outcome> = std::thread::scope(|s| {
        let handles: Vec<_> = jobs
            .iter()
            .map(|&(run, case)| {
                let bin = bin.clone();
                s.spawn(move || {
                    let t0 = std::time::Instant::now();
                    let got = super::run(&bin, &[case.part()], &[], Default::default(), "eval");
                    let seconds = (t0.elapsed().as_secs_f64() * 10.0).round() / 10.0;
                    match got {
                        Ok(p) => {
                            let score = score(case, &p.cuts);
                            let u = p.usage;
                            Outcome { case: case.name.clone(), run, error: None, accuracy: score.accuracy(), score, tokens: u.tokens(), input: u.input, output: u.output, cache_read: u.cache_read, cache_write: u.cache_write, cost_usd: u.cost_usd, seconds, cuts: p.cuts }
                        }
                        Err(e) => {
                            // A failed run is a broken edit of every word: nothing usable came back.
                            let score = Score { broken: case.units.iter().filter(|u| u.word.is_some()).count(), ..score(case, &[]) };
                            Outcome { case: case.name.clone(), run, error: Some(format!("{e:?}")), accuracy: 0.0, score, tokens: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, cost_usd: 0.0, seconds, cuts: vec![] }
                        }
                    }
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });

    println!("\n{:<16} {:>3} {:>5} {:>5} {:>6} {:>6} {:>6} {:>8} {:>7} {:>6} {:>5}", "case", "run", "acc", "right", "wrong", "missed", "broken", "pauses", "tokens", "$", "s");
    for o in &outcomes {
        let s = &o.score;
        let pauses = format!("{}/{}{}", s.pauses_right, s.pauses_right + s.pauses_missed, if s.pauses_wrong > 0 { format!("+{}", s.pauses_wrong) } else { String::new() });
        println!(
            "{:<16} {:>3} {:>5.2} {:>2}/{:<2} {:>6} {:>6} {:>6} {:>8} {:>7} {:>6.3} {:>5.0}",
            o.case, o.run, o.accuracy, s.right, s.to_cut, s.wrong, s.missed, s.broken, pauses, o.tokens, o.cost_usd, o.seconds
        );
        if let Some(e) = &o.error {
            println!("    error: {e}");
        }
        for (what, words) in [("wrong", &s.wrong_words), ("missed", &s.missed_words), ("broken", &s.broken_words)] {
            if !words.is_empty() {
                println!("    {what}: {}", words.join(" "));
            }
        }
    }
    let passes: Vec<Pass> = (1..=runs)
        .map(|run| {
            let of_run: Vec<&Outcome> = outcomes.iter().filter(|o| o.run == run).collect();
            let mut score = Score::default();
            of_run.iter().for_each(|o| score.add(&o.score));
            Pass {
                run,
                accuracy: (score.accuracy() * 1000.0).round() / 1000.0,
                errors: of_run.iter().filter(|o| o.error.is_some()).count(),
                tokens: of_run.iter().map(|o| o.tokens).sum(),
                output: of_run.iter().map(|o| o.output).sum(),
                cost_usd: (of_run.iter().map(|o| o.cost_usd).sum::<f64>() * 10_000.0).round() / 10_000.0,
                seconds: of_run.iter().map(|o| o.seconds).fold(0.0, f64::max),
                score,
            }
        })
        .collect();
    println!();
    for p in &passes {
        let s = &p.score;
        println!(
            "TOTAL run {}: accuracy {:.3} · right {}/{} · wrong {} · missed {} · broken {} · pauses {}/{} (+{} wrong) · errors {} · tokens {} (output {}) · ${:.4} · {:.0} s",
            p.run, p.accuracy, s.right, s.to_cut, s.wrong, s.missed, s.broken, s.pauses_right, s.pauses_right + s.pauses_missed, s.pauses_wrong, p.errors, p.tokens, p.output, p.cost_usd, p.seconds
        );
    }

    let dir = cases_dir();
    let report = serde_json::json!({ "when": stamp(), "runs": runs, "cases": cases.len(), "passes": passes, "outcomes": outcomes });
    let text = serde_json::to_string_pretty(&report).unwrap() + "\n";
    std::fs::create_dir_all(dir.join("results")).unwrap();
    let file = dir.join("results").join(format!("{}.json", stamp()));
    std::fs::write(&file, &text).unwrap();
    println!("# saved {}", file.display());
    if std::env::var("EVAL_SAVE_BASELINE").is_ok_and(|v| v == "1") {
        std::fs::write(dir.join("baseline.json"), &text).unwrap();
        println!("# saved as the baseline: eval/baseline.json");
    } else if let Ok(base) = std::fs::read_to_string(dir.join("baseline.json")) {
        let base: serde_json::Value = serde_json::from_str(&base).unwrap();
        let mean = |key: &str, ps: &[serde_json::Value]| ps.iter().filter_map(|p| p[key].as_f64()).sum::<f64>() / ps.len().max(1) as f64;
        let bp = base["passes"].as_array().cloned().unwrap_or_default();
        let now: Vec<serde_json::Value> = passes.iter().map(|p| serde_json::to_value(p).unwrap()).collect();
        println!(
            "# baseline {}: accuracy {:.3} → {:.3} · tokens {:.0} → {:.0} · ${:.4} → ${:.4}",
            base["when"].as_str().unwrap_or("?"),
            mean("accuracy", &bp),
            mean("accuracy", &now),
            mean("tokens", &bp),
            mean("tokens", &now),
            mean("cost_usd", &bp),
            mean("cost_usd", &now)
        );
    }
}

#[cfg(test)]
mod tests {
    use super::super::decide::{Op, Source};
    use super::*;
    use crate::claude::picks::Kind;

    fn cut(s: f64, e: f64) -> Cut {
        Cut { line: 1, part: 1, from: 0, to: 0, s, e, reason: "x".into(), kind: Kind::Other, source: Source::Claude, op: Op::Line, instead: None }
    }

    #[test]
    fn a_case_gives_words_times_pauses_and_the_editors_cuts() {
        let c = parse("t", "# What it tests.\n# more\nHi {um} there. {[2.0]}\nBye.");
        assert_eq!(c.about, "What it tests.");
        let got: Vec<_> = c.units.iter().map(|u| (u.word.clone().unwrap_or("·".into()), (u.s * 10.0).round() / 10.0, u.cut)).collect();
        let want = [("Hi", 0.0, false), ("um", 0.4, true), ("there.", 0.8, false), ("·", 1.1, true), ("Bye.", 3.1, false)];
        assert_eq!(got, want.map(|(w, s, c)| (w.to_owned(), s, c)));
        let p = c.part();
        assert_eq!(p.words.len(), 4);
        assert_eq!(p.speech.iter().map(|r| ((r.s * 10.0).round() / 10.0, (r.e * 10.0).round() / 10.0)).collect::<Vec<_>>(), [(0.0, 1.1), (3.1, 3.4)], "a 2 s silence splits the speech runs");
    }

    #[test]
    fn braces_can_span_words_and_lines() {
        let c = parse("t", "{One two\nthree.} Four.");
        assert_eq!(c.units.iter().map(|u| u.cut).collect::<Vec<_>>(), [true, true, true, false]);
    }

    #[test]
    fn the_cases_in_the_repo_parse_and_each_says_what_it_tests() {
        let cases = load();
        assert!(cases.len() >= 6, "{} cases", cases.len());
        for c in &cases {
            assert!(!c.about.is_empty() && c.units.iter().any(|u| u.word.is_some()), "{}", c.name);
        }
        assert!(cases.iter().any(|c| c.units.iter().all(|u| !u.cut)), "a clean control where nothing is cut");
    }

    #[test]
    fn a_perfect_edit_scores_one() {
        let c = parse("t", "Hi {um} there. {[2.0]}\nBye.");
        let cuts = [cut(0.4, 0.7), cut(1.1, 2.9)];
        let s = score(&c, &cuts);
        assert_eq!((s.right, s.wrong, s.missed, s.broken, s.pauses_right, s.pauses_missed), (1, 0, 0, 0, 1, 0));
        assert_eq!(s.accuracy(), 1.0);
    }

    #[test]
    fn wrong_missed_and_broken_are_told_apart() {
        let c = parse("t", "Hi {um} there. {[2.0]} Bye.");
        // "Hi" cut (wrong), "um" kept (missed), "there." half cut (broken), the pause kept (missed).
        let s = score(&c, &[cut(0.0, 0.3), cut(0.8, 0.95)]);
        assert_eq!((s.right, s.wrong, s.missed, s.broken, s.pauses_missed), (0, 1, 1, 1, 1));
        assert_eq!(s.wrong_words, ["Hi"]);
        assert_eq!(s.missed_words, ["um", "[2.0]"]);
        assert_eq!(s.broken_words, ["there."]);
        assert_eq!(s.accuracy(), 1.0 - 4.0 / 5.0);
    }

    #[test]
    fn a_kept_pause_next_to_a_cut_word_is_not_scored() {
        let c = parse("t", "{Take one.} [1.2] Take two. [1.2] End.");
        let s = score(&c, &[cut(0.0, 0.7), cut(2.6, 3.6)]);
        assert_eq!((s.pauses, s.pauses_wrong), (1, 1), "only the pause between kept words counts, and it went");
        assert_eq!(s.right, 2);
    }

    #[test]
    fn a_pause_shortened_by_half_or_more_counts_as_cut() {
        let c = parse("t", "One. {[2.0]} Two.");
        assert_eq!(score(&c, &[cut(0.5, 1.6)]).pauses_right, 1);
        assert_eq!(score(&c, &[cut(0.5, 1.0)]).pauses_missed, 1);
    }

    #[test]
    fn either_copy_of_a_doubled_word_may_go() {
        let c = parse("t", "is the {the} editor.");
        let s = score(&c, &[cut(0.4, 0.7)]);
        assert_eq!((s.right, s.wrong, s.missed), (1, 0, 0), "cutting the first 'the' gives the same video");
        let s = score(&c, &[cut(0.4, 1.1)]);
        assert_eq!((s.right, s.wrong), (1, 1), "cutting both is still one too many");
        let s = score(&parse("t", "really really like"), &[cut(0.0, 0.3)]);
        assert_eq!(s.wrong, 1, "a repeat the editor keeps must stay");
    }

    #[test]
    fn overlapping_cuts_are_counted_once() {
        assert!((covered(0.0, 1.0, &[cut(0.0, 0.6), cut(0.4, 0.8)]) - 0.8).abs() < 1e-9);
    }

    #[test]
    fn the_stamp_is_a_date_and_time() {
        let s = stamp();
        assert_eq!((s.len(), &s[4..5], &s[10..11]), (15, "-", "T"), "{s}");
    }
}
