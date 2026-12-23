'use strict';
// Writes the ZIP of the Windows portable folder so that the same files always give the same bytes:
// the order the caller gives, one fixed time, no owners, no modes and no extra fields. It has no
// dependencies. The compressed bytes come from Node's own zlib, so another Node release, or another
// kind of processor, may compress a file differently; the files inside are the same either way.
//
// Plain ZIP only (no ZIP64): it refuses 65,535 files or 4 GiB, far above the portable folder.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX32 = 0xffffffff, MAX16 = 0xffff;
const NAME = /^[A-Za-z0-9._ -]+(?:\/[A-Za-z0-9._ -]+)*$/;

// ZIP keeps a local time without a zone, in steps of two seconds, from 1980 on. UTC is written.
function dosTime(epoch) {
  const d = new Date(epoch * 1000), year = d.getUTCFullYear();
  if (!Number.isInteger(epoch) || !(year >= 1980 && year <= 2107)) throw Error('A ZIP needs a fixed time between 1980 and 2107.');
  return {
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
  };
}

// The fields that a file's own header and its line in the list at the end have in common.
function common({ method, crc, packed, size, name }, { date, time }) {
  const b = Buffer.alloc(26);
  b.writeUInt16LE(20, 0);            // version needed: 2.0, for deflate and folders
  b.writeUInt16LE(0, 2);             // flags: none (every name is plain ASCII)
  b.writeUInt16LE(method, 4);
  b.writeUInt16LE(time, 6);
  b.writeUInt16LE(date, 8);
  b.writeUInt32LE(crc, 10);
  b.writeUInt32LE(packed, 14);
  b.writeUInt32LE(size, 18);
  b.writeUInt16LE(Buffer.byteLength(name), 22);
  b.writeUInt16LE(0, 24);            // no extra field
  return b;
}

// files: names relative to root, with forward slashes. folder: the one folder the ZIP opens into.
function writeZip({ out, root, folder, files, epoch }) {
  const when = dosTime(epoch), list = [], seen = new Set();
  if (!files.length || files.length >= MAX16) throw Error('A ZIP without ZIP64 holds between 1 and 65,534 files.');
  const part = out + '.part', fd = fs.openSync(part, 'wx', 0o644);
  let at = 0;
  const put = (buffer) => {
    for (let done = 0; done < buffer.length;) done += fs.writeSync(fd, buffer, done, buffer.length - done);
    at += buffer.length;
    if (at >= MAX32) throw Error('The ZIP would pass 4 GiB.');
  };
  let open = true;
  try {
    for (const file of files) {
      const name = folder + '/' + file;
      if (!NAME.test(name) || name.split('/').some((p) => p === '.' || p === '..') || seen.has(name.toLowerCase())) throw Error('An unsafe or repeated name cannot go into the ZIP: ' + JSON.stringify(name));
      seen.add(name.toLowerCase());
      const bytes = fs.readFileSync(path.join(root, ...file.split('/')));
      const deflated = zlib.deflateRawSync(bytes, { level: 9 });
      const smaller = deflated.length < bytes.length, body = smaller ? deflated : bytes;
      const entry = { name, method: smaller ? 8 : 0, crc: zlib.crc32(bytes), packed: body.length, size: bytes.length, at };
      list.push(entry);
      put(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common(entry, when), Buffer.from(name, 'latin1')]));
      put(body);
    }
    const start = at;
    for (const entry of list) {
      const tail = Buffer.alloc(14);   // no comment, first disk, no attributes
      tail.writeUInt32LE(entry.at, 10);
      put(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common(entry, when), tail, Buffer.from(entry.name, 'latin1')]));
    }
    const end = Buffer.alloc(22);
    end.write('PK\x05\x06', 0, 'latin1');
    end.writeUInt16LE(list.length, 8);
    end.writeUInt16LE(list.length, 10);
    end.writeUInt32LE(at - start, 12);
    end.writeUInt32LE(start, 16);
    put(end);
    fs.closeSync(fd); open = false;
    fs.renameSync(part, out);
  } finally {
    if (open) fs.closeSync(fd);
    fs.rmSync(part, { force: true });
  }
}
module.exports = { writeZip, dosTime };
