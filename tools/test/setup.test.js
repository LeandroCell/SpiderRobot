import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { createSecretsHeader } from '../setup.mjs';

function passwords(header) {
  return [...header.matchAll(/#define \w+_PASSWORD "([^"]*)"/g)].map((match) => match[1]);
}

test('creates two different passwords that are long enough for WPA2', () => {
  const [accessPoint, robot] = passwords(createSecretsHeader());
  assert.match(accessPoint, /^[a-z2-9]{16}$/);
  assert.match(robot, /^[a-z2-9]{16}$/);
  assert.notEqual(accessPoint, robot);
});

test('creates new passwords on every call', () => {
  assert.notDeepEqual(passwords(createSecretsHeader()), passwords(createSecretsHeader()));
});

test('secrets.h is ignored by git and not tracked', () => {
  const file = 'firmware/spider-robot/secrets.h';
  assert.equal(execFileSync('git', ['check-ignore', file], { encoding: 'utf8' }).trim(), file);
  assert.equal(execFileSync('git', ['ls-files', '*secrets.h'], { encoding: 'utf8' }), '');
});
