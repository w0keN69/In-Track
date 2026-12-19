// Notes sheet (full height): add form and pinned-first pastel note cards.
//
// Module contract (full version at the top of ui/app.js):
//   one function per sheet, named like the sheet: (ctx) -> HTML for the sheet's
//   content only (app.js adds backdrop, panel, grab handle and close button).
//   ctx.ui.sheetData holds the data passed to openSheet(name, data).
//   actions -> {name(el, event, api)} handlers merged into the app registry.
//
// Sheet data:
//   notes  null, or {editId: note id} while that note is being edited inline
//
// Actions defined here:
//   addNote      add a note (saved to the cloud first when signed in)  <form> fields title, body
//   pinNote      pin / unpin                                           data-id
//   editNote     open the inline editor for a note                     data-id
//   cancelEdit   close the inline editor
//   saveNote     save the inline editor                                <form data-id> fields title, body
//   deleteNote   delete a note (cloud first when signed in)            data-id
//
// Note ids travel in esc()-ed data-* attributes and are compared as strings.
// Pin and edit changes persist through api.save(), which also syncs cloud notes.

import {esc, cloudErrorMessage, newId} from '../helpers.js';
import {icon} from '../icons.js';
import {formatDate, localDateKey} from '../../utils/date.js';
import {saveCloudNote, deleteCloudNote} from '../../services/cloudSync.js';

const PASTELS = 5; // note-c0 .. note-c4 in styles.css

/** Stable colour index from the note id, so a note keeps its colour when others move. */
function colorOf(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % PASTELS;
}

/** Pinned first, then newest first. The list is stored newest first, and sort is stable. */
function ordered(notes) {
  const stamp = n => (typeof n.date === 'string' ? n.date : '');
  return notes
    .map((note, index) => ({note, index}))
    .sort((a, b) =>
      (Number(!!b.note.pinned) - Number(!!a.note.pinned)) ||
      stamp(b.note).localeCompare(stamp(a.note)) ||
      a.index - b.index)
    .map(x => x.note);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function notes(ctx) {
  const list = ctx.s.data.notes || [];
  const editId = ctx.ui.sheetData && ctx.ui.sheetData.editId != null ? String(ctx.ui.sheetData.editId) : null;
  const cards = ordered(list).map(n => String(n.id) === editId ? editCard(n) : card(n)).join('');

  return `
    <div>
      <h2 class="sheet-title">Notes</h2>
      <p class="sheet-sub">Keep quick thoughts and reminders close.</p>
    </div>

    <form class="form card" data-action="addNote" autocomplete="off">
      <input class="field" id="noteTitle" name="title" placeholder="Note title" maxlength="80" aria-label="Note title">
      <textarea class="field" id="noteBody" name="body" placeholder="Write a note..." aria-label="Note text"></textarea>
      <button type="submit" class="btn primary block">Add note</button>
    </form>

    ${cards ? `<div class="notes-grid">${cards}</div>` : '<div class="card empty"><p class="empty-title">No notes yet.</p></div>'}`;
}

function card(n) {
  const pinned = !!n.pinned;
  return `
    <article class="note note-c${colorOf(n.id)}${pinned ? ' pinned' : ''}">
      <div class="note-head">
        <h3 class="note-title">${esc(n.title || 'Untitled')}</h3>
        <button type="button" class="note-pin${pinned ? ' on' : ''}" data-action="pinNote" data-id="${esc(n.id)}" aria-pressed="${pinned}">${pinned ? 'Unpin' : 'Pin'}</button>
      </div>
      ${n.body ? `<p class="note-body">${esc(n.body)}</p>` : ''}
      <div class="note-foot">
        <small>${esc(n.date ? formatDate(n.date) : '')}</small>
        <div class="note-actions">
          <button type="button" class="icon-btn small plain" data-action="editNote" data-id="${esc(n.id)}" aria-label="Edit note">${icon('edit', 18)}</button>
          <button type="button" class="icon-btn small plain danger" data-action="deleteNote" data-id="${esc(n.id)}" aria-label="Delete note">${icon('trash', 18)}</button>
        </div>
      </div>
    </article>`;
}

function editCard(n) {
  return `
    <form class="note note-edit note-c${colorOf(n.id)}" data-action="saveNote" data-id="${esc(n.id)}" autocomplete="off">
      <input class="field" id="noteEditTitle" name="title" value="${esc(n.title || '')}" placeholder="Note title" maxlength="80" aria-label="Note title">
      <textarea class="field" id="noteEditBody" name="body" placeholder="Write a note..." aria-label="Note text">${esc(n.body || '')}</textarea>
      <div class="btn-row">
        <button type="button" class="btn" data-action="cancelEdit">Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

const findNote = (data, id) => (data.notes || []).find(x => String(x.id) === String(id));

// True while a new note is being saved, so a double tap on "Add" can't save it twice.
let addingNote = false;

export const actions = {
  async addNote(el, event, api) {
    if (addingNote) return;
    const form = new FormData(el);
    const title = String(form.get('title') || '').trim();
    const body = String(form.get('body') || '').trim();
    if (!title && !body) {
      api.toast('Write something first');
      return;
    }
    const note = {id: newId('n'), title: title || 'Untitled', body, date: localDateKey(), pinned: false};
    addingNote = true;
    try {
      const auth = api.getAuth();
      if (auth) await saveCloudNote(auth, note);
      api.store.get().data.notes.unshift(note);
      api.save();
      api.render();
      api.toast('Note added');
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not save note', navigator.onLine));
    } finally {
      addingNote = false;
    }
  },

  pinNote(el, event, api) {
    const n = findNote(api.store.get().data, el.dataset.id);
    if (!n) return;
    n.pinned = !n.pinned;
    api.save();
    api.render();
  },

  editNote(el, event, api) {
    if (!findNote(api.store.get().data, el.dataset.id)) return;
    api.ui.sheetData = {editId: el.dataset.id};
    api.render();
    document.getElementById('noteEditTitle')?.focus();
  },

  cancelEdit(el, event, api) {
    api.ui.sheetData = null;
    api.render();
  },

  saveNote(el, event, api) {
    const n = findNote(api.store.get().data, el.dataset.id);
    if (n) {
      const form = new FormData(el);
      n.title = String(form.get('title') || '').trim() || 'Untitled';
      n.body = String(form.get('body') || '').trim();
      api.save();
      api.toast('Note updated');
    }
    api.ui.sheetData = null;
    api.render();
  },

  async deleteNote(el, event, api) {
    const id = el.dataset.id;
    if (!confirm('Delete this note?')) return;
    try {
      const auth = api.getAuth();
      if (auth) await deleteCloudNote(auth, id);
      const d = api.store.get().data;
      d.notes = d.notes.filter(x => String(x.id) !== String(id));
      if (api.ui.sheetData && String(api.ui.sheetData.editId) === String(id)) api.ui.sheetData = null;
      api.save();
      api.render();
      api.toast('Note deleted');
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not delete note', navigator.onLine));
    }
  }
};
