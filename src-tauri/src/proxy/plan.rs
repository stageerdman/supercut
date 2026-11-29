//! The editing proxy's plan, pure: its cache name and its ffmpeg arguments. The proxy is the source made light: at
//! most 720p (`preview::plan::frame`), H.264 with a keyframe every second, the source's own sound copied, and the
//! source's own frame times, so time t in the proxy is time t in the source.

use crate::preview::plan::{Encoder, QUIET};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::time::SystemTime;

/// Bumped when the proxy settings change, so an old proxy is never reused.
const VERSION: u32 = 1;

/// What identifies a source on disk: an edited or replaced file gets a new proxy.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Stamp {
    pub size: u64,
    pub modified: SystemTime,
}

/// The proxy's cache name for `source` as it is now (`stamp`) made by `enc`.
pub fn name(source: &Path, stamp: &Stamp, enc: Encoder) -> String {
    let mut hasher = DefaultHasher::new();
    (VERSION, source, stamp, enc).hash(&mut hasher);
    format!("proxy-{:016x}.mp4", hasher.finish())
}

/// `source` → `out` at `size` (the frame keeps the source's shape: nothing is padded).
pub fn args(source: &Path, size: (u32, u32), enc: Encoder, out: &Path) -> Vec<String> {
    let (w, h) = size;
    let mut a: Vec<String> = QUIET.map(String::from).to_vec();
    a.extend(enc.decode().iter().map(|x| x.to_string()));
    a.extend(["-i".into(), source.display().to_string()]);
    // The first picture and sound only (an iPhone file also carries data tracks a browser doesn't play).
    a.extend(["-map", "0:v:0", "-map", "0:a:0?"].map(String::from));
    // No fps filter and passthrough: every source frame keeps its own time, so the proxy's clock is the source's.
    a.extend(["-vf".into(), format!("scale={w}:{h},setsar=1,format=yuv420p"), "-fps_mode".into(), "passthrough".into()]);
    a.extend(enc.encode().iter().map(|x| x.to_string()));
    // A seek lands within a second whatever the frame rate.
    a.extend(["-force_key_frames", "expr:gte(t,n_forced)", "-c:a", "copy", "-movflags", "+faststart", "-f", "mp4"].map(String::from));
    a.push(out.display().to_string());
    a
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn stamp(size: u64, secs: u64) -> Stamp {
        Stamp { size, modified: SystemTime::UNIX_EPOCH + Duration::from_secs(secs) }
    }

    #[test]
    fn the_name_changes_with_the_file_its_size_its_time_and_the_encoder_only() {
        let (a, hw) = (Path::new("/a.mov"), Encoder::Hardware);
        assert_eq!(name(a, &stamp(1, 1), hw), name(a, &stamp(1, 1), hw));
        assert_ne!(name(a, &stamp(1, 1), hw), name(Path::new("/b.mov"), &stamp(1, 1), hw));
        assert_ne!(name(a, &stamp(1, 1), hw), name(a, &stamp(2, 1), hw));
        assert_ne!(name(a, &stamp(1, 1), hw), name(a, &stamp(1, 2), hw));
        assert_ne!(name(a, &stamp(1, 1), hw), name(a, &stamp(1, 1), Encoder::Software));
    }

    #[test]
    fn the_proxy_decodes_and_encodes_on_videotoolbox_keeps_the_frame_times_and_copies_the_sound() {
        let s = args(Path::new("/a.mov"), (1280, 720), Encoder::Hardware, Path::new("/c/p.mp4")).join(" ");
        assert!(s.contains("-hwaccel videotoolbox -i /a.mov -map 0:v:0 -map 0:a:0?"), "{s}");
        assert!(s.contains("-vf scale=1280:720,setsar=1,format=yuv420p -fps_mode passthrough -c:v h264_videotoolbox"), "{s}");
        assert!(!s.contains("fps="), "no frame is dropped or doubled: {s}");
        assert!(s.ends_with("-force_key_frames expr:gte(t,n_forced) -c:a copy -movflags +faststart -f mp4 /c/p.mp4"), "{s}");
        let sw = args(Path::new("/a.mov"), (1280, 720), Encoder::Software, Path::new("/c/p.mp4")).join(" ");
        assert!(!sw.contains("videotoolbox") && sw.contains("-c:v libx264"), "{sw}");
    }
}
