// Update checks. New versions are published as GitHub releases on the public Arc Snippets repository.
// This module only reads release data; downloading and installing happen in the desktop app.

export const UPDATE_REPO = 'FleetwoodJ/arc-snippets';
export const LATEST_RELEASE_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const DOWNLOAD_PREFIX = `https://github.com/${UPDATE_REPO}/releases/`;

/** Compares two dotted version numbers such as 1.2.0 and v1.10.1. Returns -1, 0 or 1. */
export function compareVersions(a, b) {
  const parts = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[.+-]/)
      .slice(0, 3)
      .map((x) => parseInt(x, 10) || 0);
  const pa = parts(a),
    pb = parts(b);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0,
      y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** The installer name for this computer, matched against the release's file names. */
export function assetPattern({ os, arch, portable }) {
  if (os === 'mac') return arch === 'arm64' ? /-mac-apple-silicon\.dmg$/ : /-mac-intel\.dmg$/;
  if (os === 'win')
    return portable
      ? /-windows-portable\.exe$/
      : arch === 'arm64'
        ? /^Arc-Snippets-Setup-.*-windows-arm64\.exe$/
        : /^Arc-Snippets-Setup-.*-windows-x64\.exe$/;
  return null;
}

/**
 * Reads GitHub's latest-release answer. Only download links on the Arc Snippets repository are accepted,
 * so a tampered answer cannot point the app at another site.
 */
export function readRelease(release, current, device) {
  const latest = String(release?.tag_name || '').replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(latest)) throw new Error('The update information could not be read.');
  const page = String(release.html_url || '');
  const pattern = assetPattern(device);
  const asset = pattern && (release.assets || []).find((a) => pattern.test(String(a.name || '')));
  const url = asset && String(asset.browser_download_url || '');
  const digest = asset && /^sha256:[0-9a-f]{64}$/i.test(String(asset.digest || '')) ? String(asset.digest).slice(7).toLowerCase() : null;
  return {
    current,
    latest,
    available: compareVersions(latest, current) > 0,
    page: page.startsWith(DOWNLOAD_PREFIX) ? page : `${DOWNLOAD_PREFIX}latest`,
    // Without GitHub's SHA-256 the download cannot be checked, so the app offers the release page instead.
    download:
      url && url.startsWith(DOWNLOAD_PREFIX) && digest
        ? { url, name: String(asset.name), size: Number(asset.size) || 0, sha256: digest }
        : null,
  };
}

// macOS ties the Accessibility permission of an unsigned app to one exact build, so an update can lose it.
/**
 * What to remember about the permission, and whether to ask again now: once per version, when this
 * version does not have it but an earlier one did (or the person has used the app before), as after an update.
 * @param {{ allowed?: string, askedFor?: string }} st what was remembered
 * @param {{ version: string, ok: boolean, usedBefore?: boolean }} now
 * @returns {{ save: { allowed?: string, askedFor?: string } | null, ask: boolean }}
 */
export function permissionStep(st, { version, ok, usedBefore = false }) {
  if (ok) return { save: st.allowed === version ? null : { allowed: version }, ask: false };
  if (!(st.allowed || usedBefore) || st.askedFor === version) return { save: null, ask: false };
  return { save: { ...st, askedFor: version }, ask: true };
}
