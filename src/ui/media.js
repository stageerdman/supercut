/** The file a part sounds like: the video with its swapped sound, else the video (Part::media() in Rust). */
export const mediaOf = (p) => p?.swap?.media ?? p?.path;

/** The file the player shows: the swapped media, else the light editing copy once made (proxy/), else the video.
 * Same clock as the source, so every time and cut means the same in either. */
export const playOf = (p) => p?.swap?.media ?? p?.proxy ?? p?.path;
