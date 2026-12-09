import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { integrityOk, readLocalBackupConfig, runLocalBackup, runScheduledBackups, selectLocalToDelete } from './sqliteBackup.ts';

function makeDb(dir: string): string {
  const file = path.join(dir, 'src.db');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t (v) VALUES (\'a\'), (\'b\');');
  db.close();
  return file;
}

test('readLocalBackupConfig: off without dir, defaults keep=7, parses gzip', () => {
  assert.equal(readLocalBackupConfig({}), null);
  assert.equal(readLocalBackupConfig({ LOCAL_BACKUP_DIR: '  ' }), null);
  assert.deepEqual(readLocalBackupConfig({ LOCAL_BACKUP_DIR: 'data/backups' }), { dir: 'data/backups', keep: 7, gzip: false });
  assert.deepEqual(readLocalBackupConfig({ LOCAL_BACKUP_DIR: 'x', LOCAL_BACKUP_KEEP: '3', LOCAL_BACKUP_GZIP: '1' }), { dir: 'x', keep: 3, gzip: true });
  assert.equal(readLocalBackupConfig({ LOCAL_BACKUP_DIR: 'x', LOCAL_BACKUP_KEEP: '0' })?.keep, 7);
});

test('selectLocalToDelete keeps newest and ignores unrelated files', () => {
  const names = ['market-20250101-0000.db', 'market-20250103-0000.db.gz', 'market-20250102-0000.db', 'notes.txt', '.tmp-1-market-x.db'];
  assert.deepEqual(selectLocalToDelete(names, 2), ['market-20250101-0000.db']);
  assert.deepEqual(selectLocalToDelete(names, 10), []);
});

test('runLocalBackup writes verified snapshot and rotates', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'local-bk-'));
  try {
    const src = makeDb(root);
    const dir = path.join(root, 'bk');
    for (let i = 1; i <= 4; i++) {
      runLocalBackup({ dbFile: src, dir, keep: 2, now: new Date(Date.UTC(2025, 0, i, 3, 0)) });
    }
    const files = readdirSync(dir).sort();
    assert.deepEqual(files, ['market-20250103-0300.db', 'market-20250104-0300.db']);
    const snap = path.join(dir, files[1]);
    assert.equal(integrityOk(snap), true);
    const db = new DatabaseSync(snap, { readOnly: true });
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM t').get() as { c: number }).c, 2);
    db.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('runLocalBackup gzip option produces restorable .db.gz', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'local-bk-'));
  try {
    const src = makeDb(root);
    const dir = path.join(root, 'bk');
    const r = runLocalBackup({ dbFile: src, dir, keep: 7, gzip: true, now: new Date(Date.UTC(2025, 0, 1, 3, 0)) });
    assert.equal(r.name, 'market-20250101-0300.db.gz');
    assert.deepEqual(readdirSync(dir), [r.name]);
    const out = path.join(root, 'restored.db');
    writeFileSync(out, gunzipSync(readFileSync(path.join(dir, r.name))));
    assert.equal(integrityOk(out), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('runLocalBackup throws on missing source and leaves no temp files', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'local-bk-'));
  try {
    assert.throws(() => runLocalBackup({ dbFile: path.join(root, 'nope.db'), dir: path.join(root, 'bk'), keep: 7 }), /does not exist/);
    // corrupt source: snapshot must fail and not leave a backup behind
    const bad = path.join(root, 'bad.db');
    writeFileSync(bad, 'not a sqlite file at all, just text');
    const dir = path.join(root, 'bk2');
    assert.throws(() => runLocalBackup({ dbFile: bad, dir, keep: 7 }));
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('runScheduledBackups runs local backup from env and is a no-op when nothing configured', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'local-bk-'));
  try {
    const src = makeDb(root);
    const dir = path.join(root, 'bk');
    await runScheduledBackups({ MARKET_DB_PATH: src });
    assert.equal(readdirSync(root).includes('bk'), false);
    await runScheduledBackups({ MARKET_DB_PATH: src, LOCAL_BACKUP_DIR: dir });
    assert.equal(readdirSync(dir).length, 1);
    await assert.rejects(runScheduledBackups({ MARKET_DB_PATH: path.join(root, 'missing.db'), LOCAL_BACKUP_DIR: dir }), /does not exist/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
