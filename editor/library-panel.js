const BIN = 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13';
const PLAY = 'M8 5v14l11-7z';

function createButton(text, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  return button;
}

function createIconButton(label, path) {
  const button = createButton('', 'plain icon');
  button.ariaLabel = label;
  button.title = label;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  button.append(svg);
  return button;
}

/** Zeichnet eine Liste neu, ohne dass der Tastaturfokus verloren geht. */
function replaceRows(list, rows) {
  const focusedIndex = [...list.children].findIndex((row) => row.contains(document.activeElement));
  list.replaceChildren(...rows);
  if (focusedIndex >= 0) (rows[Math.min(focusedIndex, rows.length - 1)] ?? list.parentElement).querySelector('button')?.focus({ preventScroll: true });
}

/** Die Listen links. Einträge sind { id, name }, name ist null bei beschädigten. */
export function createLibraryPanel({ onOpenOwn, onRemoveOwn, onOpenTemplate, onOpenRobot, onPlayRobot, onRemoveRobot }) {
  const ownList = document.querySelector('#own-motions');
  const templateList = document.querySelector('#templates');

  function createRow({ id, name }, isOpen, onOpen) {
    const row = document.createElement('li');
    const open = createButton(name ?? `${id} (beschädigt)`, 'plain');
    open.disabled = name === null;
    if (isOpen) open.setAttribute('aria-current', 'true');
    open.addEventListener('click', () => onOpen(id));
    row.append(open);
    return row;
  }

  function addIconButton(row, label, path, action) {
    const button = createIconButton(label, path);
    button.addEventListener('click', action);
    row.append(button);
  }

  return {
    showOwn(entries, openId) {
      document.querySelector('#own-empty').hidden = entries.length > 0;
      replaceRows(ownList, entries.map((entry) => {
        const row = createRow(entry, entry.id === openId, onOpenOwn);
        addIconButton(row, `${entry.name ?? entry.id} löschen`, BIN, () => onRemoveOwn(entry.id));
        return row;
      }));
    },
    /** hint erklärt, warum die Liste leer ist. */
    showRobot(entries, hint) {
      document.querySelector('#robot-motions-hint').textContent = hint;
      replaceRows(document.querySelector('#robot-motions'), entries.map((entry) => {
        const row = createRow(entry, false, onOpenRobot);
        const title = entry.name ?? entry.id;
        if (entry.name !== null) addIconButton(row, `${title} auf dem Roboter abspielen`, PLAY, () => onPlayRobot(entry.id));
        addIconButton(row, `${title} vom Roboter löschen`, BIN, () => onRemoveRobot(entry));
        return row;
      }));
    },
    showTemplates(entries, openId) {
      replaceRows(templateList, entries.map((entry) => createRow(entry, entry.id === openId, onOpenTemplate)));
    },
  };
}
