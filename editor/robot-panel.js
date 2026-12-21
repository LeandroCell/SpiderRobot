import { RobotError } from './robot-client.js';
import { createWifiPanel } from './wifi-panel.js';

/** Der Bereich „Roboter“ mit Anmeldung und Heimnetz. onLoginChange() meldet An- und Abmelden. */
export function createRobotPanel({ robot, notify, onLoginChange }) {
  const panel = document.querySelector('#robot-panel');
  const toggle = document.querySelector('#robot-toggle');
  const loginForm = document.querySelector('#login');
  const logoutButton = document.querySelector('#logout');
  const wifiPanel = createWifiPanel({ robot, showError });

  function setOpen(isOpen) {
    panel.hidden = !isOpen;
    toggle.setAttribute('aria-expanded', isOpen);
    if (isOpen && !robot.isLoggedIn) loginForm.elements.password.focus();
  }

  function showLoginState() {
    loginForm.hidden = robot.isLoggedIn;
    logoutButton.hidden = !robot.isLoggedIn;
    if (robot.isLoggedIn) wifiPanel.open();
    else wifiPanel.close();
    onLoginChange();
  }

  /** Zeigt einen Fehler aus robot-client.js. Ist die Anmeldung abgelaufen, erscheint wieder das Formular. */
  function showError(error) {
    notify(error instanceof RobotError ? error.message : 'Keine Verbindung zum Roboter. Versuche es noch einmal.');
    if (error.code === 'UNAUTHORIZED') showLoginState();
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    setOpen(false);
    toggle.focus();
  });

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { password } = loginForm.elements;
    try {
      await robot.login(password.value);
      notify('');
      showLoginState();
      panel.focus(); // das Formular mit dem Fokus ist jetzt weg
    } catch (error) {
      showError(error);
      password.focus();
    }
    password.value = '';
  });

  logoutButton.addEventListener('click', async () => {
    try {
      await robot.logout();
      notify('Abgemeldet', { isBrief: true });
    } catch (error) {
      notify(error instanceof RobotError ? error.message : 'Auf diesem Gerät abgemeldet, der Roboter war nicht erreichbar.');
    }
    showLoginState();
  });

  return { setOpen, showError, showLoginState };
}
