const BRIEF_MS = 4000;

/**
 * Meldungen an den Nutzer. Sie bleiben stehen, bis die nächste kommt oder man sie schließt.
 * notify(text, { actions: [{ label, action }] }) zeigt dazu Knöpfe, etwa „Rückgängig“. Mit { isBrief: true }
 * verschwindet sie von selbst, gedacht für Bestätigungen, die man nicht lesen muss.
 */
export function createNotice() {
  const message = document.querySelector('#message');
  const buttons = document.querySelector('#notice-actions');
  const close = document.querySelector('#notice-close');
  let timer;

  function createButton({ label, action }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.textContent = label;
    button.addEventListener('click', () => {
      notify('');
      action();
    });
    return button;
  }

  function notify(text, { actions = [], isBrief = false } = {}) {
    clearTimeout(timer);
    if (isBrief) timer = setTimeout(notify, BRIEF_MS, '');
    message.textContent = text;
    buttons.replaceChildren(...actions.map(createButton));
    close.hidden = !text;
  }

  close.addEventListener('click', () => notify(''));
  return notify;
}
