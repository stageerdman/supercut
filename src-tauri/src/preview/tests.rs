use super::*;
use crate::testkit::ffmpeg;

const SW: Encoder = Encoder::Software;

fn temp_dir(name: &str) -> PathBuf {
    crate::testkit::temp_dir(&format!("preview-{name}"))
}

/// A test recording of `seconds` at 25 fps with 44.1 kHz sound (neither the preview's rate nor its sound's).
fn source(ffmpeg: &Path, dir: &Path, seconds: u32) -> PathBuf {
    std::fs::create_dir_all(dir).unwrap();
    let file = dir.join("a.mp4");
    let st = Command::new(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", &format!("testsrc=duration={seconds}:size=640x360:rate=25")])
        .args(["-f", "lavfi", "-i", &format!("sine=frequency=440:duration={seconds}:sample_rate=44100"), "-shortest"])
        .args(["-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac"])
        .arg(&file)
        .status()
        .unwrap();
    assert!(st.success());
    file
}

/// (picture frames, sound samples at 48 kHz) in `file`, counted by decoding.
fn frames_and_samples(ff: &Path, file: &Path) -> (u64, u64) {
    let v = Command::new(ff).args(["-hide_banner", "-i"]).arg(file).args(["-map", "0:v", "-fps_mode", "passthrough", "-f", "null", "-"]).output().unwrap();
    let text = String::from_utf8_lossy(&v.stderr).into_owned();
    let at = text.rfind("frame=").expect("ffmpeg reports frames") + 6;
    let frames = text[at..].split_whitespace().next().unwrap().parse().unwrap();
    let a = Command::new(ff).args(["-hide_banner", "-loglevel", "error", "-i"]).arg(file).args(["-map", "0:a", "-ac", "2", "-ar", "48000", "-f", "s16le", "-"]).output().unwrap();
    (frames, a.stdout.len() as u64 / 4)
}

fn want(spans: &[Span], enc: Encoder, around: Option<f64>) -> Want<'_> {
    Want { spans, size: (640, 360), enc, around }
}

fn piece_files(dir: &Path) -> HashSet<String> {
    std::fs::read_dir(dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.starts_with("piece-")).collect()
}

#[test]
fn nothing_kept_or_an_empty_span_is_refused_before_ffmpeg_runs() {
    let d = temp_dir("bad");
    let nope = Path::new("/nope/ffmpeg");
    assert!(matches!(render(nope, &d, &want(&[], SW, None), &|| true, "test"), Err(AppError::Preview(_))));
    let bad = [Span { part: 1, path: "/a.mov".into(), s: 2.0, e: 2.0 }];
    assert!(matches!(render(nope, &d, &want(&bad, SW, None), &|| true, "test"), Err(AppError::Preview(_))));
    assert!(!d.exists(), "nothing written");
}

/// Removes `s..e` (source seconds) from the kept spans; returns where the cut lands in the preview (seconds).
fn cut(spans: &mut Vec<Span>, s: f64, e: f64) -> f64 {
    let k = spans.iter().position(|x| x.s < s && e < x.e).expect("a cut inside one span");
    let tail = Span { s: e, ..spans[k].clone() };
    spans[k].e = s;
    spans.insert(k + 1, tail);
    plan::placed(spans)[k + 1].at
}

/// Phase 2-3 of updates/2026-11-30 CUT SPEED: a 60 s recording cut 5 times. Each cut makes at most 4 new pieces
/// and its window preview is ready fast; every preview's picture and sound are exactly as long as its map says.
#[test]
fn five_cuts_each_render_few_pieces_and_every_preview_is_exact_to_the_frame_and_sample() {
    let Some(ff) = ffmpeg() else { return };
    let enc = pick_encoder(&ff);
    let d = temp_dir(&format!("cuts-{enc:?}"));
    let cache = d.join("cache");
    let a = source(&ff, &d.join("src"), 60);
    let mut spans = vec![Span { part: 1, path: a, s: 0.0, e: 60.0 }];
    let started = std::time::Instant::now();
    render(&ff, &cache, &want(&spans, enc, None), &|| true, "test").unwrap();
    let full = started.elapsed().as_secs_f64();
    let mut took = Vec::new();
    for (s, e) in [(7.3, 8.1), (15.0, 16.5), (22.2, 22.9), (40.05, 41.0), (51.5, 53.3)] {
        let before = piece_files(&cache);
        let at = cut(&mut spans, s, e);
        let started = std::time::Instant::now();
        let near = render(&ff, &cache, &want(&spans, enc, Some(at)), &|| true, "test").unwrap();
        took.push(started.elapsed().as_secs_f64());
        let new = piece_files(&cache).difference(&before).count();
        assert!(new <= 4, "cut {s}-{e}: {new} new pieces");
        let whole = render(&ff, &cache, &want(&spans, enc, None), &|| true, "test").unwrap();
        assert!(whole.whole && near.whole, "a 60 s edit fits in one window");
        assert_eq!(near.file, whole.file, "the window was everything: one file");
        assert_eq!(piece_files(&cache).len(), before.len() + new, "the whole preview needed nothing new");
        let wanted: u64 = spans.iter().map(|x| plan::frames(x) as u64).sum();
        assert_eq!(frames_and_samples(&ff, &whole.file), (wanted, wanted * 1600), "cut {s}-{e}");
        let last = whole.map.last().unwrap();
        assert!((last.at + last.e - last.s - plan::secs(wanted)).abs() < 1e-6, "the map ends where the file does");
    }
    eprintln!("{enc:?}: full render {full:.2} s, window preview per cut {took:.2?} s");
    // Wall-clock on a shared machine is noisy, so the guard is relative to the full render timed in the same run
    // (a cut that re-encoded everything would cost about as much), plus a loose absolute median.
    let mut sorted = took.clone();
    sorted.sort_by(f64::total_cmp);
    assert!(took.iter().all(|&t| t < 0.75 * full), "a cut took most of a full render ({full:.2} s): {took:?}");
    assert!(sorted[sorted.len() / 2] < 2.0, "median cut over 2 s: {took:?}");
}

/// Phase 5 of updates/2026-11-30 CUT SPEED: 22 cuts, one by one, in a 15-min recording, timed from the edit to its
/// window preview (what the player waits for). Slow (the first preview encodes 15 min), so run it by name:
/// cargo test --manifest-path src-tauri/Cargo.toml cut_speed_on_a_15_min_recording -- --ignored --nocapture
#[test]
#[ignore]
fn cut_speed_on_a_15_min_recording() {
    let ff = ffmpeg().expect("npm ci puts ffmpeg in node_modules");
    let enc = pick_encoder(&ff);
    let d = temp_dir("speed-15min");
    let cache = d.join("cache");
    let mut spans = vec![Span { part: 1, path: source(&ff, &d.join("src"), 900), s: 0.0, e: 900.0 }];
    render(&ff, &cache, &want(&spans, enc, None), &|| true, "test").unwrap();
    let mut took: Vec<f64> = (0..22)
        .map(|i| {
            let s = 20.0 + 39.7 * i as f64;
            let at = cut(&mut spans, s, s + 0.6 + 0.4 * (i % 4) as f64);
            let started = std::time::Instant::now();
            render(&ff, &cache, &want(&spans, enc, Some(at)), &|| true, "test").unwrap();
            let t = started.elapsed().as_secs_f64();
            render(&ff, &cache, &want(&spans, enc, None), &|| true, "test").unwrap();
            t
        })
        .collect();
    eprintln!("{enc:?}: window preview per cut {took:.2?} s");
    took.sort_by(f64::total_cmp);
    let (median, worst) = (took[took.len() / 2], took[took.len() - 1]);
    eprintln!("median {median:.2} s, worst {worst:.2} s");
    assert!(worst <= 0.8 && median <= 0.6, "median {median:.2} s, worst {worst:.2} s");
}

/// A stand-in ffmpeg: `body` runs, then the output (its last argument) is written. Marks overlap in `dir`.
fn fake_ffmpeg(dir: &Path, body: &str) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    std::fs::create_dir_all(dir).unwrap();
    let file = dir.join("ffmpeg");
    let d = dir.display();
    let script = format!("#!/bin/sh\nmkdir '{d}/busy' 2>/dev/null || echo x >> '{d}/overlaps'\n{body}\nrmdir '{d}/busy'\nfor a; do last=$a; done\n: > \"$last\"\n");
    std::fs::write(&file, script).unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
    file
}

#[test]
fn a_cut_in_a_long_edit_joins_only_the_window_near_it_then_the_whole() {
    let d = temp_dir("window");
    let ff = fake_ffmpeg(&d, "");
    let cache = d.join("cache");
    let a = |s, e| Span { part: 1, path: "/a.mov".into(), s, e };
    let spans = [a(0.0, 100.0), a(110.0, 300.0)];
    let near = render(&ff, &cache, &want(&spans, SW, Some(100.0)), &|| true, "test").unwrap();
    assert!(!near.whole);
    assert_eq!(near.map, [Placed { part: 1, s: 40.0, e: 100.0, at: 0.0 }, Placed { part: 1, s: 110.0, e: 172.0, at: 60.0 }]);
    assert_eq!(piece_files(&cache).len(), 31, "only the window's pieces: 15 + 16");
    let whole = render(&ff, &cache, &want(&spans, SW, None), &|| true, "test").unwrap();
    assert!(whole.whole && whole.file != near.file);
    assert_eq!(whole.map, plan::placed(&spans));
    let far = render(&ff, &cache, &want(&spans, SW, Some(999.0)), &|| true, "test").unwrap();
    assert_eq!(far.file, whole.file, "nothing near the time asked: the whole preview");
}

#[test]
fn this_mac_renders_on_videotoolbox_and_a_broken_ffmpeg_falls_back_to_software() {
    let Some(ff) = ffmpeg() else { return };
    assert_eq!(pick_encoder(&ff), Encoder::Hardware, "an Apple Silicon Mac with ffmpeg-static has VideoToolbox");
    assert_eq!(pick_encoder(Path::new("/nope/ffmpeg")), SW);
    let d = temp_dir("no-vt");
    assert_eq!(pick_encoder(&fake_ffmpeg(&d, "exit 1")), SW);
}

/// For the WebKit measure (updates/2026-11-24 SMOOTH PLAYBACK - OPEN/measure): renders MEASURE_SRC's spans
/// MEASURE_SPANS ("s-e,s-e") at MEASURE_SIZE ("1920x1080") into MEASURE_OUT and writes preview.json there.
#[test]
#[ignore]
fn render_for_measure() {
    let (ff, env) = (ffmpeg().expect("npm ci puts ffmpeg in node_modules"), |k: &str| std::env::var(k).expect(k));
    let (src, out) = (PathBuf::from(env("MEASURE_SRC")), PathBuf::from(env("MEASURE_OUT")));
    let num = |x: &str| x.parse::<f64>().expect("a number");
    let spans: Vec<Span> = env("MEASURE_SPANS").split(',').map(|x| x.split_once('-').expect("s-e")).map(|(s, e)| Span { part: 1, path: src.clone(), s: num(s), e: num(e) }).collect();
    let (w, h) = env("MEASURE_SIZE").split_once('x').map(|(w, h)| (w.parse().unwrap(), h.parse().unwrap())).expect("WxH");
    let p = render(&ff, &out, &Want { spans: &spans, size: (w, h), enc: pick_encoder(&ff), around: None }, &|| true, "measure").unwrap();
    std::fs::write(out.join("preview.json"), serde_json::to_string(&p).unwrap()).unwrap();
}

fn one_span() -> [Span; 1] {
    [Span { part: 1, path: "/a.mov".into(), s: 0.0, e: 1.0 }]
}

#[test]
fn a_stale_render_kills_its_running_ffmpeg_at_once() {
    let d = temp_dir("kill");
    let ff = fake_ffmpeg(&d, "sleep 30");
    let wanted = std::sync::atomic::AtomicBool::new(true);
    let started = std::time::Instant::now();
    let made = std::thread::scope(|s| {
        s.spawn(|| {
            std::thread::sleep(std::time::Duration::from_millis(300));
            wanted.store(false, Ordering::SeqCst);
        });
        render(&ff, &d.join("cache"), &want(&one_span(), SW, None), &|| wanted.load(Ordering::SeqCst), "test")
    });
    assert_eq!(made.unwrap_err(), AppError::PreviewStale);
    // The fake ffmpeg sleeps 30 s; well under that means it was killed, not waited out.
    // 10 s leaves room for a machine busy with the rest of the suite.
    assert!(started.elapsed() < std::time::Duration::from_secs(10), "killed, not waited out: {:?}", started.elapsed());
}

#[test]
fn two_renders_of_one_edit_never_run_two_ffmpegs_at_once() {
    let d = temp_dir("overlap");
    let ff = fake_ffmpeg(&d, "sleep 0.3");
    let spans = one_span();
    std::thread::scope(|s| {
        let a = s.spawn(|| render(&ff, &d.join("cache"), &want(&spans, SW, None), &|| true, "test"));
        let b = s.spawn(|| render(&ff, &d.join("cache"), &want(&spans, SW, None), &|| true, "test"));
        assert_eq!(a.join().unwrap().unwrap().file, b.join().unwrap().unwrap().file);
    });
    assert!(!d.join("overlaps").exists(), "two ffmpegs ran at once");
}

#[test]
fn a_span_kept_twice_is_one_set_of_pieces_to_make() {
    let d = temp_dir("dedup");
    let a = |s| Span { part: 1, path: "/a.mov".into(), s, e: s + 1.0 };
    let laid = plan::laid(&[a(0.0), a(5.0), a(0.0)]);
    let pieces: Vec<&Piece> = laid.iter().map(|(p, _)| p).collect();
    assert_eq!(pieces_to_make(&d, &pieces, ((640, 360), SW)).len(), 2);
}

#[test]
fn an_older_render_stops_once_a_newer_one_begins() {
    let Some(ff) = ffmpeg() else { return };
    let d = temp_dir("stale");
    let a = source(&ff, &d.join("src"), 2);
    let (old, new) = (ticket(), ticket());
    assert!(!latest(old) && new > old);
    let spans = [Span { part: 1, path: a, s: 0.0, e: 1.0 }];
    assert_eq!(render(&ff, &d.join("cache"), &want(&spans, SW, None), &|| false, "test").unwrap_err(), AppError::PreviewStale);
    let none = std::fs::read_dir(d.join("cache")).map_or(0, |r| r.count());
    assert_eq!(none, 0, "nothing written");
}
