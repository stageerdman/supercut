//! The editing proxy (energy report B2): each imported video's light copy, made once and kept across launches.
//! Playing and the preview read it; export keeps the source. Why: updates/2026-11-29 ENERGY - OPEN/update v3.md.

pub mod plan;

use crate::error::AppError;
use crate::preview::{self, Encoder};
use crate::{export, log};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Proxies live here and stay across launches (unlike the preview's folder): making one costs a full decode.
pub fn dir() -> PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_default();
    Path::new(&home).join("Library/Caches/xyz.supercut.editor/proxy")
}

fn stamp(source: &Path) -> Result<plan::Stamp, AppError> {
    let unreadable = |e: std::io::Error| AppError::Unreadable { file: source.display().to_string(), why: e.to_string() };
    let meta = std::fs::metadata(source).map_err(unreadable)?;
    Ok(plan::Stamp { size: meta.len(), modified: meta.modified().map_err(unreadable)? })
}

fn file(dir: &Path, source: &Path, enc: Encoder) -> Result<PathBuf, AppError> {
    Ok(dir.join(plan::name(source, &stamp(source)?, enc)))
}

/// `source`'s proxy if it is made already (for the source as it is now).
pub fn ready(dir: &Path, source: &Path, enc: Encoder) -> Option<PathBuf> {
    file(dir, source, enc).ok().filter(|f| f.exists())
}

static MAKING: Mutex<()> = Mutex::new(());

/// `source`'s proxy, made now unless it is made already. One at a time: each is a full decode of a long video.
pub fn make(ffmpeg: &Path, dir: &Path, source: &Path, enc: Encoder, trace: &str) -> Result<PathBuf, AppError> {
    let out = file(dir, source, enc)?;
    if out.exists() {
        return Ok(out);
    }
    let _one_at_a_time = MAKING.lock().unwrap_or_else(|e| e.into_inner());
    if out.exists() {
        return Ok(out);
    }
    let shape = export::probe(ffmpeg, source)?;
    let size = preview::plan::frame(shape.width, shape.height);
    std::fs::create_dir_all(dir).map_err(|e| AppError::Proxy(format!("{}: {e}", dir.display())))?;
    let started = std::time::Instant::now();
    preview::render_to(&out, |tmp| preview::run(ffmpeg, plan::args(source, size, enc, tmp), "proxy", &|| true)).map_err(as_proxy)?;
    let took = started.elapsed().as_secs_f64();
    log::info("proxy", trace, format!("{} at {}x{} with {enc:?} in {took:.1} s", source.display(), size.0, size.1));
    Ok(out)
}

/// The preview helpers name their failures Preview; here they are the proxy's.
fn as_proxy(e: AppError) -> AppError {
    match e {
        AppError::Preview(why) => AppError::Proxy(why),
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testkit::{ffmpeg, ffmpeg_ok, lengths, temp_dir};

    fn source(ff: &Path, dir: &Path) -> PathBuf {
        let file = dir.join("a.mp4");
        let lavfi = ["-f", "lavfi", "-i", "testsrc=duration=6:size=640x360:rate=25", "-f", "lavfi", "-i", "sine=frequency=440:duration=6:sample_rate=44100"];
        let rest = ["-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac"];
        let name = file.display().to_string();
        ffmpeg_ok(ff, &[&lavfi[..], &rest[..], &[name.as_str()]].concat());
        file
    }

    #[test]
    fn a_proxy_is_as_long_as_its_source_and_is_made_once() {
        let Some(ff) = ffmpeg() else { return };
        made_once(&ff, Encoder::Software);
        made_once(&ff, Encoder::Hardware);
    }

    fn made_once(ff: &Path, enc: Encoder) {
        let ff = ff.to_path_buf();
        let d = temp_dir(&format!("proxy-make-{enc:?}"));
        let src = source(&ff, &d.join("src"));
        let cache = d.join("cache");
        assert_eq!(ready(&cache, &src, enc), None);
        let p = make(&ff, &cache, &src, enc, "test").unwrap();
        assert_eq!(ready(&cache, &src, enc).as_ref(), Some(&p));
        let ((v, s), (sv, ss)) = (lengths(&ff, &p), lengths(&ff, &src));
        assert!((v - sv).abs() < 0.05 && (s - ss).abs() < 0.05, "proxy {v}/{s} s, source {sv}/{ss} s");
        let made = std::fs::metadata(&p).unwrap().modified().unwrap();
        assert_eq!(make(&ff, &cache, &src, enc, "test").unwrap(), p);
        assert_eq!(std::fs::metadata(&p).unwrap().modified().unwrap(), made, "reused, not made again");
    }

    #[test]
    fn a_missing_source_has_no_proxy_and_says_it_cant_be_read() {
        let d = temp_dir("proxy-missing");
        let gone = d.join("gone.mov");
        assert_eq!(ready(&d, &gone, Encoder::Software), None);
        assert!(matches!(make(Path::new("/nope/ffmpeg"), &d, &gone, Encoder::Software, "test"), Err(AppError::Unreadable { .. })));
    }
}
