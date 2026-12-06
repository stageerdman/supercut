//! The preview's plan, pure: which pieces make it, how long each is to the frame, where each kept span starts in
//! the preview, and the ffmpeg arguments for a piece and for the join. A kept span is cut on a fixed grid of the
//! source (every GRID frames), so a cut changes at most the two pieces it lands in and every other piece is reused.
//! Each piece holds a whole number of frames at `FPS` and exactly that much sound, so the join only copies, and
//! picture and sound stay in step to the sample however many cuts there are.
//! Why: updates/2026-11-30 CUT SPEED - OPEN/update v2.md.

use crate::audio::from_zero;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::ops::Range;
use std::path::{Path, PathBuf};

pub const FPS: u32 = 30;
/// The source grid pieces are cut on: 4 s. Longer pieces cost more encoding per cut, shorter ones a longer join.
pub const GRID: u64 = 4 * FPS as u64;
/// The sound's rate, and so its samples per frame.
const RATE: u64 = 48_000;
/// The short side of the preview's frame (never upscaled): sharp enough to judge a cut, quick to render.
const SHORT_SIDE: u32 = 720;
/// Bumped when the piece settings change, so an old cached piece is never reused.
const VERSION: u32 = 3;
/// The quick preview after a cut holds the pieces within this many seconds of it (its join takes ~0.1 s).
pub const WINDOW: f64 = 60.0;

/// One kept span of a part, in that part's own seconds.
#[derive(Debug, Clone, PartialEq)]
pub struct Span {
    pub part: u32,
    pub path: PathBuf,
    pub s: f64,
    pub e: f64,
}

/// What is wrong with an edit's span list, if anything: nothing kept, or a span that keeps no time.
pub fn fault(spans: &[Span]) -> Option<String> {
    if spans.is_empty() {
        return Some("nothing is kept".into());
    }
    let bad = spans.iter().find(|x| !(x.s >= 0.0 && x.e > x.s))?;
    Some(format!("empty span {:.3}‥{:.3}", bad.s, bad.e))
}

/// Where a kept span plays in the preview: from `at`, for `e - s` seconds (whole frames).
#[derive(serde::Serialize, Debug, Clone, PartialEq)]
pub struct Placed {
    pub part: u32,
    pub s: f64,
    pub e: f64,
    pub at: f64,
}

/// The preview's frame: the first part's shape, short side at most SHORT_SIDE, even sides (H.264 needs them).
pub fn frame(width: u32, height: u32) -> (u32, u32) {
    let short = width.min(height).max(2);
    let scale = (SHORT_SIDE as f64 / short as f64).min(1.0);
    let even = |x: u32| ((x as f64 * scale / 2.0).round() as u32 * 2).max(2);
    (even(width), even(height))
}

pub fn frames(span: &Span) -> u32 {
    (((span.e - span.s) * FPS as f64).round() as u32).max(1)
}

/// The source frame a span starts on.
fn first_frame(span: &Span) -> u64 {
    (span.s * FPS as f64).round() as u64
}

pub fn secs(frames: u64) -> f64 {
    frames as f64 / FPS as f64
}

/// The spans laid end to end, each the length its pieces really have.
pub fn placed(spans: &[Span]) -> Vec<Placed> {
    placed_in(spans, 0..u64::MAX)
}

/// The spans' parts that play within `window` (preview frames), placed from the window's start.
pub fn placed_in(spans: &[Span], window: Range<u64>) -> Vec<Placed> {
    let mut at = 0;
    let mut out = Vec::new();
    for x in spans {
        let end = at + frames(x) as u64;
        let (from, to) = (at.max(window.start), end.min(window.end));
        if from < to {
            // From the frame the pieces really start on (first_frame), not the cut's own second: up to half a
            // frame (16.7 ms) apart, which put the playhead and the words that far off the sound at every cut.
            let s = secs(first_frame(x) + (from - at));
            out.push(Placed { part: x.part, s, e: s + secs(to - from), at: secs(from - window.start) });
        }
        at = end;
    }
    out
}

/// A piece of a kept span: `frames` frames of `path` from source frame `start`, never across a GRID line.
#[derive(Debug, Clone, PartialEq)]
pub struct Piece {
    pub path: PathBuf,
    pub start: u64,
    pub frames: u32,
}

/// A span cut on the grid: a head up to the first grid line, whole grid pieces, a tail. They add up to `frames`.
pub fn pieces(span: &Span) -> Vec<Piece> {
    let (mut at, end) = (first_frame(span), first_frame(span) + frames(span) as u64);
    let mut out = Vec::new();
    while at < end {
        let next = ((at / GRID + 1) * GRID).min(end);
        out.push(Piece { path: span.path.clone(), start: at, frames: (next - at) as u32 });
        at = next;
    }
    out
}

/// Every span's pieces in play order, each with the preview frame it starts on.
pub fn laid(spans: &[Span]) -> Vec<(Piece, u64)> {
    let mut at = 0;
    spans
        .iter()
        .flat_map(pieces)
        .map(|p| {
            let start = at;
            at += p.frames as u64;
            (p, start)
        })
        .collect()
}

/// The pieces (indexes into `laid`) that play within WINDOW seconds of `around` (preview seconds).
pub fn window(laid: &[(Piece, u64)], around: f64) -> Range<usize> {
    let (lo, hi) = (((around - WINDOW) * FPS as f64).max(0.0), (around + WINDOW) * FPS as f64);
    let near = |(p, at): &(Piece, u64)| ((at + p.frames as u64) as f64) > lo && (*at as f64) < hi;
    let first = laid.iter().position(near).unwrap_or(0);
    let last = laid.iter().rposition(near).map_or(first, |k| k + 1);
    first..last
}

fn hex(h: impl Hash) -> String {
    let mut hasher = DefaultHasher::new();
    h.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// Who decodes and encodes a clip. Hardware (the Mac's media engine) costs about a quarter of Software's CPU
/// (updates/2026-11-29 ENERGY - OPEN/findings.md); Software is the fallback where VideoToolbox is missing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Encoder {
    Hardware,
    Software,
}

impl Encoder {
    /// Before `-i`: who decodes the source (VideoToolbox falls back to software by itself for a codec it lacks).
    pub(crate) fn decode(self) -> &'static [&'static str] {
        match self {
            Self::Hardware => &["-hwaccel", "videotoolbox"],
            Self::Software => &[],
        }
    }

    /// After the filters: who encodes the clip, with a keyframe every second either way.
    pub(crate) fn encode(self) -> &'static [&'static str] {
        match self {
            // A fixed rate: plenty for a review copy of at most 720p, never exported.
            Self::Hardware => &["-c:v", "h264_videotoolbox", "-b:v", "3M", "-g", "30"],
            Self::Software => &["-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-g", "30"],
        }
    }
}

/// A piece's cache name: the same piece at the same frame size by the same encoder is rendered once (the join
/// copies the pieces, so one preview must never mix two encoders' streams).
pub fn piece_name(piece: &Piece, size: (u32, u32), enc: Encoder) -> String {
    format!("piece-{}.mov", hex((VERSION, &piece.path, piece.start, piece.frames, size, enc)))
}

/// A preview's name: the same pieces in the same order are joined once.
pub fn preview_name<'a>(pieces: impl Iterator<Item = &'a Piece>, size: (u32, u32), enc: Encoder) -> String {
    let names: Vec<String> = pieces.map(|x| piece_name(x, size, enc)).collect();
    format!("preview-{}.mov", hex(names))
}

pub const QUIET: [&str; 5] = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"];

/// One piece, boxed into the preview's frame: exactly `frames` frames and exactly that much PCM sound (padded with
/// silence where the source ends early). The picture ends with `trim`, not `-frames:v`: that one stopped the output
/// with 512 sound samples still queued, 10.7 ms lost per piece.
pub fn piece_args(piece: &Piece, size: (u32, u32), enc: Encoder, out: &Path) -> Vec<String> {
    let (w, h, n) = (size.0, size.1, piece.frames);
    // fps start_time=0: a piece that starts between two source frames has its first picture a hair after 0; without
    // it the muxer filled frame 0 with a copy, one frame too many. tpad: a piece that runs to the part's very end
    // still gets its last frame (the source may stop a hair short).
    let vf = format!(
        "fps={FPS}:start_time=0,scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2,trim=end_frame={n}"
    );
    let af = format!("{},aformat=channel_layouts=stereo,apad,atrim=end_sample={}", from_zero(RATE as usize), n as u64 * RATE / FPS as u64);
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    // Several pieces render at once (preview/mod.rs): a couple of threads each shares the cores best.
    a.extend(["-threads".into(), "2".into()]);
    a.extend(enc.decode().iter().map(|x| x.to_string()));
    a.extend(["-ss".into(), format!("{:.6}", secs(piece.start)), "-i".into(), piece.path.display().to_string()]);
    a.extend(["-vf".into(), vf]);
    a.extend(enc.encode().iter().map(|x| x.to_string()));
    a.extend(["-af".into(), af, "-c:a".into(), "pcm_s16le".into()]);
    a.extend(["-f".into(), "mov".into(), out.display().to_string()]);
    a
}

/// A two-frame encode from nothing: do these encode settings work with this ffmpeg on this Mac?
pub fn probe_args(encode: &[&str]) -> Vec<String> {
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    a.extend(["-f", "lavfi", "-i", "color=c=gray:s=256x144:r=30", "-frames:v", "2"].map(String::from));
    a.extend(encode.iter().map(|x| x.to_string()));
    a.extend(["-f", "null", "-"].map(String::from));
    a
}

/// The files the join reads, in order (the concat demuxer's list).
pub fn concat_list(clips: &[PathBuf]) -> String {
    clips.iter().map(|c| format!("file '{}'\n", c.display().to_string().replace('\'', "'\\''"))).collect()
}

/// The sources the sound is cut from, each once, in first-use order.
pub fn sources(spans: &[Span]) -> Vec<PathBuf> {
    first_uses(spans.iter().map(|x| x.path.as_path()))
}

fn first_uses<'a>(paths: impl Iterator<Item = &'a Path>) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for p in paths {
        if !out.iter().any(|x| x.as_path() == p) {
            out.push(p.to_path_buf());
        }
    }
    out
}

/// One piece of the joined sound: `seconds` long from `start` of `path`.
pub struct Cut<'a> {
    pub path: &'a Path,
    pub start: f64,
    pub seconds: f64,
}

/// The joined sound (export's: see export/plan.rs): every cut taken from its source (input 1 + its index among the cuts' sources, first use
/// first), padded with silence if the source ends early, faded in and out over `fade` s (0: not faded), then
/// joined in order.
pub fn cut_sound(cuts: &[Cut], fade: f64) -> String {
    let srcs = first_uses(cuts.iter().map(|c| c.path));
    let mut g = String::new();
    for (k, src) in srcs.iter().enumerate() {
        let uses: Vec<usize> = (0..cuts.len()).filter(|&j| cuts[j].path == src.as_path()).collect();
        let outs: String = uses.iter().map(|j| format!("[u{j}]")).collect();
        g += &format!("[{}:a]{},aformat=channel_layouts=stereo,asplit={}{outs};", k + 1, from_zero(RATE as usize), uses.len());
    }
    for (j, c) in cuts.iter().enumerate() {
        let d = c.seconds;
        let fades = if fade > 0.0 { format!(",afade=t=in:d={fade:.6},afade=t=out:st={:.6}:d={fade:.6}", (d - fade).max(0.0)) } else { String::new() };
        g += &format!("[u{j}]atrim=start={:.6}:duration={d:.6},asetpts=PTS-STARTPTS,apad=whole_dur={d:.6}{fades}[a{j}];", c.start);
    }
    let all: String = (0..cuts.len()).map(|j| format!("[a{j}]")).collect();
    g + &format!("{all}concat=n={}:v=0:a=1[a]", cuts.len())
}

/// The join: the pieces in `list` copied as they are, picture and PCM sound, into a QuickTime file (WebKit plays
/// it). Nothing is decoded or encoded, and no `+faststart` pass: the file is local, so its index may sit at the end.
/// The price is size: ~11.5 MB per minute kept, at most KEEP previews on disk, cleared when the app starts.
pub fn join_args(list: &Path, out: &Path) -> Vec<String> {
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    a.extend(["-f", "concat", "-safe", "0", "-i"].map(String::from));
    a.push(list.display().to_string());
    a.extend(["-c", "copy", "-f", "mov"].map(String::from));
    a.push(out.display().to_string());
    a
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn span(part: u32, path: &str, s: f64, e: f64) -> Span {
        Span { part, path: PathBuf::from(path), s, e }
    }

    #[test]
    fn spans_are_whole_frames_laid_end_to_end() {
        let spans = [span(1, "/a.mov", 0.0, 2.01), span(1, "/a.mov", 3.0, 3.5), span(2, "/b.mov", 1.0, 1.01)];
        assert_eq!(spans.iter().map(frames).collect::<Vec<_>>(), [60, 15, 1], "a hair of a span is still one frame");
        let p = placed(&spans);
        assert_eq!(p[0], Placed { part: 1, s: 0.0, e: 2.0, at: 0.0 });
        assert_eq!(p[1].at, 2.0);
        assert!((p[2].at - 2.5).abs() < 1e-9 && (p[2].e - (1.0 + 1.0 / 30.0)).abs() < 1e-9);
    }

    #[test]
    fn the_map_starts_a_span_on_the_frame_its_pieces_start_on() {
        // A cut at 69.2246 s: the pieces start on source frame 2077 (69.2333 s); so must the map, or every word
        // and the playhead after this cut sit 8.7 ms off what is heard.
        let x = span(1, "/a.mov", 69.22455816959398, 80.0);
        let p = placed(&[x.clone()]);
        assert!((p[0].s - pieces(&x)[0].start as f64 / 30.0).abs() < 1e-9, "{:?}", p[0]);
    }

    #[test]
    fn the_frame_keeps_the_shape_short_side_720_even_never_upscaled() {
        assert_eq!(frame(1920, 1080), (1280, 720));
        assert_eq!(frame(1080, 1920), (720, 1280));
        assert_eq!(frame(3840, 2160), (1280, 720));
        assert_eq!(frame(640, 360), (640, 360));
        assert_eq!(frame(641, 361), (642, 362));
    }

    fn starts_and_lengths(span: &Span) -> Vec<(u64, u32)> {
        pieces(span).iter().map(|p| (p.start, p.frames)).collect()
    }

    #[test]
    fn a_span_is_cut_on_the_grid_into_whole_frames_that_add_up_to_it() {
        assert_eq!(starts_and_lengths(&span(1, "/a.mov", 1.0, 9.5)), [(30, 90), (120, 120), (240, 45)]);
        assert_eq!(starts_and_lengths(&span(1, "/a.mov", 4.0, 8.0)), [(120, 120)], "on the grid: one whole piece");
        assert_eq!(starts_and_lengths(&span(1, "/a.mov", 5.0, 5.01)), [(150, 1)], "a hair of a span is still one frame");
        let odd = span(1, "/a.mov", 3.217, 61.003);
        assert_eq!(pieces(&odd).iter().map(|p| p.frames).sum::<u32>(), frames(&odd));
        assert!(pieces(&odd).iter().all(|p| p.start / GRID == (p.start + p.frames as u64 - 1) / GRID), "never across a grid line");
    }

    fn names(spans: &[Span]) -> HashSet<String> {
        spans.iter().flat_map(pieces).map(|p| piece_name(&p, (1280, 720), Encoder::Hardware)).collect()
    }

    #[test]
    fn a_cut_changes_at_most_the_two_pieces_it_lands_in() {
        let before = names(&[span(1, "/a.mov", 0.0, 60.0)]);
        let after = names(&[span(1, "/a.mov", 0.0, 21.0), span(1, "/a.mov", 22.5, 60.0)]);
        assert_eq!(after.difference(&before).count(), 2, "the head and tail around the cut");
        assert_eq!(before.difference(&after).count(), 1, "the one piece the cut landed in");
    }

    #[test]
    fn a_piece_name_changes_with_the_piece_the_frame_and_the_encoder_only() {
        let a = &pieces(&span(1, "/a.mov", 4.0, 8.0))[0];
        let hw = Encoder::Hardware;
        assert_eq!(pieces(&span(9, "/a.mov", 0.0, 12.0))[1], *a, "a whole grid piece doesn't depend on the span around it");
        assert_ne!(piece_name(a, (1280, 720), hw), piece_name(&pieces(&span(1, "/a.mov", 4.0, 7.9))[0], (1280, 720), hw));
        assert_ne!(piece_name(a, (1280, 720), hw), piece_name(a, (640, 360), hw));
        assert_ne!(piece_name(a, (1280, 720), hw), piece_name(a, (1280, 720), Encoder::Software));
        assert_ne!(preview_name([a].into_iter(), (640, 360), hw), preview_name([a, a].into_iter(), (640, 360), hw));
    }

    #[test]
    fn a_piece_holds_exactly_its_frames_of_picture_and_sound() {
        let p = &pieces(&span(1, "/a.mov", 1.0, 2.0))[0];
        let hw = piece_args(p, (1280, 720), Encoder::Hardware, Path::new("/c/x.mov")).join(" ");
        assert!(hw.contains("-threads 2 -hwaccel videotoolbox -ss 1.000000 -i /a.mov -vf"), "decode on the media engine: {hw}");
        assert!(hw.contains(",trim=end_frame=30 -c:v h264_videotoolbox -b:v 3M -g 30 "), "{hw}");
        assert!(hw.ends_with("-af aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad,atrim=end_sample=48000 -c:a pcm_s16le -f mov /c/x.mov"), "{hw}");
        assert!(!hw.contains("-frames:v"), "it drops the last 512 samples of sound: {hw}");
        let sw = piece_args(p, (1280, 720), Encoder::Software, Path::new("/c/x.mov")).join(" ");
        assert!(!sw.contains("videotoolbox") && sw.contains("-c:v libx264 -preset veryfast -crf 26 -g 30 "), "{sw}");
        assert!(probe_args(Encoder::Hardware.encode()).join(" ").contains("-c:v h264_videotoolbox"));
    }

    #[test]
    fn the_join_only_copies() {
        let s = join_args(Path::new("/c/l.txt"), Path::new("/c/p.mov")).join(" ");
        assert_eq!(s, "-hide_banner -loglevel error -nostdin -y -f concat -safe 0 -i /c/l.txt -c copy -f mov /c/p.mov");
        assert_eq!(concat_list(&[PathBuf::from("/c/it's.mp4")]), "file '/c/it'\\''s.mp4'\n");
    }

    #[test]
    fn the_window_holds_the_pieces_near_the_cut_and_its_map_starts_at_them() {
        // 3 min kept: 0-100 s and 110-190 s of the source.
        let spans = [span(1, "/a.mov", 0.0, 100.0), span(1, "/a.mov", 110.0, 190.0)];
        let l = laid(&spans);
        let w = window(&l, 100.0);
        let (from, to) = (l[w.start].1, l[w.end - 1].1 + l[w.end - 1].0.frames as u64);
        // The second span starts mid-grid (source 110 s), so its pieces sit 2 s off the first span's: the last one
        // that starts before 160 s ends at 162 s.
        assert_eq!((from, to), (40 * 30, 162 * 30), "whole pieces playing within 40-160 s");
        let map = placed_in(&spans, from..to);
        assert_eq!(map, [Placed { part: 1, s: 40.0, e: 100.0, at: 0.0 }, Placed { part: 1, s: 110.0, e: 172.0, at: 60.0 }]);
        assert_eq!(window(&l, 0.0).start, 0);
        assert_eq!(window(&l, 999.0), 0..0, "nothing near: the caller makes the whole preview");
    }
}
