//! Sync, end to end (updates/2026-12-01 SYNC DRIFT): from a source that flashes and beeps at the same moments,
//! every file the app makes (proxy, preview with cuts, export, swapped sound) must still flash and beep together
//! within one frame, and the preview's map must put each flash back on its source moment (what the playhead and
//! the words go by). Sources: steady, sound starting late, variable frame rate, and a long one.

mod meter;

use crate::preview::{self, Encoder, Span};
use crate::{export, proxy, swap, testkit};
use meter::{assert_in_step, Source, FRAME};
use std::path::{Path, PathBuf};

const STEADY: Source = Source { name: "steady", seconds: 12.0, late: 0.0, variable: false };
const LATE: Source = Source { name: "late", seconds: 12.0, late: 0.35, variable: false };
const VARIABLE: Source = Source { name: "variable", seconds: 12.0, late: 0.0, variable: true };

/// Two kept spans with a cut between; the first starts before a late sound track does.
fn cut(path: &Path) -> Vec<Span> {
    [(0.3, 3.1), (4.0, 9.6)].map(|(s, e)| Span { part: 1, path: path.to_path_buf(), s, e }).to_vec()
}

/// The proxy of `src`, as the app plays and previews from it.
fn proxy_of(ff: &Path, dir: &Path, src: &Path) -> PathBuf {
    proxy::make(ff, &dir.join("proxy"), src, Encoder::Software, "test").unwrap()
}

/// The preview of `spans` checked in step, and its map putting every flash back on a source mark.
fn check_preview(ff: &Path, dir: &Path, spans: &[Span], seconds: f64, what: &str) {
    let want = preview::Want { spans, size: (160, 120), enc: Encoder::Software, around: None };
    let p = preview::render(ff, &dir.join("preview"), &want, &|| true, "test").unwrap();
    assert_in_step(ff, &p.file, what);
    // The picture shows a mark on the first frame at or after it; the sound is cut to the sample.
    on_marks(&p.map, &meter::flashes(ff, &p.file), seconds, FRAME + 0.001, &format!("{what} flash"));
    on_marks(&p.map, &meter::beeps(ff, &p.file), seconds, 0.005, &format!("{what} beep"));
}

/// The map puts every preview time in `times` back within `within` s of a source mark.
fn on_marks(map: &[preview::Placed], times: &[f64], seconds: f64, within: f64, what: &str) {
    let marks = meter::marks(seconds);
    for &t in times {
        let x = map.iter().find(|x| t >= x.at - 1e-6 && t < x.at + (x.e - x.s)).unwrap_or_else(|| panic!("{what}: {t} s is off the map"));
        let source = x.s + (t - x.at);
        let gap = marks.iter().map(|m| (m - source).abs()).fold(f64::MAX, f64::min);
        assert!(gap <= within, "{what}: the map puts {t} s on source {source} s, {:.1} ms off its mark", gap * 1000.0);
    }
}

fn check_export(ff: &Path, dir: &Path, spans: &[Span], what: &str) {
    let out = dir.join(format!("{what}.mp4"));
    let job = export::Job { ffmpeg: ff, spans, out: &out, format: export::plan::Format::Mp4 };
    export::Exports::default().run(&job, &dir.join("work"), &|_, _| {}, "test").unwrap();
    assert_in_step(ff, &out, what);
}

/// The whole chain for one source: itself, its proxy, the preview of a cut from the proxy, the export of the cut.
fn check_chain(src: &Source) {
    let Some(ff) = testkit::ffmpeg() else { return };
    let dir = testkit::temp_dir(&format!("sync-{}", src.name));
    let file = meter::make(&ff, &dir, src);
    assert_in_step(&ff, &file, "source");
    let proxy = proxy_of(&ff, &dir, &file);
    assert_in_step(&ff, &proxy, "proxy");
    check_preview(&ff, &dir, &cut(&proxy), src.seconds, "preview");
    check_export(&ff, &dir, &cut(&file), "export");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_steady_source_stays_in_step_through_proxy_preview_and_export() {
    check_chain(&STEADY);
}

#[test]
fn a_late_sound_track_stays_in_step_through_proxy_preview_and_export() {
    check_chain(&LATE);
}

#[test]
fn a_variable_frame_rate_source_stays_in_step_through_proxy_preview_and_export() {
    check_chain(&VARIABLE);
}

/// A recording whose sound starts late, swapped under a video at 0 (by hand: a beep every 2.5 s has no one best
/// match; the matcher reads sound through audio::decode, tested on a late track there).
#[test]
fn swapped_sound_from_a_late_track_lands_on_the_picture() {
    let Some(ff) = testkit::ffmpeg() else { return };
    let dir = testkit::temp_dir("sync-swap");
    let video = meter::make(&ff, &dir, &STEADY);
    let recording = meter::make(&ff, &dir, &LATE);
    let s = swap::make(&ff, &dir.join("swap"), &video, &recording, Some(0.0), "test").unwrap();
    assert_in_step(&ff, &s.media, "swap");
    check_preview(&ff, &dir, &cut(&s.media), STEADY.seconds, "swap preview");
    let _ = std::fs::remove_dir_all(&dir);
}

/// 20 minutes: any drift (a rate a hair off, sound lost at every piece) has grown past a frame by the end.
#[test]
fn a_long_source_has_no_drift_through_proxy_preview_and_export() {
    let Some(ff) = testkit::ffmpeg() else { return };
    let src = Source { name: "long", seconds: 1200.0, late: 0.35, variable: true };
    let dir = testkit::temp_dir("sync-long");
    let file = meter::make(&ff, &dir, &src);
    let proxy = proxy_of(&ff, &dir, &file);
    assert_in_step(&ff, &proxy, "long proxy");
    // Kept spans from start to end of the call, each a few marks long, cut off the 4 s grid.
    let spans = |path: &Path| -> Vec<Span> {
        (0..12).map(|k| Span { part: 1, path: path.to_path_buf(), s: 0.3 + k as f64 * 100.0, e: 7.6 + k as f64 * 100.0 }).collect()
    };
    check_preview(&ff, &dir, &spans(&proxy), src.seconds, "long preview");
    check_export(&ff, &dir, &spans(&file), "long export");
    let _ = std::fs::remove_dir_all(&dir);
}
