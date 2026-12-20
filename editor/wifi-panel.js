const POLL_INTERVAL_MS = 1000;
const MAX_POLLS = 30;
const CONNECT_ERRORS = {
  'Network not found': 'Dieses WLAN ist nicht in Reichweite. Der Roboter kann nur 2,4 GHz.',
  'Wrong password or connection rejected': 'Das Passwort stimmt nicht oder das WLAN lehnt den Roboter ab.',
  'Connection timed out': 'Das WLAN antwortet nicht. Prüfe Passwort und Entfernung.',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Der Bereich „Heimnetz“. showError bekommt Fehler, die der Nutzer sehen soll. */
export function createWifiPanel({ robot, showError }) {
  const panel = document.querySelector('#wifi');
  const form = panel.querySelector('form');
  const state = panel.querySelector('#wifi-state');
  const networkNames = panel.querySelector('#wifi-networks');
  const forget = panel.querySelector('#wifi-forget');

  function show(wifi) {
    if (wifi.connecting) state.textContent = 'Verbindung wird aufgebaut …';
    else if (wifi.connected) state.textContent = `Verbunden mit ${wifi.ssid}. Adresse: ${wifi.mdns ? wifi.host : wifi.ip}`;
    else if (wifi.lastError) state.textContent = CONNECT_ERRORS[wifi.lastError] ?? 'Die Verbindung hat nicht geklappt.';
    else if (wifi.savedSsid) state.textContent = `${wifi.savedSsid} ist gespeichert, aber gerade nicht erreichbar.`;
    else state.textContent = 'Noch kein Heimnetz eingetragen.';
    forget.hidden = !wifi.savedSsid;
  }

  // Beim Verbinden kann das WLAN des Roboters kurz ausfallen. Einzelne Fehler sind deshalb normal.
  async function waitForResult() {
    for (let i = 0; i < MAX_POLLS; i++) {
      await sleep(POLL_INTERVAL_MS);
      const wifi = await robot.getWifi().catch(() => null);
      if (wifi && !wifi.connecting) return show(wifi);
    }
    state.textContent = 'Der Roboter antwortet nicht. Verbinde dich mit deinem Heimnetz und öffne http://spider-robot.local';
  }

  async function suggestNetworks() {
    for (let i = 0; i < MAX_POLLS; i++) {
      const networks = await robot.scanWifi();
      if (networks) {
        const names = new Set(networks.map(({ ssid }) => ssid).filter(Boolean));
        networkNames.replaceChildren(...[...names].map((name) => new Option(name, name)));
        return;
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { ssid, password } = form.elements;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await robot.connectWifi(ssid.value, password.value);
      password.value = '';
      show({ connecting: true });
      await waitForResult();
    } catch (error) {
      showError(error);
    } finally {
      submit.disabled = false;
    }
  });

  forget.addEventListener('click', async () => {
    try {
      await robot.forgetWifi();
      forget.hidden = true;
      state.textContent = 'Heimnetz gelöscht. Beim nächsten Start verbindet sich der Roboter nicht mehr.';
      form.elements.ssid.focus();
    } catch (error) {
      showError(error);
    }
  });

  return {
    async open() {
      panel.hidden = false;
      try {
        show(await robot.getWifi());
        await suggestNetworks();
      } catch (error) {
        showError(error);
      }
    },
    close() {
      panel.hidden = true;
    },
  };
}
