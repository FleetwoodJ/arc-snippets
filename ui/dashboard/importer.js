// One import for the whole dashboard: Arc Snippets exports and other JSON files with folders of snippets.
import { importFolders } from '../../core/library.js';
import { cleanImportedHtml } from '../sanitize.js';
import { getPlatform } from '../platform.js';

/** Asks for a file and adds its folders to the library. Returns the new folder ids, or null if cancelled. */
export async function importFromFile(update, toast) {
  const f = await getPlatform().openFile('.json');
  if (!f) return null;
  let data;
  try {
    data = JSON.parse(f.text);
  } catch {
    alert('That file is not valid JSON.');
    return null;
  }
  let ids = [];
  let count = 0;
  try {
    update(
      (l) => {
        const before = l.snippets.length;
        ids = importFolders(l, data, { cleanHtml: cleanImportedHtml });
        count = l.snippets.length - before;
      },
      { immediate: true },
    );
  } catch (e) {
    alert(e.message);
    return null;
  }
  toast(`Imported ${count} snippet${count === 1 ? '' : 's'} in ${ids.length} folder${ids.length === 1 ? '' : 's'}`);
  return ids;
}
