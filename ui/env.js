// Builds the render environment the template engine needs, from the library and the host platform.
export function buildEnv(lib, platform, extra = {}) {
  const s = lib.settings || {};
  return {
    locale: s.locale || 'en-GB',
    user: { name: lib.profile?.name || '', email: lib.profile?.email || '', props: lib.profile?.props || {} },
    clipboard: extra.clipboard ?? (() => platform.readClipboard()),
    fetch: (req) => platform.fetchUrl(req),
    allowHost: platform.allowHost ? (host) => platform.allowHost(host) : undefined,
    packs: s.packs || {},
    counters: lib.counters || {},
    platform: platform.os === 'mac' ? 'mac' : platform.os === 'win' ? 'win' : 'linux',
    ...extra,
  };
}

export const modLabel = (platform) => (platform.os === 'mac' ? 'Cmd' : 'Ctrl');
