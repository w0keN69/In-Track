// Today screen: today's habits grouped by routine, routine filter chips,
// player strip and daily bonus card.
// Stub from Task 2 (app shell); Task 3 fills it in.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.

export function render(_ctx) {
  const date = new Date().toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'});
  return `
    <header class="header">
      <div>
        <h1 class="title">Today</h1>
        <p class="subtitle">${date}</p>
      </div>
    </header>`;
}

export const actions = {};
