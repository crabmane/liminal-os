// Steps the cases of the Media Studio share.
import { $ } from './harness-world.mjs';
export const id = (n) => '00000000-0000-4000-9000-' + String(n).padStart(12, '0'), at = 'world/workspaces/tide-tables/';
export const create = (kind, more, save, p = 'p') => ['media.create', [{ projectId: $(p + '.id'), kind, name: 'Tides', ...more }], save], to = (f, who, ...more) => ['media.' + f, [$(who + '.id'), ...more]], save = (s, k) => (s[2] = k, s);
export const put = (rel, kind, salt = '', sec = 0, times) => ['mediaPut', [rel, kind, salt, sec, times]], reg = (who, path, r, k) => save(to('register', who, { path }, r), k), sha = (k) => ({ sha: $(k + '.sha') }), sum = (s) => ['digest', s.slice(0, 2).flat()], text = (t) => ({ text: t }), queue = (...r) => ['queue', ...r];
export const key = 'sk-' + 'a'.repeat(20), srt = '1\n00:00:01,000 --> 00:00:02,000\nLow at six.';
export const campaign = (p = 'p', c = 'c') => ['campaigns.create', [{ projectId: $(p + '.id'), name: 'Spring' }], c], piece = (k, c = 'c') => ['campaigns.addPiece', [$(c + '.id'), { kind: 'post', title: k, body: 'Low at six.' }], k], cam = (f, k, ...more) => ['campaigns.' + f, [$(k + '.id'), ...more]];
export const attach = (k, a, revision, f = 'attach') => ['media.' + f, [$(k + '.id'), $(a), { revision }]], publish = (k, r, url) => ['media.recordPublished', [$(k + '.id'), url ? { url } : {}, r]];
// An approved image under the name k, from a file of its own.
export const image = (k, file) => [put(file, 'png', k), create('image', { name: k }, k), reg(k, file, 1, k), save(to('submit', k, sha(k), 2), k), save(to('approve', k, sha(k), 3), k)];
