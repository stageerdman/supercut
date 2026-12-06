//! The edit's preview: the kept spans rendered back to back into one small video, so playing over a cut is just
//! playing on (nothing seeks or starts at a cut: in WebKit that is what freezes the picture). The spans are cut into
//! cached pieces on a fixed 4 s grid of the source (plan.rs), so a cut renders at most the two pieces it lands in;
//! the join only copies. Right after a cut the caller asks for the window near it (`around`): a short join, ready in
//! well under a second; then for the whole preview. Files live in the Mac's cache folder and are cleared when the app
//! starts. Why: updates/2026-11-24 SMOOTH PLAYBACK - OPEN/wiki.md, updates/2026-11-30 CUT SPEED - OPEN/update v2.md.

pub mod plan;

use crate::error::AppError;
use crate::{jobs, log};
pub use plan::{Encoder, Placed, Span};
use plan::Piece;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};

/// A ready preview: the file, where each kept span (or its part in the window) plays in it, and whether it holds
/// the whole edit or only the window near a cut.
#[derive(serde::Serialize, Debug)]
pub struct Preview {
    pub file: PathBuf,
    pub map: Vec<Placed>,
    pub whole: bool,
}

/// The preview's frame, width × height.
type Size = (u32, u32);

/// What to render: the kept spans (play order) of video `size` (the source's), pieces made by `enc` (see
/// `encoder`), and `around`: the preview second of a fresh cut (only the window near it), or None (all of it).
pub struct Want<'a> {
    pub spans: &'a [Span],
    pub size: Size,
    pub enc: Encoder,
    pub around: Option<f64>,
}

/// Previews kept on disk: the newest window and whole previews, and the two that may still be playing.
const KEEP: usize = 4;

static LATEST: AtomicU64 = AtomicU64::new(0);

/// A new render's number. Starting one makes every older render stop at its next piece: its edit is gone.
pub fn ticket() -> u64 {
    LATEST.fetch_add(1, Ordering::SeqCst) + 1
}

/// Is render `t` still the newest?
pub fn latest(t: u64) -> bool {
    LATEST.load(Ordering::SeqCst) == t
}

fn still(live: &(dyn Fn() -> bool + Sync)) -> Result<(), AppError> {
    if live() {
        Ok(())
    } else {
        Err(AppError::PreviewStale)
    }
}

pub fn dir() -> PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_default();
    Path::new(&home).join("Library/Caches/xyz.supercut.editor/preview")
}

/// Empties the folder (last session's pieces are of no use: the project is gone).
pub fn clear(dir: &Path) {
    let _ = std::fs::remove_dir_all(dir);
}

/// Does `ffmpeg` run a probe (`plan::probe_args`) to success on this Mac?
pub(crate) fn encodes(ffmpeg: &Path, probe: &[String]) -> bool {
    jobs::output(Command::new(ffmpeg).args(probe)).is_ok_and(|o| o.status.success())
}

/// Hardware if `ffmpeg` can encode on VideoToolbox here, else Software.
fn pick_encoder(ffmpeg: &Path) -> Encoder {
    if encodes(ffmpeg, &plan::probe_args(Encoder::Hardware.encode())) {
        Encoder::Hardware
    } else {
        Encoder::Software
    }
}

static ENCODER: OnceLock<Encoder> = OnceLock::new();

/// The encoder every piece of this run uses: probed once, so one preview never mixes two.
pub fn encoder(ffmpeg: &Path, trace: &str) -> Encoder {
    *ENCODER.get_or_init(|| {
        let enc = pick_encoder(ffmpeg);
        log::info("preview", trace, format!("pieces render with {enc:?} (VideoToolbox when it works)"));
        enc
    })
}

fn check(spans: &[Span]) -> Result<(), AppError> {
    plan::fault(spans).map_or(Ok(()), |why| Err(AppError::Preview(why)))
}

/// One ffmpeg, killed the moment `live` says a newer render began (a 4K proxy takes minutes: never let it run on).
pub(crate) fn run(ffmpeg: &Path, args: Vec<String>, what: &str, live: &(dyn Fn() -> bool + Sync)) -> Result<(), AppError> {
    let out = jobs::run(Command::new(ffmpeg).args(args), live)
        .map_err(|e| AppError::FfmpegStart { ffmpeg: ffmpeg.display().to_string(), why: e.to_string() })?
        .ok_or(AppError::PreviewStale)?;
    if out.status.success() {
        return Ok(());
    }
    Err(AppError::Preview(format!("{what}: {}", String::from_utf8_lossy(&out.stderr).trim())))
}

/// Writes `file` through a temp beside it (same extension), so a reader never sees half of it.
pub(crate) fn render_to(file: &Path, make: impl FnOnce(&Path) -> Result<(), AppError>) -> Result<(), AppError> {
    let ext = file.extension().map_or("tmp".into(), |x| format!("tmp.{}", x.to_string_lossy()));
    let tmp = file.with_extension(ext);
    let made = make(&tmp).and_then(|_| std::fs::rename(&tmp, file).map_err(|e| AppError::Preview(format!("{}: {e}", file.display()))));
    if made.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    made
}

/// Renders the pieces not cached yet, several at once (each ffmpeg decodes from the keyframe before its piece, so
/// one at a time leaves most cores idle). Stops at the next piece once a newer render has begun.
fn render_pieces(ffmpeg: &Path, dir: &Path, todo: &[&Piece], (size, enc): (Size, Encoder), live: &(dyn Fn() -> bool + Sync)) -> Result<(), AppError> {
    let workers = std::thread::available_parallelism().map_or(4, |n| n.get()).clamp(1, 8);
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        let jobs: Vec<_> = (0..workers.min(todo.len()))
            .map(|_| {
                s.spawn(|| loop {
                    let k = next.fetch_add(1, Ordering::SeqCst);
                    let Some(piece) = todo.get(k) else { return Ok(()) };
                    still(live)?;
                    let file = dir.join(plan::piece_name(piece, size, enc));
                    let what = format!("piece at frame {} of {}", piece.start, piece.path.display());
                    render_to(&file, |tmp| run(ffmpeg, plan::piece_args(piece, size, enc, tmp), &what, live))?;
                })
            })
            .collect();
        jobs.into_iter().map(|j| j.join().unwrap_or_else(|_| Err(AppError::Preview("a piece render crashed".into())))).collect()
    })
}

/// The pieces copied end to end into `file`.
fn join(ffmpeg: &Path, dir: &Path, pieces: &[&Piece], (size, enc): (Size, Encoder), file: &Path, live: &(dyn Fn() -> bool + Sync)) -> Result<(), AppError> {
    let stem = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let list = dir.join(format!("{stem}.list.txt"));
    let files: Vec<PathBuf> = pieces.iter().map(|x| dir.join(plan::piece_name(x, size, enc))).collect();
    std::fs::write(&list, plan::concat_list(&files)).map_err(|e| AppError::Preview(format!("{}: {e}", list.display())))?;
    let made = render_to(file, |tmp| run(ffmpeg, plan::join_args(&list, tmp), "join", live));
    let _ = std::fs::remove_file(&list);
    made
}

/// Deletes all previews but the KEEP newest (pieces stay: an undo brings them back).
fn prune(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut previews: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("preview-") && !n.to_string_lossy().contains(".tmp")))
        .filter_map(|p| Some((std::fs::metadata(&p).ok()?.modified().ok()?, p)))
        .collect();
    previews.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, p) in previews.into_iter().skip(KEEP) {
        let _ = std::fs::remove_file(p);
    }
}

static RENDERING: Mutex<()> = Mutex::new(());

/// The pieces not on disk yet, each once (a span kept twice is still one set of pieces).
fn pieces_to_make<'a>(dir: &Path, pieces: &[&'a Piece], (size, enc): (Size, Encoder)) -> Vec<&'a Piece> {
    let mut seen = HashSet::new();
    pieces.iter().copied().filter(|x| seen.insert(plan::piece_name(x, size, enc)) && !dir.join(plan::piece_name(x, size, enc)).exists()).collect()
}

/// The laid pieces to join: the window around the cut, or all of them when there is no cut, nothing near it, or
/// the window is everything anyway.
fn chosen(laid: &[(Piece, u64)], around: Option<f64>) -> std::ops::Range<usize> {
    around.map(|a| plan::window(laid, a)).filter(|w| !w.is_empty()).unwrap_or(0..laid.len())
}

/// The preview `want` asks for. `live`: is this edit still wanted (false once a newer render began: see `ticket`,
/// `latest`); `trace` tags the log line.
pub fn render(ffmpeg: &Path, dir: &Path, want: &Want, live: &(dyn Fn() -> bool + Sync), trace: &str) -> Result<Preview, AppError> {
    check(want.spans)?;
    let look = (plan::frame(want.size.0, want.size.1), want.enc);
    let laid = plan::laid(want.spans);
    let range = chosen(&laid, want.around);
    let whole = range.len() == laid.len();
    let part = &laid[range];
    let (from, to) = (part[0].1, part[part.len() - 1].1 + part[part.len() - 1].0.frames as u64);
    let pieces: Vec<&Piece> = part.iter().map(|(p, _)| p).collect();
    let file = dir.join(plan::preview_name(pieces.iter().copied(), look.0, look.1));
    let ready = |file: PathBuf| Ok(Preview { file, map: plan::placed_in(want.spans, from..to), whole });
    if file.exists() {
        return ready(file);
    }
    // One render at a time: an older one sees `live` turn false and kills its ffmpegs within POLL, so two never
    // write the same piece's temp file or fight for the CPU.
    let _one_at_a_time = RENDERING.lock().unwrap_or_else(|e| e.into_inner());
    still(live)?;
    if file.exists() {
        return ready(file);
    }
    std::fs::create_dir_all(dir).map_err(|e| AppError::Preview(format!("{}: {e}", dir.display())))?;
    let todo = pieces_to_make(dir, &pieces, look);
    let started = std::time::Instant::now();
    render_pieces(ffmpeg, dir, &todo, look, live)?;
    still(live)?;
    join(ffmpeg, dir, &pieces, look, &file, live)?;
    prune(dir);
    let took = started.elapsed().as_secs_f64();
    let scope = if whole { "whole".to_string() } else { format!("window {:.1}-{:.1} s", plan::secs(from), plan::secs(to)) };
    log::info("preview", trace, format!("{} spans, {} pieces ({} new), {scope}, in {took:.2} s", want.spans.len(), pieces.len(), todo.len()));
    ready(file)
}

#[cfg(test)]
mod tests;
