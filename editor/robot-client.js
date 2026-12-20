export const SERVO_NAMES = ['R1', 'R2', 'L1', 'L2', 'R4', 'R3', 'L3', 'L4'];

const REQUEST_TIMEOUT_MS = 4000;

function isAngle(value) {
  return value === null || (Number.isInteger(value) && value >= 0 && value <= 180);
}

/** Der Roboter antwortet, aber nicht so, wie dieser Editor es erwartet. */
export class InvalidAnswerError extends Error {}

/** Einzige Stelle im Editor, die mit dem Roboter spricht. */
export function createRobotClient({ fetch }) {
  return {
    /** Soll-Winkel stehen in der Reihenfolge von SERVO_NAMES, null heißt: seit dem Start nicht bewegt. */
    async getStatus() {
      const response = await fetch('/api/status', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`Roboter antwortet mit ${response.status}`);
      const status = await response.json();
      if (status.angles?.length !== SERVO_NAMES.length || !status.angles.every(isAngle)) {
        throw new InvalidAnswerError('Status des Roboters ist ungültig');
      }
      return status;
    },
  };
}
