// Icons a folder can show beside its name, to find it at a glance. Line icons, drawn in the
// folder icon colour (Arc dark in light mode, Arc green in dark mode).
export const FOLDER_ICONS = {
  folder: ['Folder', 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  mail: ['Email', 'M3 6h18v12H3zM3 7l9 6 9-6'],
  ticket: ['Ticket', 'M3 8V6h18v2a2 2 0 0 0 0 4v2H3v-2a2 2 0 0 0 0-4zM3 14v4h18v-4M10 6v12'],
  chat: ['Chat', 'M4 5h16v11H9l-5 4z'],
  person: ['Person', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0'],
  calendar: ['Calendar', 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'],
  work: ['Work', 'M4 8h16v11H4zM9 8V5h6v3M4 13h16'],
  star: ['Star', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
  link: ['Link', 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'],
  doc: ['Document', 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7'],
};

// Pastel colours a folder can have, drawn as a soft tile behind its icon. The values are in snippets.css.
// Red and yellow are soft pastels, well apart from the strong red and yellow Arc uses for errors and warnings.
export const FOLDER_COLOURS = {
  mint: 'Mint',
  sky: 'Sky',
  aqua: 'Aqua',
  lavender: 'Lavender',
  pink: 'Pink',
  red: 'Red',
  peach: 'Peach',
  yellow: 'Yellow',
  stone: 'Stone',
};

/** @param {{ name?: string, colour?: string }} props */
export function FolderIcon({ name, colour }) {
  const icon = FOLDER_ICONS[name || 'folder'] || FOLDER_ICONS.folder;
  const svg = (
    <svg class="folder-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={icon[1]} />
    </svg>
  );
  return colour && FOLDER_COLOURS[colour] ? (
    <span class="folder-chip" data-colour={colour}>
      {svg}
    </span>
  ) : (
    svg
  );
}
