// Full screen, in the browser and in the Windows app (where desktop/preload.cjs provides window.desktop).
export const desktop = window.desktop; let on = false, want = true; try { want = localStorage.getItem('tbm-full') !== '0'; } catch { }
const subs = new Set(), set = v => { const left = on && !v; on = v; subs.forEach(f => f(v, left && want && !desktop)); };
export const isFull = () => on;
/** f(on, escaped): escaped is true when the browser left full screen by itself (Esc), not through the game */
export const onFull = f => { subs.add(f); f(on, false); };
const request = () => { const r = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); r?.then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => { }); }; // the lock lets Esc open the pause menu without leaving full screen
/** Player's own choice; remembered. */
export function setFull(v) { if (desktop) return desktop.setFull(v); want = v; try { localStorage.setItem('tbm-full', v ? '1' : '0'); } catch { } if (v) request(); else if (document.fullscreenElement) document.exitFullscreen(); }
/** Called when a drive starts or resumes: browsers only allow full screen from a click or key press. The app opens in full screen by itself. */
export function enterFull() { if (!desktop && want && !on) request(); }
if (desktop) { desktop.onFull(set); desktop.full().then(set); } else document.addEventListener('fullscreenchange', () => set(!!document.fullscreenElement));
// F or Alt+Enter everywhere. F11 only in the app, because browsers have their own.
addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey || (e.altKey && e.code === 'Enter') || (desktop && e.code === 'F11')) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) setFull(!on); } }, true);
