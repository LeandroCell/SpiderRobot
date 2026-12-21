/**
 * Laden, Abspielen und Löschen auf dem Roboter samt der Liste „Auf dem Roboter“.
 * Fehlt die Anmeldung, wartet die Aktion darauf und läuft danach von selbst weiter.
 */
export function createRobotMotions({ robot, robotLibrary, notify, robotPanel, showList, onPlaying, onDownloaded, onConflict }) {
  let entries = [];
  let waiting = null; // Aktion, die auf die Anmeldung wartet
  let isBusy = false;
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

  function waitForLogin(action) {
    robotPanel.setOpen(true);
    waiting = action;
    notify('Dafür musst du angemeldet sein. Danach geht es von selbst weiter.');
  }

  /** Führt eine Aktion aus, eine nach der anderen. Ein zweiter Klick währenddessen zählt nicht. */
  async function run(action) {
    if (!robot.isLoggedIn) return waitForLogin(action);
    if (isBusy) return;
    isBusy = true;
    try {
      await action();
    } catch (error) {
      robotPanel.showError(error);
      if (error.code === 'UNAUTHORIZED') waitForLogin(action);
    } finally {
      isBusy = false;
    }
  }

  /** Startet nur, wenn seit dem Klick niemand Stopp gedrückt hat. */
  async function start(count, play) {
    if (count !== startCount) return;
    await play();
    if (count !== startCount) await robot.stop(); // Stopp kann den Start überholt haben
    else onPlaying();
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
      const action = waiting;
      robotPanel.setOpen(false);
      run(action);
    },
    cancelWaiting() {
      if (!waiting) return;
      waiting = null;
      notify('');
    },
    cancelStart() {
      startCount++;
      waiting = null;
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
        });
        notify(`„${name ?? id}“ vom Roboter gelöscht`, { actions: restore ? [{ label: 'Rückgängig', action: undo }] : [] });
        await refresh();
      });
      if (name !== null) return remove();
      notify(`„${id}“ ist beschädigt. Das Löschen lässt sich nicht rückgängig machen.`, { actions: [{ label: 'Endgültig löschen', action: remove }] });
    },
  };
}
