// The pictures reuse the loop video's render tools (Playwright, ffmpeg-static, sharp-free): one `npm install` in
// marketing/loop-video/render is all they need.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../loop-video/render/package.json', import.meta.url));
export const { chromium } = require('playwright');
export const ffmpeg = require('ffmpeg-static');
