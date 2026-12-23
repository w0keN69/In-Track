// Small, instant feedback for a tap: a message that floats up from the tapped
// button and a short buzz. DOM helpers only, no state.

/** Short vibration on phones that support it (Android). Off when the player asked for less motion. */
export function buzz(pattern) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try { navigator.vibrate?.(pattern); } catch { /* not allowed here: no harm */ }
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
  setTimeout(() => label.remove(), 1100);
}
