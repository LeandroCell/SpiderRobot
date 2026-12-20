import { randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// Ohne leicht verwechselbare Zeichen (i, l, o, 0, 1), weil man sie am Handy abtippt.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const SECRETS_FILE = new URL('../firmware/spider-robot/secrets.h', import.meta.url);

function createPassword() {
  return Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

export function createSecretsHeader() {
  return `#pragma once

// Erzeugt von "npm run setup". Niemals committen.
#define AP_PASSWORD "${createPassword()}"     // WLAN des Roboters
#define ROBOT_PASSWORD "${createPassword()}"  // Anmeldung im Editor
`;
}

if (import.meta.main) {
  try {
    writeFileSync(SECRETS_FILE, createSecretsHeader(), { flag: 'wx' });
    console.log('Passwörter erzeugt: firmware/spider-robot/secrets.h');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log('secrets.h gibt es schon, nichts geändert.');
  }
}
