'use strict';
// What the owner is told when the saved worlds cannot be opened, before any window exists. A message
// with a path in it is the system's, so only its code is repeated, and a stack is never shown.
function startFailure(err, profile) {
  const said = String(err?.message ?? err), at = err?.world ?? {};
  const why = /[\\/]/.test(said) ? (err?.code ? 'Error code ' + err.code + '.' : '') : said.slice(0, 200);
  const what = at.list ? 'the list of worlds (.multiverse/catalogue.json)' : at.label ? 'the world “' + at.label + '”' : 'a saved world';
  const aside = at.list ? 'Or move .multiverse/catalogue.json out of the profile folder and start again: only the first world is then listed, and the other world folders stay in .multiverse.'
    : at.missing ? 'Its folder is gone from .multiverse. Put the folder back if you moved it.'
      : 'Or move that world’s damaged database out of its folder and start again: that world then starts empty.';
  return {
    title: 'LIMINAL OS could not start',
    content: [
      at.missing ? 'The folder of ' + what + ' is missing.' : 'Could not open ' + what + '.',
      ...(why ? ['Reason: ' + why] : []),
      'Nothing was deleted or reset.',
      'Profile folder: ' + profile,
      'What you can do: restore a backup into a new folder with scripts/restore-backup.js from the LIMINAL OS source code (node scripts/restore-backup.js BACKUP NEW_PROFILE_FOLDER), then start LIMINAL OS with LIMINAL_2D_PROFILE set to that new folder. ' + aside,
    ].join('\n\n'),
  };
}
module.exports = { startFailure };
