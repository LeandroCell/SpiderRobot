/**
 * Laden, Abspielen und Löschen auf dem Roboter samt der Liste „Auf dem Roboter“.
 * Fehlt die Anmeldung, wartet die Aktion darauf und läuft danach von selbst weiter.
 */
export function createRobotMotions({ robot, robotLibrary, notify, robotPanel, stopRobot, showList, onPlaying, onDownloaded, onConflict }) {
  let entries = [];
  let waiting = null; // { action, options }, wartet auf die Anmeldung
  let running = null; // Promise der laufenden Aktion
  let startCount = 0; // Stopp erhöht die Zahl, damit ein gerade laufender Start nicht mehr gilt

  async function refresh() {
    if (!robot.isLoggedIn) {
      entries = [];
      return showList(entries, 'Nach dem Anmelden siehst du hier die gespeicherten Bewegungen.');
    }
    try {
      entries = await robot.listMotions();
      entries.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'de'));
      showList(entries, entries.length > 0 ? '' : 'Noch keine eigene Bewegung.');
    } catch (error) {
      entries = [];
      if (error.code === 'UNAUTHORIZED') robotPanel.showLoginState();
      else showList(entries, error.code ? `${error.message}.` : 'Die Liste ist gerade nicht erreichbar.');
    }
  }

  function waitForLogin(action, options) {
    robotPanel.setOpen(true);
    if (!waiting?.options.offerAgain) waiting = { action, options };
    notify('Dafür musst du angemeldet sein. Danach geht es von selbst weiter.');
  }

  /**
   * Führt eine Aktion aus, eine nach der anderen. Ein zweiter Klick währenddessen zählt nicht, und Stopp verwirft
   * sie. Mit offerAgain(grund) geht sie dagegen nie verloren: Sie wartet, und klappt sie nicht, bietet offerAgain sie neu an.
   */
  async function run(action, options = {}) {
    const { offerAgain } = options;
    if (!robot.isLoggedIn) return waitForLogin(action, options);
    if (running && !offerAgain) return;
    while (running) await running;
    running = perform(action, options);
    await running;
  }

  async function perform(action, options) {
    const count = startCount;
    try {
      await action();
    } catch (error) {
      robotPanel.showError(error);
      const isWanted = options.offerAgain || count === startCount;
      if (error.code === 'UNAUTHORIZED' && isWanted) waitForLogin(action, options);
      else options.offerAgain?.(error.code ? `${error.message}.` : 'Keine Verbindung zum Roboter.');
    } finally {
      running = null;
    }
  }

  /** Startet nur, wenn seit dem Klick niemand Stopp gedrückt hat. */
  async function start(count, play) {
    if (count !== startCount) return;
    let failure;
    try {
      await play();
    } catch (error) {
      failure = error;
    }
    // Stopp kann den Start überholt haben. Ohne Antwort weiß niemand, ob der Start noch ankam.
    if (count !== startCount) {
      await stopRobot();
      if (failure?.code === 'UNAUTHORIZED') robotPanel.showLoginState();
      return;
    }
    if (failure) throw failure;
    onPlaying();
  }

  const upload = (id, options, afterwards) => run(async () => {
    const count = startCount;
    if (!await robotLibrary.upload(id, options)) {
      return onConflict(id, () => upload(id, { replace: true }, afterwards), (copyId) => upload(copyId, {}, afterwards));
    }
    await afterwards(count);
    await refresh();
  });

  return {
    refresh,
    loginChanged() {
      refresh();
      if (!robot.isLoggedIn || !waiting) return;
      const { action, options } = waiting;
      waiting = null;
      robotPanel.setOpen(false);
      run(action, options);
    },
    cancelWaiting() {
      if (!waiting) return;
      const { offerAgain } = waiting.options;
      waiting = null;
      notify('');
      offerAgain?.('Nicht angemeldet.');
    },
    cancelStart() {
      startCount++;
      if (!waiting?.options.offerAgain) waiting = null;
    },
    getName: (id) => entries.find((entry) => entry.id === id)?.name,
    load: (id) => upload(id, {}, () => notify('Auf den Roboter geladen', { isBrief: true })),
    uploadAndPlay: (id) => upload(id, {}, (count) => start(count, () => robot.playMotion(id))),
    play: (id) => run(() => start(startCount, () => robot.playMotion(id))),
    playCommand: (command) => run(() => start(startCount, () => robot.playCommand(command))),
    open: (id) => run(async () => onDownloaded(await robotLibrary.download(id))),
    remove({ id, name }) {
      const remove = () => run(async () => {
        const restore = await robotLibrary.remove(id);
        const undo = () => run(async () => {
          await restore();
          await refresh();
        }, { offerAgain: (reason) => offerUndo(`${reason} „${name}“ ist noch gelöscht.`) });
        const offerUndo = (text) => notify(text, { actions: restore ? [{ label: 'Rückgängig', action: undo }] : [] });
        offerUndo(`„${name ?? id}“ vom Roboter gelöscht`);
        await refresh();
      });
      if (name !== null) return remove();
      notify(`„${id}“ ist beschädigt. Das Löschen lässt sich nicht rückgängig machen.`, { actions: [{ label: 'Endgültig löschen', action: remove }] });
    },
  };
}
