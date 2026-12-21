import { uniqueName } from './library.js';
import { parseMotion } from './motion.js';
import { RobotError } from './robot-client.js';

/** Vergleicht den Inhalt, egal in welcher Reihenfolge die Felder in der Datei stehen. */
export function isSameMotion(a, b) {
  const [first, second] = [a, b].map((motion) => motion &&
    JSON.stringify([motion.name, motion.repeat, motion.poses.map(({ angles, durationMs, face }) => [angles, durationMs, face])]));
  return first === second;
}

/**
 * Gleicht die Bewegungen im Browser mit denen auf dem Roboter ab. Mehrere Geräte nutzen denselben Roboter.
 * Deshalb merkt sich die Bibliothek je Bewegung, welche Fassung sie zuletzt dort gesehen hat.
 * getMotion(id) liefert den neuesten Stand, auch wenn der Browser ihn nicht speichern konnte.
 */
export function createRobotLibrary({ robot, library, getMotion = library.get }) {
  /** Liefert null, wenn es die Bewegung nicht gibt, und undefined, wenn die Datei beschädigt ist. */
  async function read(id) {
    let content;
    try {
      content = await robot.getMotion(id);
    } catch (error) {
      if (error.code === 'NOT_FOUND') return null;
      if (error.code === 'UNREADABLE') return undefined;
      throw error;
    }
    try {
      return parseMotion(new TextEncoder().encode(JSON.stringify(content)));
    } catch {
      return undefined;
    }
  }

  return {
    /** Lädt eine Bewegung hoch. Liefert false, wenn dort eine fremde Fassung liegt und replace fehlt. */
    async upload(id, { replace = false } = {}) {
      const motion = getMotion(id);
      if (!motion) throw new RobotError('NOT_FOUND', 'Die Bewegung gibt es in diesem Browser nicht mehr');
      const onRobot = await read(id);
      if (onRobot && !replace && !isSameMotion(onRobot, motion) && !isSameMotion(onRobot, library.getRobotVersion(id))) return false;
      if (!isSameMotion(onRobot, motion)) await robot.saveMotion(id, motion);
      library.setRobotVersion(id, motion);
      return true;
    },
    /** Holt eine Bewegung in den Browser. Liefert ihre Kennung, eine neue, wenn sonst Änderungen hier verloren gingen. */
    async download(id) {
      const onRobot = await read(id);
      if (!onRobot) throw new RobotError('UNREADABLE', onRobot === null ? 'Die Bewegung gibt es auf dem Roboter nicht mehr' : 'Die Datei auf dem Roboter ist beschädigt');
      const local = getMotion(id);
      try {
        if (local && !isSameMotion(local, onRobot) && !isSameMotion(local, library.getRobotVersion(id))) {
          return library.add({ ...onRobot, name: uniqueName(onRobot.name, library.list().map(({ name }) => name)) });
        }
        library.save(id, onRobot);
      } catch {
        throw new RobotError('BROWSER_FULL', 'Dieser Browser kann keine weitere Bewegung speichern');
      }
      library.setRobotVersion(id, onRobot);
      return id;
    },
    /** Liefert eine Funktion, die das Löschen zurücknimmt, oder null bei einer beschädigten Datei. */
    async remove(id) {
      const onRobot = await read(id);
      await robot.removeMotion(id);
      return onRobot ? () => robot.saveMotion(id, onRobot) : null;
    },
  };
}
