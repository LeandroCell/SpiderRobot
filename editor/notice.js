const BRIEF_MS = 4000;

/**
 * Meldungen an den Nutzer. Sie bleiben stehen, bis die nächste kommt oder man sie schließt.
 * notify(text, { label, action }) zeigt dazu einen Knopf, etwa „Rückgängig“. Mit { isBrief: true }
 * verschwindet sie von selbst, gedacht für Bestätigungen, die man nicht lesen muss.
 */
export function createNotice() {
  const message = document.querySelector('#message');
  const button = document.querySelector('#notice-action');
  const close = document.querySelector('#notice-close');
  let action = null;
  let timer;

  function notify(text, { label = '', action: nextAction = null, isBrief = false } = {}) {
    clearTimeout(timer);
    if (isBrief) timer = setTimeout(notify, BRIEF_MS, '');
    message.textContent = text;
    action = nextAction;
    button.textContent = label;
    button.hidden = !label;
    close.hidden = !text;
  }

  button.addEventListener('click', () => {
    const run = action;
    notify('');
    run();
  });
  close.addEventListener('click', () => notify(''));
  return notify;
}
