import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseMotion } from '../motion.js';

const templates = JSON.parse(readFileSync(new URL('../templates.json', import.meta.url)));

test('offers all 19 Sesame motions as valid motion files', () => {
  assert.deepEqual(templates.map(({ id }) => id), [
    'rest', 'stand', 'wave', 'dance', 'swim', 'point', 'pushup', 'bow', 'cute', 'freaky', 'worm', 'shake', 'shrug',
    'dead', 'crab', 'forward', 'backward', 'left', 'right',
  ]);
  for (const { motion } of templates) parseMotion(new TextEncoder().encode(JSON.stringify(motion)));
});
