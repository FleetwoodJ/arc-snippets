# Third-party notices.

Arc Snippets includes the components below. Each is licensed under its own terms, and the full licence texts are in the `licenses` folder. Arc Snippets' own licence is in `LICENSE`.

## In the desktop app

→ **Electron 45** and **Chromium.** MIT licence, plus the Chromium licences. The installers include their full notices as `licenses/runtime-MIT.txt` and `LICENSES.chromium.html` next to the app.

→ **libuiohook**, by Alexander Barker, used to see shortcuts as you type. GNU Lesser General Public License version 3 (`licenses/LGPL-3.0.txt`, which builds on `licenses/GPL-3.0.txt`).
Arc Snippets uses libuiohook through uiohook-napi, which compiles it into the file `uiohook-napi.node` in the app's `resources/app.asar.unpacked/node_modules/uiohook-napi/prebuilds` folder. You may replace that file with your own build of libuiohook and uiohook-napi. The source code is at https://github.com/kwhat/libuiohook, and the exact version Arc Snippets ships is the one inside uiohook-napi 1.5.5 at https://github.com/SnosMe/uiohook-napi and https://www.npmjs.com/package/uiohook-napi/v/1.5.5. If those links stop working, ask Arc (U.K.) Systems Ltd for a copy of the source.

→ **uiohook-napi 1.5.5.** Copyright (c) 2020 Alexander Drozdov. MIT licence.

→ **Koffi 3.4**, in the Windows app only, used to ask Windows which window is in front. Copyright (C) 2026 Niels Martignène. MIT licence. It includes node-addon-api, Copyright (c) 2017 Node.js API collaborators, and node-api-headers, Copyright (c) 2021 Node.js, both MIT licence.

→ **Anthropic TypeScript SDK 1.16**, used only for the optional AI drafting. Copyright Anthropic, PBC. Apache License 2.0 (`licenses/Apache-2.0.txt`).

→ **OpenTelemetry API 1.10**, included with the Anthropic SDK. Copyright The OpenTelemetry Authors. Apache License 2.0 (`licenses/Apache-2.0.txt`).

→ **@stablelib/base64 1.0.** Copyright (C) 2016 Dmitry Chestnykh. MIT licence.

→ **standardwebhooks 1.3.** Copyright Standard Webhooks. MIT licence.

→ **fast-sha256 1.3.** Public domain, under the Unlicense (`licenses/Unlicense.txt`).

## In the desktop app and the browser extension

→ **Preact 11.** Copyright (c) 2015-present Jason Miller. MIT licence.

→ **Inter typeface**, used for all text. Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter). SIL Open Font License 1.1 (`licenses/OFL-1.1.txt`).

## The MIT licence

The components above marked MIT are licensed as follows, with their own copyright line.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
