// Small, instant feedback for a tap: a short message that floats up from the tapped
// button and a short buzz. DOM helpers only, no state.

/** Short vibration on phones that support it (Android). Off when the player asked for less motion. */
export function buzz(pattern) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try { navigator.vibrate?.(pattern); } catch { /* not allowed here: no harm */ }
}

/**
 * Fetch the pop-up's font (Orbitron, @font-face in ui/styles.css) before it is
 * needed, so the very first check-off already shows it. If that fails, the
 * pop-up simply uses the system font.
 */
export function warmPopFont() {
  document.fonts?.load('800 18px Orbitron', '1% BETTER').catch(() => {});
}

/**
 * Let "1% better" rise from an element. The label is added to <body>, outside #app,
 * so a re-render can't cut it short, and it removes itself.
 */
export function floatFrom(el, text) {
  if (!el) return;
  const box = el.getBoundingClientRect();
  const label = document.createElement('div');
  label.className = 'float-reward';
  label.setAttribute('role', 'status');
  label.textContent = text;
  label.style.left = Math.max(8, box.left) + 'px';
  label.style.top = box.top + 'px';
  document.body.append(label);
  setTimeout(() => label.remove(), 1300);
}
