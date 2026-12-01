//! A sync meter for the sync tests: a source with a white flash and a beep at the same moments, and readers that
//! find when each flash shows and each beep sounds in any file the app makes from it.

use crate::testkit;
use std::path::{Path, PathBuf};
use std::process::Command;

/// A mark (flash and beep) every PERIOD seconds from FIRST, each LENGTH long.
const FIRST: f64 = 1.0;
const PERIOD: f64 = 2.5;
const LENGTH: f64 = 0.1;
/// One frame of the app's 30 fps preview: the most picture and sound may be apart.
pub const FRAME: f64 = 1.0 / 30.0;

/// How the source is made.
pub struct Source<'a> {
    pub name: &'a str,
    pub seconds: f64,
    /// The sound track starts this long after the picture (QuickTime / iPhone .MOV often do).
    pub late: f64,
    /// Frames come at uneven times (a 60 fps picture with frames dropped), as phones record.
    pub variable: bool,
}

/// The mark times in the source's own seconds.
pub fn marks(seconds: f64) -> Vec<f64> {
    (0..).map(|k| FIRST + k as f64 * PERIOD).take_while(|t| t + LENGTH < seconds).collect()
}

/// "1 at a mark, else 0" for ffmpeg's expressions, in a stream whose own time is `shift` s behind the file's.
fn on(shift: f64) -> String {
    format!("gte(t,{a})*lt(mod(t-{a},{PERIOD}),{LENGTH})", a = FIRST - shift)
}

/// Makes the source in `dir`: a black picture flashing white and a 1 kHz beep, both at every mark.
pub fn make(ff: &Path, dir: &Path, src: &Source) -> PathBuf {
    let file = dir.join(format!("{}.mov", src.name));
    let d = format!("{}", src.seconds);
    let rate = if src.variable { 60 } else { 30 };
    let picture = format!("color=c=black:s=160x120:r={rate}:d={d}");
    let sound = format!("aevalsrc='{}*sin(2*PI*1000*t)':s=48000:d={d}", on(src.late));
    let mut vf = format!("drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='{}'", on(0.0));
    if src.variable {
        vf += ",select='not(eq(mod(n\\,7)\\,3))*not(eq(mod(n\\,11)\\,5))'";
    }
    let late = format!("{}", src.late);
    let mut args = vec!["-f", "lavfi", "-i", &picture, "-itsoffset", &late, "-f", "lavfi", "-i", &sound];
    args.extend(["-map", "0:v", "-map", "1:a", "-vf", &vf, "-fps_mode", "passthrough"]);
    args.extend(["-c:v", "libx264", "-preset", "ultrafast", "-g", "30", "-c:a", "aac", "-shortest", file.to_str().unwrap()]);
    testkit::ffmpeg_ok(ff, &args);
    file
}

/// Where each run of `on` frames starts.
fn rising(times: impl Iterator<Item = (f64, bool)>) -> Vec<f64> {
    let mut was = false;
    times.filter_map(|(t, now)| { let edge = now && !was; was = now; edge.then_some(t) }).collect()
}

/// When each flash first shows: the time of the first bright frame of each run, as the player shows it.
pub fn flashes(ff: &Path, file: &Path) -> Vec<f64> {
    let out = Command::new(ff).args(["-hide_banner", "-i"]).arg(file).args(["-map", "0:v", "-vf", "showinfo", "-fps_mode", "passthrough", "-f", "null", "-"]).output().unwrap();
    let text = String::from_utf8_lossy(&out.stderr);
    let field = |line: &str, key: &str| -> Option<f64> {
        let at = line.find(key)? + key.len();
        line[at..].split(|c: char| c != '.' && c != '-' && !c.is_ascii_digit()).next()?.parse().ok()
    };
    rising(text.lines().filter_map(|l| Some((field(l, "pts_time:")?, field(l, "mean:[")? > 128.0))))
}

/// When each beep starts sounding, read with the app's own decode (it plays the sound where the player does).
pub fn beeps(ff: &Path, file: &Path) -> Vec<f64> {
    const RATE: usize = 8_000;
    let s = crate::audio::decode_at(ff, file, RATE).unwrap();
    // Loud means a sample above 0.3 within the last 2 ms (a sine crosses zero every 0.5 ms).
    let mut last_loud = f64::MIN;
    rising(s.iter().enumerate().map(|(k, x)| {
        let t = k as f64 / RATE as f64;
        if x.abs() > 0.3 {
            last_loud = t;
        }
        (t, t - last_loud < 0.002)
    }))
    .into_iter()
    .fold(Vec::new(), |mut runs, t| {
        // A fade at a cut can dip one beep below the bar for a moment: one beep, not two.
        if runs.last().map_or(true, |&l: &f64| t - l > PERIOD / 2.0) {
            runs.push(t);
        }
        runs
    })
}

/// Every flash has its beep within one frame, and every beep its flash. Returns the worst gap, in seconds.
pub fn assert_in_step(ff: &Path, file: &Path, what: &str) -> f64 {
    let (seen, heard) = (flashes(ff, file), beeps(ff, file));
    assert!(!seen.is_empty() && seen.len() == heard.len(), "{what}: flashes at {seen:?}, beeps at {heard:?}");
    let worst = seen.iter().zip(&heard).map(|(a, b)| (b - a).abs()).fold(0.0, f64::max);
    assert!(worst <= FRAME + 0.001, "{what}: sound {:.1} ms off the picture; flashes {seen:?}, beeps {heard:?}", worst * 1000.0);
    worst
}
