//! The preview's plan, pure: which clips make it, how long each is to the frame, where each starts in the preview,
//! and the ffmpeg arguments for a clip and for the join. Every clip has a whole number of frames at `FPS` and the
//! sound of each kept span is cut to that same length, so picture and sound stay in step to the frame however many
//! cuts there are.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

pub const FPS: u32 = 30;
/// The short side of the preview's frame (never upscaled): sharp enough to judge a cut, quick to render.
const SHORT_SIDE: u32 = 720;
/// Bumped when the clip settings change, so an old cached clip is never reused.
const VERSION: u32 = 1;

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

pub fn seconds(span: &Span) -> f64 {
    frames(span) as f64 / FPS as f64
}

/// The spans laid end to end, each the length its clip really has.
pub fn placed(spans: &[Span]) -> Vec<Placed> {
    let mut at = 0.0;
    spans
        .iter()
        .map(|x| {
            let p = Placed { part: x.part, s: x.s, e: x.s + seconds(x), at };
            at += seconds(x);
            p
        })
        .collect()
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

/// A clip's cache name: the same span at the same frame size by the same encoder is rendered once (the join
/// copies the clips' picture, so one preview must never mix two encoders' streams).
pub fn clip_name(span: &Span, size: (u32, u32), enc: Encoder) -> String {
    let ms = (span.s * 1000.0).round() as i64;
    format!("clip-{}.mp4", hex((VERSION, &span.path, ms, frames(span), size, enc)))
}

/// The preview's name: the same edit (the same clips in the same order) is joined once.
pub fn preview_name(spans: &[Span], size: (u32, u32), enc: Encoder) -> String {
    let clips: Vec<String> = spans.iter().map(|x| clip_name(x, size, enc)).collect();
    format!("preview-{}.mov", hex(clips))
}

pub const QUIET: [&str; 5] = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"];

/// One kept span, picture only, exactly `frames` frames, boxed into the preview's frame.
pub fn clip_args(span: &Span, size: (u32, u32), enc: Encoder, out: &Path) -> Vec<String> {
    let (w, h) = size;
    // tpad: a span that runs to the part's very end still gets its last frame (the source may stop a hair short).
    let vf = format!(
        "fps={FPS},scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2"
    );
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    // Several clips render at once (preview/mod.rs): a couple of threads each shares the cores best.
    a.extend(["-threads".into(), "2".into()]);
    a.extend(enc.decode().iter().map(|x| x.to_string()));
    a.extend(["-ss".into(), format!("{:.3}", span.s), "-i".into(), span.path.display().to_string(), "-an".into()]);
    a.extend(["-vf".into(), vf, "-frames:v".into(), frames(span).to_string()]);
    a.extend(enc.encode().iter().map(|x| x.to_string()));
    a.extend(["-f".into(), "mp4".into(), out.display().to_string()]);
    a
}

/// A two-frame encode from nothing: does `enc` work with this ffmpeg on this Mac?
pub fn probe_args(enc: Encoder) -> Vec<String> {
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    a.extend(["-f", "lavfi", "-i", "color=c=gray:s=256x144:r=30", "-frames:v", "2"].map(String::from));
    a.extend(enc.encode().iter().map(|x| x.to_string()));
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

/// The sound of the preview: every kept span to its clip's exact length (see `cut_sound`).
pub fn sound_graph(spans: &[Span]) -> String {
    let cuts: Vec<Cut> = spans.iter().map(|x| Cut { path: &x.path, start: x.s, seconds: seconds(x) }).collect();
    cut_sound(&cuts, 0.0)
}

/// The joined sound: every cut taken from its source (input 1 + its index among the cuts' sources, first use
/// first), padded with silence if the source ends early, faded in and out over `fade` s (0: not faded), then
/// joined in order.
pub fn cut_sound(cuts: &[Cut], fade: f64) -> String {
    let srcs = first_uses(cuts.iter().map(|c| c.path));
    let mut g = String::new();
    for (k, src) in srcs.iter().enumerate() {
        let uses: Vec<usize> = (0..cuts.len()).filter(|&j| cuts[j].path == src.as_path()).collect();
        let outs: String = uses.iter().map(|j| format!("[u{j}]")).collect();
        g += &format!("[{}:a]aresample=48000,aformat=channel_layouts=stereo,asplit={}{outs};", k + 1, uses.len());
    }
    for (j, c) in cuts.iter().enumerate() {
        let d = c.seconds;
        let fades = if fade > 0.0 { format!(",afade=t=in:d={fade:.6},afade=t=out:st={:.6}:d={fade:.6}", (d - fade).max(0.0)) } else { String::new() };
        g += &format!("[u{j}]atrim=start={:.6}:duration={d:.6},asetpts=PTS-STARTPTS,apad=whole_dur={d:.6}{fades}[a{j}];", c.start);
    }
    let all: String = (0..cuts.len()).map(|j| format!("[a{j}]")).collect();
    g + &format!("{all}concat=n={}:v=0:a=1[a]", cuts.len())
}

/// The join: the clips' picture copied as is, the sound from `graph_file` kept as PCM in a QuickTime file (WebKit
/// plays it). No encoder runs: AAC cost the join ~1.1 of its 1.3 CPU-s on every edit, and the sound comes out of the
/// same graph, so it is in step to the sample as before (updates/2026-11-29 ENERGY - OPEN/measure/join-sound.js).
/// The price is size: ~11.5 MB per minute kept, at most KEEP previews on disk, cleared when the app starts.
pub fn join_args(list: &Path, spans: &[Span], graph_file: &Path, out: &Path) -> Vec<String> {
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    a.extend(["-f", "concat", "-safe", "0", "-i"].map(String::from));
    a.push(list.display().to_string());
    for src in sources(spans) {
        a.extend(["-i".into(), src.display().to_string()]);
    }
    a.extend(["-filter_complex_script".into(), graph_file.display().to_string()]);
    a.extend(["-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "pcm_s16le", "-movflags", "+faststart", "-f", "mov"].map(String::from));
    a.push(out.display().to_string());
    a
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn the_frame_keeps_the_shape_short_side_720_even_never_upscaled() {
        assert_eq!(frame(1920, 1080), (1280, 720));
        assert_eq!(frame(1080, 1920), (720, 1280));
        assert_eq!(frame(3840, 2160), (1280, 720));
        assert_eq!(frame(640, 360), (640, 360));
        assert_eq!(frame(641, 361), (642, 362));
    }

    #[test]
    fn a_clip_name_changes_with_the_span_the_frame_and_the_encoder_only() {
        let a = span(1, "/a.mov", 1.0, 2.0);
        let hw = Encoder::Hardware;
        assert_eq!(clip_name(&a, (1280, 720), hw), clip_name(&span(9, "/a.mov", 1.0, 2.0), (1280, 720), hw), "the part id is not in it");
        assert_ne!(clip_name(&a, (1280, 720), hw), clip_name(&span(1, "/a.mov", 1.0, 2.1), (1280, 720), hw));
        assert_ne!(clip_name(&a, (1280, 720), hw), clip_name(&a, (640, 360), hw));
        assert_ne!(clip_name(&a, (1280, 720), hw), clip_name(&a, (1280, 720), Encoder::Software));
        assert_ne!(preview_name(&[a.clone()], (640, 360), hw), preview_name(&[a.clone(), a], (640, 360), hw));
    }

    #[test]
    fn hardware_clips_decode_and_encode_on_videotoolbox_software_clips_on_the_cpu() {
        let a = span(1, "/a.mov", 1.0, 2.0);
        let hw = clip_args(&a, (1280, 720), Encoder::Hardware, Path::new("/c/x.mp4")).join(" ");
        assert!(hw.contains("-threads 2 -hwaccel videotoolbox -ss 1.000 -i /a.mov -an"), "decode on the media engine: {hw}");
        assert!(hw.ends_with("-frames:v 30 -c:v h264_videotoolbox -b:v 3M -g 30 -f mp4 /c/x.mp4"), "{hw}");
        let sw = clip_args(&a, (1280, 720), Encoder::Software, Path::new("/c/x.mp4")).join(" ");
        assert!(!sw.contains("videotoolbox"), "{sw}");
        assert!(sw.ends_with("-frames:v 30 -c:v libx264 -preset veryfast -crf 26 -g 30 -f mp4 /c/x.mp4"), "{sw}");
        assert!(probe_args(Encoder::Hardware).join(" ").contains("-c:v h264_videotoolbox"));
    }

    #[test]
    fn the_sound_cuts_each_span_to_its_clip_length_from_its_own_source() {
        let g = sound_graph(&[span(1, "/a.mov", 0.0, 1.0), span(2, "/b.mov", 0.5, 1.0), span(1, "/a.mov", 2.0, 2.01)]);
        assert!(g.contains("[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[u0][u2];"), "{g}");
        assert!(g.contains("[2:a]aresample=48000,aformat=channel_layouts=stereo,asplit=1[u1];"), "{g}");
        assert!(g.contains("[u2]atrim=start=2.000000:duration=0.033333,asetpts=PTS-STARTPTS,apad=whole_dur=0.033333[a2]"), "{g}");
        assert!(g.ends_with("[a0][a1][a2]concat=n=3:v=0:a=1[a]"), "{g}");
    }

    #[test]
    fn the_join_copies_the_picture_and_lists_each_source_once() {
        let spans = [span(1, "/a.mov", 0.0, 1.0), span(1, "/a.mov", 2.0, 3.0)];
        let s = join_args(Path::new("/c/l.txt"), &spans, Path::new("/c/g.txt"), Path::new("/c/p.mp4")).join(" ");
        assert!(s.contains("-f concat -safe 0 -i /c/l.txt -i /a.mov -filter_complex_script /c/g.txt"), "{s}");
        assert!(s.contains("-c:v copy -c:a pcm_s16le"), "the sound is not encoded: {s}");
        assert!(s.ends_with("-f mov /c/p.mp4") && !s.contains("aac"), "{s}");
        assert!(preview_name(&spans, (640, 360), Encoder::Hardware).ends_with(".mov"));
        assert_eq!(concat_list(&[PathBuf::from("/c/it's.mp4")]), "file '/c/it'\\''s.mp4'\n");
    }
}
