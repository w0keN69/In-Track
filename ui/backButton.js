// The phone's Back button closes an open sheet instead of leaving the app.
//
// While a sheet is open the browser history holds one extra entry. Back removes
// that entry, which closes the sheet. Closing the sheet any other way removes the
// entry too, so the next Back leaves the app as usual.

const MARK = 'inTrackSheet';

let entry = false;     // our extra entry is in the history
let removing = false;  // history.back() was called by us and has not finished
let isOpen = () => false;

const add = () => {
  entry = true;
  history.pushState({[MARK]: true}, '');
};

const remove = () => {
  entry = false;
  removing = true;
  history.back();
};

/** `sheetIsOpen()` says whether a sheet is showing; `close()` closes it. Call once at startup. */
export function watchBackButton(sheetIsOpen, close) {
  isOpen = sheetIsOpen;
  history.scrollRestoration = 'manual'; // closing a sheet must not move the page
  entry = !!history.state?.[MARK];       // the page was reloaded while a sheet was open
  addEventListener('popstate', () => {
    if (removing) removing = false;
    else {
      entry = false;
      if (isOpen()) close();
    }
    followSheet(); // a sheet may have been opened meanwhile
  });
}

/** Call after a sheet was opened or closed. */
export function followSheet() {
  if (removing || isOpen() === entry) return;
  if (entry) remove();
  else add();
}
