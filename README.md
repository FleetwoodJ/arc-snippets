# Arc Snippets.

Type a shortcut, get your snippet. Arc Snippets saves the text you type often as snippets with short shortcuts, then inserts them in any app, with forms, dates, formulas and rules for the parts that change. It is free, with no paywall and no limits.

It runs as a desktop app on Windows and macOS, and as an extension for Google Chrome and Microsoft Edge. Both share one library when connected.

![Snippet editor with live preview](docs/screenshots/snippet-editor.png)

## What it does

→ **Snippets with shortcuts.** Type `/ty` in Outlook, Teams, Word, Gmail, your CRM or ticketing system and it is replaced with your text.

→ **Forms.** Text boxes, menus, dates and toggles for the parts that change each time. A form opens when you type the shortcut.

→ **Dynamic content.** Dates with shifts such as three working days ahead, clipboard contents, your name and job title, other snippets, data loaded from a web address.

→ **Rules and formulas.** `{if}` blocks, calculations such as VAT, number and date formats, lists, repeats and full formula language.

→ **Autopilot.** Press Tab and Enter, wait, and (in the browser) click buttons, to fill several fields in one go.

→ **Starts clean.** A fresh install has no snippets and every optional command pack switched off, so there is nothing to clear out. Switch packs on under Settings, Commands when you need them.

→ **Import.** Bring in snippets from a JSON file: an Arc Snippets export, or any file of folders containing plain text or HTML snippets with shortcuts. Formatting copied from Word and Outlook is tidied up on the way in.

→ **Sharing without a server.** Keep a shared library file on OneDrive, SharePoint or a network drive, with owner, editor and viewer roles, change history, comments and change notifications. Or export and import folders as files.

→ **Updates built in.** The desktop app tells you when a new version is ready and installs it for you, keeping your snippets and settings.

→ **Home.** The dashboard opens on Home: a box to try your shortcuts in, your library at a glance, and the time saved: snippets inserted, characters typed for you, and hours and money saved. Select Arc Snippets at the top of the menu to come back to it.

→ **Gets on with other expanders.** When it opens, the desktop app looks for other text expanders, such as Text Blaze, running on the computer or installed in Chrome and Edge, and says so on Home, as both would replace the same shortcuts. It reads only names, on your computer, and sends nothing.

→ **Light and dark.** Switch with the moon button next to the logo, or let it follow your computer under Settings, General.

→ **Search.** Press Cmd + K, or Ctrl + K on Windows, to jump to any snippet, page or setting, or find a command in the Guide.

→ **Tidy up in one go.** Cmd-click or Ctrl-click several snippets to move or delete them together, drag them to another folder, and drag folders, or use Alt + arrow keys, to put them in order. Each change can be undone.

→ **Room to work.** Drag the line between the snippet list and the editor, or between a snippet and its preview, to make either side wider. Each computer remembers its own layout.

→ **Draft with AI (optional, desktop app).** Describe a snippet and Claude writes it, using your own Anthropic API key. It stays hidden until you add a key. The key is encrypted with the system keychain (macOS) or Windows data protection, and is never synced, backed up or shared. The browser extension has no AI features, so it never holds a key.

|                                                       |                                                         |
| ----------------------------------------------------- | ------------------------------------------------------- |
| ![Get started](docs/screenshots/get-started.png)      | ![Rich text snippet](docs/screenshots/snippet-rich.png) |
| ![Home](docs/screenshots/home.png)                    | ![Sharing](docs/screenshots/sharing.png)                |
| ![Snippet form](docs/screenshots/form-popup.png)      | ![Dark mode](docs/screenshots/snippet-editor-dark.png)  |
| ![Guide](docs/screenshots/guide.png)                  | ![Settings](docs/screenshots/settings.png)              |
| ![Command packs](docs/screenshots/settings-packs.png) | ![Profile](docs/screenshots/settings-profile.png)       |

Screenshots use made-up demo data.

## Install

Download the files from the [latest release](../../releases/latest). The desktop app checks the same page when it opens and once a day, and offers each new version itself. You can also check any time under Settings, General, Updates.

**Windows 10 and 11.** Run `Arc-Snippets-Setup-1.2.15-windows-x64.exe` (or `-windows-arm64.exe` on ARM PCs such as Surface Pro X and Copilot+ PCs), or use `Arc-Snippets-1.2.15-windows-portable.exe` with no install. The builds are not code signed yet, so Windows SmartScreen may warn you: choose More info, then Run anyway.

**macOS 12 or later.** Open `Arc-Snippets-1.2.15-mac-apple-silicon.dmg` or `Arc-Snippets-1.2.15-mac-intel.dmg` and drag Arc Snippets to Applications. The app is not notarised yet, so the first time, right-click it and choose Open. Then allow it under System Settings, Privacy and Security, Accessibility, so it can see shortcuts and type snippets.

**Chrome and Edge.** Unzip `Arc-Snippets-extension-1.2.15.zip`, open `chrome://extensions` or `edge://extensions`, switch on Developer mode, choose Load unpacked and select the unzipped folder.

**Connect the two.** In the desktop app, open Settings, Typing and copy the connection code. Paste it into the extension's Settings. The extension then handles Chrome and Edge, and the desktop app handles everything else, so snippets never expand twice. Google Docs and Slides are the exception: they draw text on a canvas that browser extensions cannot type into, so the desktop app handles them, recognising them from the window title.

## How it works

→ `core/` is the template engine shared by every part: the command parser, formula language, dates, number formats, shortcut matching and the library model. It has no dependencies.

→ `ui/` is the dashboard and the snippet form, written with Preact.

→ `desktop/` is the desktop app. A global keyboard hook (uiohook-napi) watches for shortcuts; snippets are pasted through the clipboard so formatting is kept, and the clipboard is put back afterwards. The library lives in the user's profile folder.

→ `extension/` is the Manifest V3 extension. A content script watches text boxes and shows forms in a shadow root; the service worker stores the library and syncs with the desktop app over `127.0.0.1` using the pairing code.

## Build from source

Needs Node.js 22 or later.

```bash
npm install
```

```bash
npm run get-runtime
```

```bash
npm test
```

```bash
npm start
```

```bash
npm run dist:all
```

`npm run dist:all` writes the macOS .dmg files, the Windows installer and portable app, and the extension zip to `release/`, then removes the unpacked app folders so they do not show up in Launchpad. `npm run icons` regenerates the icons.

To try a build on this Mac, `npm run install:mac` quits Arc Snippets, installs the new build over it and opens it again. Your snippets and settings are kept.

`npm run check` runs the unit tests and a full type check, opens every dashboard page and the snippet popup in the desktop app, and loads the browser extension into a throwaway Google Chrome profile to type real shortcuts into a test page. It uses made-up data only.

New versions are published as releases of this repository. The desktop app checks for them when it opens and once a day, and you can check any time under Settings, General, Updates. `npm run release` publishes the current build.

## Privacy and security

Everything stays on your device. Arc Snippets has no account and no server. Data leaves your device only when you choose to: a shared library file you set up, a web address a snippet loads, or AI drafting, which sends your description to Anthropic using your own key. The desktop app also asks the public releases page which version is newest; that check sends nothing about you, and you can turn it off under Settings, General, Updates.

→ **Updates are checked before they install.** The app only downloads from the Arc Snippets releases page, and checks each download against the size and SHA-256 fingerprint GitHub publishes for it before installing.

→ **Web addresses need your approval.** A snippet that loads from or sends to a web address (`{urlload}`, `{urlsend}`) asks you to allow that address the first time, so a snippet from a shared library or an imported file cannot send your text anywhere you have not approved. Manage the list under Settings, Commands.

→ **Rich text is cleaned.** Formatted snippets keep their formatting, but scripts, frames, forms and unsafe links are removed before they are shown or inserted. Imported files go through the same cleaning.

→ **The extension connection is local and paired.** The desktop app listens on `127.0.0.1` only, accepts only browser extension pages, and needs the connection code from its Settings.

→ **Locked-down desktop app.** Pages run sandboxed with no Node.js access, and the app is built with its runtime's security fuses set, so it cannot be run as a plain Node.js process or debugged from the command line.

## Licence

Arc Snippets is free to download and use, for personal or business use, with no limits. The source code is published so it can be read and reviewed; all other rights are reserved by Arc (U.K.) Systems Ltd. See [LICENSE](LICENSE).

It includes open-source components under their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with full texts in [licenses](licenses).

## About

Arc (U.K.) Systems Ltd · Company number 02695504 · Unit 9 Carnival Business Park, Basildon, Essex, SS14 3WN · 01268 288100 · info@arcsystems.co.uk · www.arcsystems.co.uk
