// Reads a file the owner chose in a system dialog, for the main process. The file is opened once
// and everything is asked of that open handle: whether it is a regular file, how large it is, and
// its bytes, never more than `limit`. A file that is swapped or grows between the dialog and the
// read cannot get past the limit that way. Returns the bytes, or null when the file is not a
// regular file (a folder, a device, a named pipe), is larger than the limit, or cannot be opened.
const fs = require('node:fs');

function readChosen(file, limit, { afterOpen = null } = {}) {
  if (typeof file !== 'string' || !Number.isSafeInteger(limit) || limit < 0) return null;
  let fd;
  // Opened without waiting: a named pipe with nobody writing to it would otherwise hold the main
  // process at this line for good. It then fails the regular-file check below like any other non-file.
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0)); } catch { return null; }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > limit) return null;
    afterOpen?.(); // tests only: what another program might do to the file meanwhile
    const buf = Buffer.alloc(limit + 1);
    let n = 0;
    for (;;) {
      const got = fs.readSync(fd, buf, n, buf.length - n, null);
      if (got <= 0) break;
      n += got;
      if (n > limit) return null;
    }
    return new Uint8Array(buf.buffer, buf.byteOffset, n).slice();
  } catch { return null; } finally { fs.closeSync(fd); }
}

module.exports = { readChosen };
