// On-screen keyboard handling for phones.
//
// iPhones and Android Chrome slide the keyboard over the page without telling
// the page layout, so a bottom sheet would keep its lower half (and often the
// field being typed in) hidden behind the keys. This module measures the
// covered part and hands it to the stylesheet as --kb; .sheet then sits on top
// of the keyboard. Browsers without visualViewport simply keep --kb at 0px.

const MIN_KEYBOARD = 120;   // px: smaller changes are the browser's own bars sliding in and out

/** Height in px that the keyboard covers at the bottom of the page. 0 when closed or zoomed in. */
export function keyboardInset({pageHeight, height, offsetTop = 0, scale = 1}) {
  if (scale > 1.01) return 0;                                 // pinch zoom shrinks the visible area too
  if (pageHeight - height < MIN_KEYBOARD) return 0;
  return Math.max(0, Math.round(pageHeight - height - offsetTop));
}

/** Start following the keyboard. Called once by app.js at start-up. */
export function watchKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  let covered = 0;
  const update = () => {
    const now = keyboardInset({
      pageHeight: window.innerHeight, height: view.height, offsetTop: view.offsetTop, scale: view.scale
    });
    if (now === covered) return;
    const opened = !covered && now > 0;
    covered = now;
    document.documentElement.style.setProperty('--kb', now + 'px');
    // The sheet just got shorter: bring the field being typed in back into view.
    const field = document.activeElement;
    if (opened && field && field.closest('.sheet')) field.scrollIntoView({block: 'center'});
  };
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
}
