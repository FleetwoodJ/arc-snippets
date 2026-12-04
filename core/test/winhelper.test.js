import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WinHelper } from '../../desktop/foreground.js';

// Stands in for the PowerShell helper: answers request 1 late, everything else at once.
const FAKE = `
const rl = require('node:readline').createInterface({ input: process.stdin });
rl.on('line', (l) => {
  const [id, cmd, arg] = l.split(' ');
  const answer = cmd === 'fg' ? id + '|' + (100 + Number(id)) + '|app' + id + '|Title ' + id : id + '|ok';
  setTimeout(() => process.stdout.write(answer + '\\n'), id === '1' ? 300 : 0);
});`;
const launch = () => spawn(process.execPath, ['-e', FAKE], { stdio: ['pipe', 'pipe', 'ignore'] });

test('a late answer is dropped, not handed to the next request', async () => {
  const h = new WinHelper(launch);
  try {
    assert.equal(await h.ask('fg', 100), '');
    assert.equal(await h.ask('fg', 1000), '102|app2|Title 2');
    await new Promise((r) => setTimeout(r, 300)); // the late answer to request 1 arrives now
    assert.equal(await h.ask('focus 102', 1000), 'ok');
  } finally { h.stop(); }
});
