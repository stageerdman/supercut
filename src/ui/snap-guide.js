// The snap guide: one thin accent line through the ruler, strip and track at the time a dragged cut end is attached
// to. Shown only while attached; no fade (a fading line lies about where it is). Free (⌥): no line — that absence is
// the signal. Spec: design/cut-snapping.md ("How a snap looks").
import { el } from './dom.js';

const media = (q) => () => !!globalThis.matchMedia?.(q).matches;

/**
 * @param {HTMLElement} parent  the timeline's content box
 * @param {{top:number, height:number, moreContrast?:() => boolean}} o  ruler top to track bottom, in points
 */
export function createSnapGuide(parent, { top, height, moreContrast = media('(prefers-contrast: more)') }) {
  const line = el('div', 'pointer-events-none absolute z-[5] hidden bg-accent');
  line.dataset.snapGuide = '';
  line.setAttribute('aria-hidden', 'true');
  parent.append(line);
  return {
    /** Put the line at content x `x` (points). Increase Contrast: 2 pt at 100 %, else 1 pt at 70 %. */
    show(x) {
      const strong = moreContrast();
      const w = strong ? 2 : 1;
      line.style.cssText = `left:${(x - w / 2).toFixed(2)}px;top:${top}px;height:${height}px;width:${w}px;opacity:${strong ? 1 : 0.7}`;
      line.classList.remove('hidden');
    },
    hide() { line.classList.add('hidden'); },
    get shown() { return !line.classList.contains('hidden'); },
  };
}
