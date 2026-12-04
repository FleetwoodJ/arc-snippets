import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupToFolder, KEEP } from '../../desktop/backup.js';

test('daily backups: one a day, the last 14 kept, and nothing else in the folder touched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arc-backup-test-'));
  try {
    writeFileSync(join(dir, 'Notes.txt'), 'mine');
    writeFileSync(join(dir, 'Arc Snippets backup notes.json'), 'not a dated copy');
    const lib = { snippets: [{ id: 's1', name: 'Demo', content: 'Hello' }] };
    for (let d = 1; d <= 20; d++) backupToFolder(dir, lib, { now: new Date(2026, 10, d, 9) });
    const copies = readdirSync(dir)
      .filter((n) => /^Arc Snippets backup \d/.test(n))
      .sort();
    assert.equal(copies.length, KEEP);
    assert.equal(copies[0], 'Arc Snippets backup 2026-11-07.json');
    assert.equal(copies.at(-1), 'Arc Snippets backup 2026-11-20.json');
    assert.ok(readdirSync(dir).includes('Notes.txt') && readdirSync(dir).includes('Arc Snippets backup notes.json'));
    assert.deepEqual(JSON.parse(readFileSync(join(dir, copies.at(-1)), 'utf8')), lib);

    const again = backupToFolder(dir, { changed: true }, { now: new Date(2026, 10, 20, 17) });
    assert.equal(again.skipped, 'done today');
    backupToFolder(dir, { changed: true }, { now: new Date(2026, 10, 20, 17), force: true });
    assert.deepEqual(JSON.parse(readFileSync(join(dir, copies.at(-1)), 'utf8')), { changed: true });

    assert.equal(backupToFolder('', lib).skipped, 'off');
    assert.throws(() => backupToFolder(join(dir, 'missing'), lib), /not there/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
