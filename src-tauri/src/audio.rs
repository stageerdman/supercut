//! ffmpeg turns any container (mp4, mov, m4v, wav…) into 16 kHz mono f32 samples.
//! The bundled binary is called by absolute path, so Finder's minimal PATH doesn't matter.
//! Samples come straight from stdout: no temp WAV file to write, read and clean up.

use crate::error::AppError;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const RATE: usize = 16_000;

/// The ffmpeg that Tauri bundles next to our own binary (`bundle.externalBin`).
/// `tauri dev` and `tauri build` both put it there, named plain `ffmpeg`.
pub fn bundled_ffmpeg() -> PathBuf {
    let exe = std::env::current_exe().unwrap_or_default();
    exe.with_file_name("ffmpeg")
}

pub fn decode(ffmpeg: &Path, input: &Path) -> Result<Vec<f32>, AppError> {
    decode_at(ffmpeg, input, RATE)
}

/// The sound at `rate` Hz, sample 0 at the file's (or the seek's) own 0. Without it a sound track that starts later
/// than the picture (QuickTime / iPhone .MOV often has one) is glued to 0 wherever samples are counted (a raw decode,
/// `atrim` by samples, `adelay`), so it plays that much early, or a cut piece runs that much long. It pads (or trims)
/// the start to 0 and fills any hole with silence, as the player does. Every filter that takes a file's sound starts
/// with it. Why: updates/2026-12-01 SYNC DRIFT - OPEN.
pub fn from_zero(rate: usize) -> String {
    format!("aresample={rate}:async=1:first_pts=0")
}

/// The decode's arguments after the input. One sound track: the first.
fn decode_args(rate: usize) -> Vec<String> {
    ["-map", "0:a:0", "-vn", "-af", &from_zero(rate), "-ac", "1", "-f", "f32le", "-"].map(String::from).to_vec()
}

/// Mono f32 samples at `rate` Hz (the waveform uses a lower rate than speech), sample 0 at the file's time 0.
pub fn decode_at(ffmpeg: &Path, input: &Path, rate: usize) -> Result<Vec<f32>, AppError> {
    // A job: drains stdout and stderr together (a chatty stderr can't block the pipe), killed if the app quits.
    let out = crate::jobs::output(Command::new(ffmpeg).args(["-hide_banner", "-loglevel", "error", "-nostdin", "-i"]).arg(input).args(decode_args(rate)))
        .map_err(|e| AppError::FfmpegStart { ffmpeg: ffmpeg.display().to_string(), why: e.to_string() })?;
    if !out.status.success() {
        // Bytes, not str: a non-UTF-8 or split multi-byte message must not crash us.
        let why = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(AppError::Unreadable { file: input.display().to_string(), why });
    }
    Ok(out.stdout.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_ffmpeg_is_named_in_the_error() {
        let err = decode(Path::new("/nope/ffmpeg"), Path::new("a.mp4")).unwrap_err();
        assert!(matches!(err, AppError::FfmpegStart { ref ffmpeg, .. } if ffmpeg == "/nope/ffmpeg"), "{err}");
    }

    /// Where the beep starts: the first sample above half the loudest, in seconds.
    fn onset(s: &[f32], rate: usize) -> f64 {
        let top = s.iter().fold(0f32, |m, x| m.max(x.abs()));
        s.iter().position(|x| x.abs() > top / 2.0).unwrap() as f64 / rate as f64
    }

    /// The sync bug (updates/2026-12-01 SYNC DRIFT): a .mov whose sound starts 0.35 s after its picture. The player
    /// hears the beep at 2.35 s; the old decode put it at 2.0 s, so the waveform and the words were 0.35 s early.
    #[test]
    fn a_sound_track_that_starts_late_keeps_its_place() {
        let Some(ff) = crate::testkit::ffmpeg() else { return };
        let dir = crate::testkit::temp_dir("late-audio");
        let file = dir.join("late.mov");
        let f = file.to_str().unwrap();
        let beep = "aevalsrc='if(between(t,2,2.1),sin(2*PI*1000*t),0)':s=48000:d=6";
        crate::testkit::ffmpeg_ok(&ff, &["-f", "lavfi", "-i", "color=c=gray:s=160x120:r=30:d=6", "-itsoffset", "0.35", "-f", "lavfi", "-i", beep,
            "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-c:a", "aac", "-shortest", f]);
        let s = decode_at(&ff, &file, 8_000).unwrap();
        let at = onset(&s, 8_000);
        assert!((at - 2.35).abs() < 0.01, "beep decoded at {at} s, the player plays it at 2.35 s");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_file_in_step_decodes_as_before() {
        let Some(ff) = crate::testkit::ffmpeg() else { return };
        let dir = crate::testkit::temp_dir("step-audio");
        let file = dir.join("step.mov");
        let beep = "aevalsrc='if(between(t,2,2.1),sin(2*PI*1000*t),0)':s=48000:d=6";
        crate::testkit::ffmpeg_ok(&ff, &["-f", "lavfi", "-i", "color=c=gray:s=160x120:r=30:d=6", "-f", "lavfi", "-i", beep,
            "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-c:a", "aac", "-shortest", file.to_str().unwrap()]);
        let s = decode_at(&ff, &file, 8_000).unwrap();
        assert!((onset(&s, 8_000) - 2.0).abs() < 0.005);
        assert!((s.len() as f64 / 8_000.0 - 6.0).abs() < 0.05, "{} s", s.len() as f64 / 8_000.0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
