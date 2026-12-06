//! The export's speed benchmark (`npm run bench:export`): the real engine (`Exports::run`) on a fake recording cut
//! like a real Magic Cut edit, timed run by run for each format.
//!
//! Env (all optional):
//! - `BENCH_MINUTES` — minutes of video the edit keeps (default 10; 60 for the full hour).
//! - `BENCH_RUNS` — exports per format (default 3).
//! - `BENCH_FORMATS` — `mp4,prores` (default both).
//! - `BENCH_SOURCE` — a real recording to cut instead of the fake one (read only; must be long enough).
//!
//! The fake source: 1708×1106 at 30 fps like the user's OBS call recordings — a still screen (colour bars) with one
//! moving, grainy 800×450 "face cam" tile — H.264 with a keyframe every 2 s (as OBS writes), AAC stereo. Calibrated
//! so the export runs as fast as on a real recording (93 fps, ~19.5 min per hour on an M3, 2026-12-06). A 2-minute block is rendered once and looped (stream copy) to the length needed.
//! Everything lands in `<repo>/.bench/` (git-ignored): the source, `spans.json` (the edit, for spikes to reuse) and
//! `results.jsonl` (one line per run).

use super::*;
use std::io::Write;
use std::time::Instant;

const BLOCK_SECONDS: u32 = 120;

fn env_or<T: std::str::FromStr>(name: &str, default: T) -> T {
    std::env::var(name).ok().and_then(|x| x.parse().ok()).unwrap_or(default)
}

fn ff_ok(ff: &Path, args: &[&str]) {
    let out = Command::new(ff).args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y"]).args(args).output().unwrap();
    assert!(out.status.success(), "ffmpeg {args:?}: {}", String::from_utf8_lossy(&out.stderr));
}

/// The fake recording, at least `seconds` long, made once and kept.
fn fake_source(ff: &Path, dir: &Path, seconds: f64) -> PathBuf {
    let loops = (seconds / BLOCK_SECONDS as f64).ceil() as u32;
    let file = dir.join(format!("source-{}m.mp4", loops * BLOCK_SECONDS / 60));
    if file.exists() {
        return file;
    }
    let block = dir.join("block.mp4");
    if !block.exists() {
        let t = BLOCK_SECONDS.to_string();
        // A call recording: a mostly still screen (bars) with one moving, detailed tile (a face cam) on it.
        let video = format!(
            "smptehdbars=s=1708x1106:r=30:d={t}[bg];testsrc2=s=800x450:r=30:d={t},noise=alls=4:allf=t[cam];\
             [bg][cam]overlay=x=880:y=620"
        );
        let sound = format!("sine=frequency=220:duration={t}:sample_rate=48000,aformat=channel_layouts=stereo");
        ff_ok(ff, &[
            "-f", "lavfi", "-i", &video, "-f", "lavfi", "-i", &sound,
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-g", "60", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-shortest", block.to_str().unwrap(),
        ]);
    }
    let list = dir.join("loop.txt");
    let line = format!("file '{}'\n", block.display());
    std::fs::write(&list, line.repeat(loops as usize)).unwrap();
    ff_ok(ff, &["-f", "concat", "-safe", "0", "-i", list.to_str().unwrap(), "-c", "copy", file.to_str().unwrap()]);
    file
}

/// A small fixed-seed generator: the same edit every run.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }
}

/// A Magic Cut-like edit keeping `keep` seconds: takes of 1.5–15 s (most short), with 0.2–3 s cut between them
/// (pauses, fillers, retakes). About 9 spans a minute, so an hour is ~550 cuts. Returns (spans, source seconds used).
fn edit(path: &Path, keep: f64) -> (Vec<Span>, f64) {
    let mut rng = Rng(0x5eed_cafe);
    let (mut at, mut kept, mut spans) = (0.5, 0.0, Vec::new());
    while kept < keep {
        let take = (1.5 + 13.5 * rng.next().powi(2)).min(keep - kept).max(0.5);
        spans.push(Span { part: 1, path: path.to_path_buf(), s: at, e: at + take });
        kept += take;
        at += take + 0.2 + 2.8 * rng.next().powi(2);
    }
    (spans, at)
}

#[test]
#[ignore = "benchmark: npm run bench:export"]
fn export_bench_live() {
    let ff = crate::testkit::ffmpeg().expect("npm ci puts ffmpeg in node_modules");
    let minutes: f64 = env_or("BENCH_MINUTES", 10.0);
    let runs: usize = env_or("BENCH_RUNS", 3);
    let formats: String = env_or("BENCH_FORMATS", "mp4,prores".to_string());
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../.bench");
    std::fs::create_dir_all(&dir).unwrap();

    let (_, needed) = edit(Path::new(""), minutes * 60.0);
    let source = match std::env::var("BENCH_SOURCE") {
        Ok(x) => PathBuf::from(x),
        Err(_) => fake_source(&ff, &dir, needed + 1.0),
    };
    let (spans, _) = edit(&source, minutes * 60.0);
    let json: Vec<_> = spans.iter().map(|x| serde_json::json!({ "path": x.path, "s": x.s, "e": x.e })).collect();
    std::fs::write(dir.join("spans.json"), serde_json::to_string_pretty(&json).unwrap()).unwrap();
    let shape = probe(&ff, &source).unwrap();
    let cpus = std::thread::available_parallelism().map_or(0, |n| n.get());
    println!("\nexport bench: {} spans, {minutes} min kept of {needed:.0} s, {}x{} @ {} fps, {cpus} cores, source {}", spans.len(), shape.width, shape.height, shape.rate.arg(), source.display());

    let mut log = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("results.jsonl")).unwrap();
    for name in formats.split(',').map(str::trim).filter(|x| !x.is_empty()) {
        let format: Format = serde_json::from_value(serde_json::json!(name)).expect("BENCH_FORMATS: mp4 or prores");
        let mut times = Vec::new();
        for run in 1..=runs {
            let out = dir.join(format!("out.{}", format.ext()));
            let _ = std::fs::remove_file(&out);
            let begun = Instant::now();
            let x = Exports::default().run(&Job { ffmpeg: &ff, spans: &spans, out: &out, format }, &dir.join("work"), &|_, _| {}, "bench").unwrap();
            let secs = begun.elapsed().as_secs_f64();
            let mb = std::fs::metadata(&out).map_or(0.0, |m| m.len() as f64 / 1e6);
            let speed = x.seconds / secs;
            println!("  {name} run {run}: {secs:.1} s for {:.0} s of video ({speed:.2}x real time, {:.0} fps, {mb:.0} MB) -> 1 h in {:.1} min", x.seconds, x.frames as f64 / secs, 60.0 / speed);
            let line = serde_json::json!({
                "at": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs(),
                "format": name, "run": run, "seconds": secs, "video_seconds": x.seconds, "frames": x.frames,
                "spans": spans.len(), "mb": mb, "cores": cpus, "source": source.display().to_string(),
            });
            writeln!(log, "{line}").unwrap();
            times.push(secs);
        }
        let mean = times.iter().sum::<f64>() / times.len() as f64;
        let (lo, hi) = times.iter().fold((f64::MAX, 0.0f64), |(a, b), &t| (a.min(t), b.max(t)));
        println!("  {name}: mean {mean:.1} s (min {lo:.1}, max {hi:.1}) -> 1 h of kept video in {:.1} min", mean * 60.0 / minutes / 60.0);
    }
}
