// The one updater state the toolbar pill (update.js) and Settings' Updates section (updates-section.js) both paint
// (design/updates-in-settings.md): a download started in either shows in both. Talks to Rust's updater
// (update_check / update_check_now / update_install + update://progress / update_restart).
// Tested in test/update.test.mjs and test/updates-section.test.mjs.

const KEY = 'update.installing'; // a download this app run started (survives the page reload on going Home)
const MIN_CHECKING_MS = 600; // a 50 ms flash of "Checking…" looks like nothing happened

/** @typedef {{version: string, notes: string, date?: string|null}} Update */
/** @typedef {{phase: 'none'|'checking'|'available'|'downloading'|'ready'|'restarting', update: Update|null,
 *   downloaded: number, total: number|null, lastCheck: 'none'|'up-to-date'|'failed',
 *   error: null | {step: 'download'|'restart', message: string}}} UpdaterState */

const sleepFor = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pure: a download's progress for any view. pct 0–1 when the size is known (else null); amount '42 %', '12 MB' or ''.
 * @param {{downloaded?: number, total?: number|null}} s */
export function downloadProgress(s) {
  const pct = s.total ? Math.min(1, (s.downloaded || 0) / s.total) : null;
  const amount = pct != null ? `${Math.round(pct * 100)} %` : s.downloaded ? `${Math.round(s.downloaded / 1e6)} MB` : '';
  return { pct, amount };
}

/**
 * @param {{invoke: Function, listen: Function, storage?: Storage, beforeRestart?: () => Promise<any>,
 *          onError?: (message: string, retry: () => void) => void, sleep?: (ms: number) => Promise<void>}} o
 *   onError: the banner, for failures while Settings is closed (Settings says them in place).
 */
export function createUpdater({ invoke, listen, storage, beforeRestart = async () => {}, onError = () => {}, sleep = sleepFor }) {
  /** @type {UpdaterState} */
  let s = { phase: 'none', update: null, downloaded: 0, total: null, lastCheck: 'none', error: null };
  let settingsOpen = false;
  const subscribers = new Set();
  const set = (next) => {
    s = { ...s, ...next };
    subscribers.forEach((f) => f(s));
  };

  const remember = (on) => {
    try { on ? storage?.setItem(KEY, s.update.version) : storage?.removeItem(KEY); } catch {}
  };

  const fail = (step, e, retry) => {
    const message = String(e);
    set({ error: { step, message } });
    if (!settingsOpen) onError(message, retry);
  };

  async function install() {
    if (s.phase !== 'available') return; // one download at a time (a second click while it runs does nothing)
    set({ phase: 'downloading', downloaded: 0, total: null, error: null });
    remember(true);
    try {
      await invoke('update_install');
      set({ phase: 'ready' });
    } catch (e) {
      remember(false);
      set({ phase: 'available' });
      fail('download', e, install);
    }
  }

  async function restart() {
    if (s.phase !== 'ready') return;
    set({ phase: 'restarting', error: null });
    remember(false);
    try {
      await beforeRestart();
      await invoke('update_restart');
    } catch (e) {
      set({ phase: 'ready' });
      fail('restart', e, restart);
    }
  }

  listen('update://progress', ({ payload }) => {
    if (s.phase !== 'downloading') return;
    set({ downloaded: payload?.downloaded ?? 0, total: payload?.total ?? null });
  });

  return {
    get state() { return s; },

    /** fn(state) now and on every change; returns the unsubscribe. */
    subscribe(fn) {
      subscribers.add(fn);
      fn(s);
      return () => subscribers.delete(fn);
    },

    /** The launch question, once per page: silent on errors. A download started before a reload is joined. */
    async check() {
      const update = await invoke('update_check').catch(() => null);
      if (!update?.version) return remember(false), set({ phase: 'none', update: null });
      set({ phase: 'available', update });
      let started = null;
      try { started = storage?.getItem(KEY); } catch {}
      if (started === update.version) install();
    },

    /** Settings' "Check for updates": asks the server again; only reports (the download waits for install()). */
    async checkNow() {
      if (s.phase !== 'none') return; // something is already known: the next step is the button, not a check
      set({ phase: 'checking', lastCheck: 'none' });
      const [answer] = await Promise.allSettled([invoke('update_check_now'), sleep(MIN_CHECKING_MS)]);
      if (answer.status === 'rejected') return set({ phase: 'none', lastCheck: 'failed' });
      const update = answer.value;
      if (!update?.version) return set({ phase: 'none', update: null, lastCheck: 'up-to-date' });
      set({ phase: 'available', update, lastCheck: 'none' });
    },

    install,
    restart,

    /** Settings opened or closed. Open: failures are said in place, not in the banner. Closed: the check's answer
     * (up to date / couldn't check) is forgotten; a failed download or restart stays, so its reason isn't lost. */
    settings(open) {
      settingsOpen = open;
      if (!open && s.lastCheck !== 'none') set({ lastCheck: 'none' });
    },
  };
}
