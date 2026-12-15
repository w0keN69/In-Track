// Profile screen: name, cloud account, migration, backup and reset.
// Stub from Task 2 (app shell); Task 7 fills it in.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.

export function render(_ctx) {
  return `
    <header class="header">
      <h1 class="title">Profile</h1>
    </header>`;
}

export const actions = {};
