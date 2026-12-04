// Which app is in front, and putting it back in front after a popup.
// Windows: one long-lived PowerShell helper calling user32 (started once, answers in a few ms).
// macOS: a short JXA call to NSWorkspace, only when a shortcut has matched.
import { spawn, execFile } from 'node:child_process';

const BROWSERS = /^(chrome|msedge|brave|vivaldi|opera|arc|chromium|google chrome|microsoft edge|com\.google\.chrome|com\.microsoft\.edgemac|com\.brave\.browser|com\.vivaldi\.vivaldi|com\.operasoftware\.opera|company\.thebrowser\.browser)/i;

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

// Every request carries a number and every answer repeats it, so an answer that arrives after its
// request timed out is dropped instead of being handed to the next request.
export class WinHelper {
  constructor(launch = spawn) { this.launch = launch; this.proc = null; this.waiting = new Map(); this.next = 0; this.buf = ''; }
  start() {
    if (this.proc) return;
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    // Execution policy only governs script files, so an inline command needs no policy override.
    this.proc = this.launch('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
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
    this.proc.on('exit', () => { this.proc = null; for (const resolve of this.waiting.values()) resolve(''); });
  }
  ask(cmd, timeout = 1500) {
    this.start();
    const id = String(++this.next);
    return new Promise((resolve) => {
      const done = (answer) => { if (this.waiting.delete(id)) resolve(answer); };
      this.waiting.set(id, done);
      setTimeout(() => done(''), timeout);
      try { this.proc.stdin.write(`${id} ${cmd}\n`); } catch { done(''); }
    });
  }
  stop() { try { this.proc && this.proc.kill(); } catch { /* ignore */ } }
}

const win = process.platform === 'win32' ? new WinHelper() : null;

function jxa(code) {
  return new Promise((resolve) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', code], { timeout: 1500 }, (err, out) => resolve(err ? '' : String(out).trim()));
  });
}

/** { id, name } of the frontmost app. id is the window handle (Windows) or bundle id (macOS). */
export async function foregroundApp() {
  if (win) {
    const line = await win.ask('fg');
    const [id, name, title] = line.split('|');
    return { id: id || '', name: name || '', title: title || '' };
  }
  if (process.platform === 'darwin') {
    const out = await jxa("ObjC.import('AppKit'); var a = $.NSWorkspace.sharedWorkspace.frontmostApplication; (a.bundleIdentifier.js || '') + '|' + (a.localizedName.js || '')");
    const [id, name] = out.split('|');
    return { id: id || '', name: name || '', title: '' };
  }
  return { id: '', name: '', title: '' };
}

/** Title of the front window. On macOS this goes through System Events (needs the Accessibility access we already have). */
export async function windowTitle(app) {
  if (app && app.title) return app.title;
  if (process.platform !== 'darwin') return '';
  return jxa("var p = Application('System Events').processes.whose({ frontmost: true })[0]; var w = p.windows(); w.length ? (w[0].name() || '') : ''");
}

// Google Docs and Slides draw text on a canvas, so the browser extension cannot type into them.
// The desktop app can, with real keystrokes and paste, so it handles these even when the extension is connected.
export const isGoogleCanvasEditor = (title) => /Google (Docs|Slides|Drawings)\b/i.test(title || '');

export async function focusApp(app) {
  if (!app || !app.id) return;
  if (win) { await win.ask('focus ' + app.id); return; }
  if (process.platform === 'darwin') await jxa(`Application(${JSON.stringify(app.id)}).activate()`);
}

export const isBrowser = (app) => !!app && (BROWSERS.test(app.name) || BROWSERS.test(app.id));

export function isExcluded(app, list) {
  if (!app || !list || !list.length) return false;
  const norm = (s) => String(s || '').toLowerCase().replace(/\.(exe|app)$/, '').trim();
  const names = [norm(app.name), norm(app.id)];
  return list.some((x) => names.includes(norm(x)));
}

export function warmUp() { win && win.start(); }
export function shutdown() { win && win.stop(); }
