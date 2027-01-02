// The smallest files that begin as each kind does. None of them is a picture, a sound or a video.
import fs from 'node:fs';
import path from 'node:path';
const S = { png: '89504e470d0a1a0a0000000d49484452', jpeg: 'ffd8ffe000104a464946', gif: '474946383961', mp4: '00000014667479706d7034320000000069736f6d', webm: '1a45dfa3874282847765626d', mp3: 'fffb906400000000', wav: '524946462400000057415645666d7420', pdf: '255044462d312e37', m4a: '00000010667479704d34412000000000' };
export const bytes = (kind, salt = '', times = 1) => Buffer.concat([S[kind] ? Buffer.from(S[kind], 'hex') : Buffer.from(kind), Buffer.from(salt.repeat(times))]);
// Written with a time of its own, so that no two runs differ.
export function put(root, rel, kind, salt, seconds = 0, times = 1) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes(kind, salt, times));
  fs.utimesSync(file, 1_700_000_000 + seconds, 1_700_000_000 + seconds);
  return null;
}
