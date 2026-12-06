//! Magic on the user's real recordings (`npm run real-videos`): clips of real meetings, real Parakeet and this
//! Mac's Claude. Reads the recordings only; the clip audio, transcripts and what Magic cut go next to the list.
//!
//! `REAL_CLIPS` = a file with one `name|file|start s|seconds` per line. `REAL_RUNS` = Magic runs per clip (default 1).
//! Each run writes `<name>.run<n>.md`: doubled words, fillers and every cut with the words around it.
//! Skipped when the model or Claude Code is missing.

use super::lines::PartWords;
use crate::claude::locate;
use crate::speech::Span;
use crate::transcribe::{fake::ffmpeg, transcribe_file};
use crate::{parakeet, words::Word};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;

#[derive(Serialize, Deserialize)]
struct Heard {
    words: Vec<Word>,
    speech: Vec<Span>,
}

fn norm(w: &str) -> String {
    w.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase()
}

/// Um, uh and the Czech ones too: the report shows what Magic did with each.
fn fillerish(w: &str) -> bool {
    ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "hmm", "mm", "äh", "ähm", "eh", "ehm", "em", "hm", "mhm", "ee", "eee"].contains(&norm(w).as_str())
}

/// The clip's words, transcribed once and kept in `out`.
fn heard(out: &Path, name: &str, file: &str, start: &str, seconds: &str) -> Heard {
    let cache = out.join(format!("{name}.words.json"));
    if let Ok(text) = std::fs::read_to_string(&cache) {
        return serde_json::from_str(&text).unwrap();
    }
    let wav = out.join(format!("{name}.wav"));
    let args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss", start, "-t", seconds, "-i", file, "-vn", "-ac", "1", "-ar", "16000"];
    let done = Command::new(ffmpeg()).args(args).arg(&wav).output().unwrap();
    assert!(done.status.success(), "ffmpeg {file}: {}", String::from_utf8_lossy(&done.stderr));
    let t = transcribe_file(&parakeet::model_dir(), &ffmpeg(), &wav, "real-videos", |_, _| {}).unwrap();
    let h = Heard { words: t.words, speech: t.speech };
    std::fs::write(&cache, serde_json::to_string(&h).unwrap()).unwrap();
    h
}

/// Word i is cut when at least half of it is inside a cut.
fn cut_words(words: &[Word], cuts: &[super::decide::Cut]) -> Vec<bool> {
    words
        .iter()
        .map(|w| {
            let inside: f64 = cuts.iter().map(|c| (w.e.min(c.e) - w.s.max(c.s)).max(0.0)).sum();
            inside >= 0.5 * (w.e - w.s).max(0.001)
        })
        .collect()
}

/// Words `a..b` with the cut ones in ⟦…⟧, `ctx` words either side.
fn around(words: &[Word], cut: &[bool], a: usize, b: usize, ctx: usize) -> String {
    let (from, to) = (a.saturating_sub(ctx), (b + ctx).min(words.len()));
    let mut s = String::new();
    for i in from..to {
        let open = cut[i] && (i == from || !cut[i - 1]);
        let close = cut[i] && (i + 1 == to || !cut[i + 1]);
        s += &format!("{}{}{} ", if open { "⟦" } else { "" }, words[i].w, if close { "⟧" } else { "" });
    }
    s.trim_end().to_string()
}

fn report(name: &str, run: usize, h: &Heard, p: &super::Proposal, secs: f64) -> String {
    let w = &h.words;
    let cut = cut_words(w, &p.cuts);
    let mut r = format!("# {name}, run {run}\n\n{} words, {} cuts, {} words cut, Claude took {secs:.0} s, ${:.3}\n\n", w.len(), p.cuts.len(), cut.iter().filter(|&&c| c).count(), p.usage.cost_usd);
    r += "## Doubled words (same word twice in a row)\n\n";
    for i in 1..w.len() {
        if norm(&w[i].w) == norm(&w[i - 1].w) && !norm(&w[i].w).is_empty() {
            let verdict = match (cut[i - 1], cut[i]) {
                (false, false) => "both kept",
                (true, true) => "BOTH CUT",
                _ => "one cut",
            };
            r += &format!("- {verdict}: {}\n", around(w, &cut, i - 1, i + 1, 5));
        }
    }
    r += "\n## Fillers\n\n";
    for i in 0..w.len() {
        if fillerish(&w[i].w) {
            let n = |j: Option<usize>| j.filter(|&j| j < w.len()).map(|j| cut[j]).unwrap_or(false);
            let side = if n(i.checked_sub(1)) || n(Some(i + 1)) { " (a neighbour cut too)" } else { "" };
            r += &format!("- {}{side}: {}\n", if cut[i] { "cut" } else { "kept" }, around(w, &cut, i, i + 1, 5));
        }
    }
    r += "\n## Cuts\n\n";
    for c in &p.cuts {
        let a = w.iter().position(|x| x.e > c.s).unwrap_or(w.len());
        let b = w.iter().rposition(|x| x.s < c.e).map(|b| b + 1).unwrap_or(a).max(a);
        let tag = serde_json::to_string(&(c.kind, c.op, c.source)).unwrap();
        r += &format!("- {:.1}–{:.1} {tag} {}: {}\n", c.s, c.e, c.reason, around(w, &cut, a, b, 6));
    }
    r += "\n## Notes\n\n";
    for n in &p.notes {
        r += &format!("- {}\n", serde_json::to_string(n).unwrap());
    }
    r += "\n## Whole transcript (cut words in ⟦…⟧)\n\n";
    r += &around(w, &cut, 0, w.len(), 0);
    r + "\n"
}

#[test]
#[ignore]
fn real_videos_live() {
    let Ok(list) = std::env::var("REAL_CLIPS") else { return println!("# skipped: set REAL_CLIPS") };
    let clips = std::fs::read_to_string(&list).unwrap().lines().filter(|l| !l.trim().is_empty() && !l.starts_with('#')).collect::<Vec<_>>().join(";");
    let out = Path::new(&list).parent().unwrap().to_path_buf();
    if !parakeet::model_ready(&parakeet::model_dir()) {
        return println!("# skipped: no speech model");
    }
    let Ok(bin) = locate() else { return println!("# skipped: Claude Code not installed") };
    let runs: usize = std::env::var("REAL_RUNS").ok().and_then(|r| r.parse().ok()).unwrap_or(1);
    let clips: Vec<Vec<String>> = clips.split(';').filter(|c| !c.trim().is_empty()).map(|c| c.split('|').map(|x| x.trim().to_string()).collect()).collect();
    // Transcribe one by one (one model), then ask Claude for every clip and run at once.
    let heard: Vec<(String, Heard)> = clips.iter().map(|c| (c[0].clone(), heard(&out, &c[0], &c[1], &c[2], &c[3]))).collect();
    std::thread::scope(|s| {
        for (name, h) in &heard {
            for run in 1..=runs {
                let (bin, out) = (&bin, &out);
                s.spawn(move || {
                    let parts = [PartWords { id: 1, words: h.words.clone(), speech: h.speech.clone(), heard: vec![] }];
                    let t0 = std::time::Instant::now();
                    match super::run(bin, &parts, &[], Default::default(), "real-videos") {
                        Ok(p) => {
                            let md = report(name, run, h, &p, t0.elapsed().as_secs_f64());
                            std::fs::write(out.join(format!("{name}.run{run}.md")), md).unwrap();
                            std::fs::write(out.join(format!("{name}.run{run}.json")), serde_json::to_string_pretty(&p).unwrap()).unwrap();
                            println!("# {name} run {run}: {} cuts", p.cuts.len());
                        }
                        Err(e) => println!("# {name} run {run}: FAILED {e:?}"),
                    }
                });
            }
        }
    });
}
