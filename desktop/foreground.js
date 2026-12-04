// Which app is in front, and putting it back in front after a popup.
// Windows: direct calls into user32 and kernel32 through koffi, in this process, with no helper.
//   If koffi cannot load, a long-lived PowerShell helper makes the same calls instead.
// macOS: a short JXA call to NSWorkspace, only when a shortcut has matched.
import { spawn, execFile } from 'node:child_process';
import { win32 as winPath } from 'node:path';

const BROWSERS =
  /^(chrome|msedge|brave|vivaldi|opera|arc|chromium|google chrome|microsoft edge|com\.google\.chrome|com\.microsoft\.edgemac|com\.brave\.browser|com\.vivaldi\.vivaldi|com\.operasoftware\.opera|company\.thebrowser\.browser)/i;

const PS_SCRIPT = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class ArcW {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($l -eq $null) { break }
  $parts = $l.Split(' ')
  $id = $parts[0]
  if ($parts[1] -eq 'fg') {
    $h = [ArcW]::GetForegroundWindow(); $p = 0; [void][ArcW]::GetWindowThreadProcessId($h, [ref]$p); $n = ''
    try { $n = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch {}
    $sb = New-Object System.Text.StringBuilder 512; [void][ArcW]::GetWindowText($h, $sb, 512)
    $t = $sb.ToString() -replace '[\r\n|]', ' '
    [Console]::Out.WriteLine("$id|$($h.ToInt64())|$n|$t")
  } elseif ($parts[1] -eq 'focus') {
    [void][ArcW]::SetForegroundWindow([IntPtr][long]$parts[2]); [Console]::Out.WriteLine("$id|ok")
  }
}`;

// The Windows calls, as C prototypes. Window and process handles are passed as plain numbers, and
// Win32 BOOL is a 4-byte int, so it is declared as int rather than C's 1-byte bool.
export const WIN_PROTOTYPES = {
  user32: [
    'intptr_t __stdcall GetForegroundWindow()',
    'uint32_t __stdcall GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32_t *lpdwProcessId)',
    'int __stdcall GetWindowTextW(intptr_t hWnd, _Out_ uint8_t *lpString, int nMaxCount)',
    'int __stdcall SetForegroundWindow(intptr_t hWnd)',
  ],
  kernel32: [
    'intptr_t __stdcall OpenProcess(uint32_t dwDesiredAccess, int bInheritHandle, uint32_t dwProcessId)',
    'int __stdcall QueryFullProcessImageNameW(intptr_t hProcess, uint32_t dwFlags, _Out_ uint8_t *lpExeName, _Inout_ uint32_t *lpdwSize)',
    'int __stdcall CloseHandle(intptr_t hObject)',
  ],
};
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

/** Process name as Windows Task Manager and PowerShell show it: C:\...\chrome.exe becomes chrome. */
export const processName = (path) => winPath.basename(String(path || '')).replace(/\.exe$/i, '');

/** Binds the Windows calls with koffi. Throws if any of them cannot be bound. */
export function loadWinApi(koffi) {
  const fn = {};
  for (const [dll, protos] of Object.entries(WIN_PROTOTYPES)) {
    const lib = koffi.load(dll + '.dll');
    for (const proto of protos) fn[proto.match(/__stdcall (\w+)\(/)[1]] = lib.func(proto);
  }
  return {
    fg() {
      const h = fn.GetForegroundWindow();
      if (!h) return { id: '', name: '', title: '' };
      const pid = [0];
      fn.GetWindowThreadProcessId(h, pid);
      let name = '';
      const proc = pid[0] ? fn.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid[0]) : 0;
      if (proc) {
        try {
          const buf = Buffer.alloc(2048),
            size = [1024];
          if (fn.QueryFullProcessImageNameW(proc, 0, buf, size)) name = processName(buf.toString('utf16le', 0, size[0] * 2));
        } finally {
          fn.CloseHandle(proc);
        }
      }
      const text = Buffer.alloc(1024);
      const n = fn.GetWindowTextW(h, text, 512);
      const title = text.toString('utf16le', 0, Math.max(0, n) * 2).replace(/[\r\n]/g, ' ');
      return { id: String(h), name, title };
    },
    focus(id) {
      const h = Number(id);
      if (Number.isSafeInteger(h) && h !== 0) fn.SetForegroundWindow(h);
    },
  };
}

// Every request carries a number and every answer repeats it, so an answer that arrives after its
// request timed out is dropped instead of being handed to the next request.
export class WinHelper {
  /** @param {(...args: any[]) => any} [launch] starts the helper; tests pass a stand-in */
  constructor(launch = spawn) {
    this.launch = launch;
    this.proc = null;
    this.waiting = new Map();
    this.next = 0;
    this.buf = '';
  }
  start() {
    if (this.proc) return;
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    // Execution policy only governs script files, so an inline command needs no policy override.
    this.proc = this.launch('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        const bar = line.indexOf('|');
        const resolve = this.waiting.get(line.slice(0, bar));
        if (resolve) resolve(line.slice(bar + 1));
      }
    });
    this.proc.on('exit', () => {
      this.proc = null;
      for (const resolve of this.waiting.values()) resolve('');
    });
  }
  ask(cmd, timeout = 1500) {
    this.start();
    const id = String(++this.next);
    return new Promise((resolve) => {
      const done = (answer) => {
        if (this.waiting.delete(id)) resolve(answer);
      };
      this.waiting.set(id, done);
      setTimeout(() => done(''), timeout);
      try {
        this.proc.stdin.write(`${id} ${cmd}\n`);
      } catch {
        done('');
      }
    });
  }
  stop() {
    try {
      this.proc && this.proc.kill();
    } catch {
      /* ignore */
    }
  }
}

const onWindows = process.platform === 'win32';
let winApi; // undefined until first use, then the bound calls, or null if koffi could not load
let winHelper = null;
async function windows() {
  if (winApi === undefined) {
    try {
      const m = await import('koffi');
      winApi = loadWinApi(typeof m.load === 'function' ? m : m.default);
    } catch (e) {
      winApi = null;
      console.warn('Arc Snippets: direct Windows calls unavailable, using PowerShell instead.', e && e.message);
    }
  }
  if (winApi) return winApi;
  winHelper ??= new WinHelper();
  return {
    async fg() {
      const [id, name, title] = (await winHelper.ask('fg')).split('|');
      return { id: id || '', name: name || '', title: title || '' };
    },
    focus: (id) => winHelper.ask('focus ' + id),
  };
}

function jxa(code) {
  return new Promise((resolve) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', code], { timeout: 1500 }, (err, out) => resolve(err ? '' : String(out).trim()));
  });
}

/** { id, name } of the frontmost app. id is the window handle (Windows) or bundle id (macOS). */
export async function foregroundApp() {
  if (onWindows) {
    try {
      return await (await windows()).fg();
    } catch {
      return { id: '', name: '', title: '' };
    }
  }
  if (process.platform === 'darwin') {
    const out = await jxa(
      "ObjC.import('AppKit'); var a = $.NSWorkspace.sharedWorkspace.frontmostApplication; (a.bundleIdentifier.js || '') + '|' + (a.localizedName.js || '')",
    );
    const [id, name] = out.split('|');
    return { id: id || '', name: name || '', title: '' };
  }
  return { id: '', name: '', title: '' };
}

/** Title of the front window. On macOS this goes through System Events (needs the Accessibility access we already have). */
export async function windowTitle(app) {
  if (app && app.title) return app.title;
  if (process.platform !== 'darwin') return '';
  return jxa(
    "var p = Application('System Events').processes.whose({ frontmost: true })[0]; var w = p.windows(); w.length ? (w[0].name() || '') : ''",
  );
}

// Google Docs and Slides draw text on a canvas, so the browser extension cannot type into them.
// The desktop app can, with real keystrokes and paste, so it handles these even when the extension is connected.
export const isGoogleCanvasEditor = (title) => /Google (Docs|Slides|Drawings)\b/i.test(title || '');

export async function focusApp(app) {
  if (!app || !app.id) return;
  if (onWindows) {
    try {
      await (await windows()).focus(app.id);
    } catch {
      /* the window may have closed */
    }
    return;
  }
  if (process.platform === 'darwin') await jxa(`Application(${JSON.stringify(app.id)}).activate()`);
}

export const isBrowser = (app) => !!app && (BROWSERS.test(app.name) || BROWSERS.test(app.id));

export function isExcluded(app, list) {
  if (!app || !list || !list.length) return false;
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\.(exe|app)$/, '')
      .trim();
  const names = [norm(app.name), norm(app.id)];
  return list.some((x) => names.includes(norm(x)));
}

export function warmUp() {
  if (onWindows) windows().catch(() => {});
}
export function shutdown() {
  winHelper && winHelper.stop();
}
