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
  } finally {
    h.stop();
  }
});

// ---- Direct Windows calls through koffi ----
import koffi from 'koffi';
import { WIN_PROTOTYPES, loadWinApi, processName } from '../../desktop/foreground.js';

test('every Windows call prototype parses with koffi', () => {
  for (const proto of Object.values(WIN_PROTOTYPES).flat()) assert.doesNotThrow(() => koffi.proto(proto), proto);
});

test('process names match what PowerShell reports', () => {
  assert.equal(processName('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'), 'chrome');
  assert.equal(processName('C:\\Windows\\System32\\NOTEPAD.EXE'), 'NOTEPAD');
  assert.equal(processName(''), '');
});

// A stand-in for user32 and kernel32 that behaves like the real calls, including the output arguments.
function fakeWindows({
  hwnd = 0x1a2b,
  pid = 4242,
  exe = 'C:\\Apps\\Outlook\\OUTLOOK.EXE',
  title = 'Inbox - Outlook\r\n',
  openFails = false,
} = {}) {
  const calls = [];
  const utf16 = (s, buf) => {
    buf.write(s, 'utf16le');
    return s.length;
  };
  const impl = {
    GetForegroundWindow: () => hwnd,
    GetWindowThreadProcessId: (h, out) => {
      calls.push(['tid', h]);
      out[0] = pid;
      return 1;
    },
    GetWindowTextW: (h, buf, max) => Math.min(utf16(title, buf), max),
    SetForegroundWindow: (h) => {
      calls.push(['focus', h]);
      return 1;
    },
    OpenProcess: (access, inherit, p) => {
      calls.push(['open', access, p]);
      return openFails ? 0 : 77;
    },
    QueryFullProcessImageNameW: (proc, flags, buf, size) => {
      size[0] = utf16(exe, buf);
      return 1;
    },
    CloseHandle: (h) => {
      calls.push(['close', h]);
      return 1;
    },
  };
  const koffi = { load: () => ({ func: (proto) => impl[proto.match(/__stdcall (\w+)\(/)[1]] }) };
  return { koffi, calls };
}

test('reads the front window, its app and title, and closes the process handle', () => {
  const { koffi, calls } = fakeWindows();
  const api = loadWinApi(koffi);
  assert.deepEqual(api.fg(), { id: String(0x1a2b), name: 'OUTLOOK', title: 'Inbox - Outlook  ' });
  assert.deepEqual(
    calls.find((c) => c[0] === 'open'),
    ['open', 0x1000, 4242],
  );
  assert.deepEqual(
    calls.find((c) => c[0] === 'close'),
    ['close', 77],
  );
});

test('no front window, or a process that cannot be opened, gives empty answers', () => {
  assert.deepEqual(loadWinApi(fakeWindows({ hwnd: 0 }).koffi).fg(), { id: '', name: '', title: '' });
  const { koffi, calls } = fakeWindows({ openFails: true });
  assert.equal(loadWinApi(koffi).fg().name, '');
  assert.equal(
    calls.some((c) => c[0] === 'close'),
    false,
  );
});

test('focus passes the window handle back as a number and ignores anything else', () => {
  const { koffi, calls } = fakeWindows();
  const api = loadWinApi(koffi);
  api.focus('6699');
  api.focus('');
  api.focus('abc');
  api.focus('99999999999999999999');
  assert.deepEqual(
    calls.filter((c) => c[0] === 'focus'),
    [['focus', 6699]],
  );
});
