import { RobotError } from './robot-client.js';
import { createWifiPanel } from './wifi-panel.js';

/**
 * Der Bereich „Roboter“ mit Anmeldung und Heimnetz. onLoginChange() meldet An- und Abmelden,
 * onClose() dass er zugeklappt wurde.
 */
export function createRobotPanel({ robot, notify, onLoginChange, onClose }) {
  const panel = document.querySelector('#robot-panel');
  const toggle = document.querySelector('#robot-toggle');
  const loginForm = document.querySelector('#login');
  const logoutButton = document.querySelector('#logout');
  const wifiPanel = createWifiPanel({ robot, showError });

  function setOpen(isOpen) {
    if (!isOpen && panel.contains(document.activeElement)) toggle.focus();
    panel.hidden = !isOpen;
    toggle.setAttribute('aria-expanded', isOpen);
    showWifi();
    if (!isOpen) onClose();
    else if (!robot.isLoggedIn) loginForm.elements.password.focus();
  }

  // Erst beim Aufklappen: Die Suche nach Netzen beschäftigt den Roboter.
  function showWifi() {
    if (robot.isLoggedIn && !panel.hidden) wifiPanel.open();
    else wifiPanel.close();
  }

  function showLoginState() {
    loginForm.hidden = robot.isLoggedIn;
    logoutButton.hidden = !robot.isLoggedIn;
    onLoginChange(); // klappt den Bereich vielleicht zu, dann muss niemand nach Netzen suchen
    showWifi();
  }

  /** Zeigt einen Fehler aus robot-client.js. Ist die Anmeldung abgelaufen, erscheint wieder das Formular. */
  function showError(error) {
    notify(error instanceof RobotError ? error.message : 'Keine Verbindung zum Roboter. Versuche es noch einmal.');
    if (error.code === 'UNAUTHORIZED') showLoginState();
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { password } = loginForm.elements;
    try {
      await robot.login(password.value);
      notify('');
      panel.focus(); // das Formular mit dem Fokus verschwindet gleich
      showLoginState();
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
