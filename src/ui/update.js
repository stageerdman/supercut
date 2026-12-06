// The "Update available" pill in the toolbar (design/update-prompt.md). Hidden unless there is a new version; one
// click downloads it in the background, the next saves and restarts. Never a dialog, never in the way.
// Paints the shared updater state (updater.js). Tested in test/update.test.mjs.

/** Pure: what the pill shows for a state. null = hidden (also while Settings checks).
 * @param {{phase: string, update?: {version:string, notes:string}, downloaded?: number, total?: number|null}} s
 * @returns {null | {glyph: string, label: string, notes: string, pct: number|null, busy: boolean, title: string}} */
export function updateView(s) {
  const u = s.update;
  if (!u || s.phase === 'none') return null;
  const notes = (u.notes || '').trim().split('\n')[0];
  switch (s.phase) {
    case 'available':
      return { glyph: '↓', label: `Update to ${u.version}`, notes, pct: null, busy: false,
        title: notes ? `Magic Cut ${u.version}: ${u.notes.trim()}` : `Download Magic Cut ${u.version}` };
    case 'downloading': {
      const pct = s.total ? Math.min(1, (s.downloaded || 0) / s.total) : null;
      const amount = pct != null ? `${Math.round(pct * 100)} %` : s.downloaded ? `${Math.round(s.downloaded / 1e6)} MB` : '';
      return { glyph: '', label: `Updating…${amount ? ` ${amount}` : ''}`, notes: '', pct, busy: true,
        title: `Downloading Magic Cut ${u.version}. Keep working.` };
    }
    case 'ready':
      return { glyph: '↻', label: 'Restart to update', notes: '', pct: null, busy: false,
        title: `Saves your project and opens Magic Cut ${u.version}` };
    case 'restarting':
      return { glyph: '', label: 'Restarting…', notes: '', pct: null, busy: true, title: '' };
  }
  return null;
}

/**
 * The live pill: one view of the shared updater (updater.js).
 * @param {{button: HTMLElement, glyph: HTMLElement, label: HTMLElement, notes: HTMLElement, track: HTMLElement, bar: HTMLElement}} els
 * @param {ReturnType<import('./updater.js').createUpdater>} updater
 */
export function createUpdatePill(els, updater) {
  function paint(s) {
    const v = updateView(s);
    els.button.classList.toggle('hidden', !v);
    els.button.classList.toggle('flex', !!v);
    if (!v) return;
    els.glyph.textContent = v.glyph;
    els.glyph.classList.toggle('hidden', !v.glyph);
    els.label.textContent = v.label;
    els.notes.textContent = v.notes;
    els.notes.classList.toggle('hidden', !v.notes);
    els.track.classList.toggle('hidden', v.pct == null);
    els.bar.style.width = `${(v.pct ?? 0) * 100}%`;
    els.track.setAttribute('aria-valuenow', String(Math.round((v.pct ?? 0) * 100)));
    els.button.title = v.title;
    els.button.setAttribute('aria-disabled', String(v.busy));
  }

  els.button.onclick = () => {
    if (updater.state.phase === 'available') updater.install();
    else if (updater.state.phase === 'ready') updater.restart();
  };
  updater.subscribe(paint);
}
