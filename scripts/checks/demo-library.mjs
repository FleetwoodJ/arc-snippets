// A made-up library for checks and screenshots. No real people, customers or data.
import { emptyLibrary, uid } from '../../core/library.js';

export function demoLibrary() {
  const lib = emptyLibrary();
  lib.onboarded = true;
  lib.settings.theme = 'light';
  lib.profile = { name: 'Sam Patel', email: 'sam.patel@example.com', props: { 'job title': 'Service desk lead' } };
  const now = Date.now();
  const folderId = lib.folders[0].id;
  lib.folders[0].name = 'Service desk';
  const mk = (name, shortcut, content, rich = false) => ({
    id: uid('s_'),
    folderId,
    name,
    shortcut,
    content,
    rich,
    created: now,
    updated: now,
    history: [],
    comments: [],
  });
  lib.snippets.push(
    mk(
      'Ticket update',
      '/tkt',
      'Hi {formtext: name=first name; default=there},\n\nAn update on ticket {formtext: name=ticket; default=T0001}: {formmenu: we are investigating; a fix is scheduled; this is resolved; name=status}.\n\nNext update by {time: dddd D MMMM; shift=+2B}.\n\nKind regards,\n{user: name}',
    ),
    mk('Thank you', '/ty', 'Thank you for getting in touch.'),
    mk('Due date', '/dt', 'Due {time: D MMMM YYYY; shift=+3B}'),
    mk('Bold line', '/rb', '<p><b>Bold</b> text</p>', true),
    mk('One field', '/one', 'Hi {formtext: name=who; default=Sam}'),
  );
  lib.usage.daily[new Date(now).toISOString().slice(0, 10)] = { count: 3, chars: 240 };
  return lib;
}
