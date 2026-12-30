// Crew files: who is on staff as another edition takes them in, and a traveler of the Godot edition taken in here.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { $, T, say, scripted, agent, task, project, suite } from './lib/harness-world.mjs';
const require = createRequire(import.meta.url);
const { readGodotCard, readCrewFile, IDENTITY_FORMAT } = require('../../src/harness/index.js');
const ID = '0123abcd-4567-89ab-cdef-0123456789ab', OTHER = 'fedcba98-7654-3210-fedc-ba9876543210', AT = '2026-12-22T14:00:00.000Z', LIMIT = 64 * 1024;
const card = (identities = [{ id: ID, name: 'Wren' }], more = {}) => ({ format: IDENTITY_FORMAT, edition: 'godot', exportedAt: AT, identities, ...more });
const read = (x) => ['read', [typeof x === 'string' ? x : JSON.stringify(x)]], row = (over) => card([{ id: ID, name: 'Wren', ...over }]), many = (n) => card(Array.from({ length: n }, (_, i) => ({ id: ID.slice(0, 34) + String(10 + i), name: 'T' + i })));
const model = { provider: scripted(say('Hello.')) }, take = (id, name, input = model) => ['adoptIdentity', [{ id, name }, input]];
const base = suite([
  { name: 'what a crew file may say', steps: [card(), card([{ id: ID, name: 'Wren' }, { id: OTHER, name: 'Sable Ito' }]), JSON.stringify(card(), null, 2), many(16), many(17), row({ name: 'x'.repeat(64) }), row({ name: 'x'.repeat(65) }), row({ name: 'é'.repeat(32) }), row({ name: 'é'.repeat(33) }), '', '{', '[]', 'null', '\ufeff' + JSON.stringify(card()), card(undefined, { format: 'liminal-identity/2' }), card(undefined, { edition: 'godot-3d' }), card(undefined, { edition: 'electron' }), card(undefined, { edition: 'electron', exportedAt: 1 }), card(undefined, { edition: undefined }), card(undefined, { grants: ['shell'] }),
    ...['2026-12-22', '2026-13-40T14:00:00.000Z', '2026-02-29T14:00:00.000Z', '2024-02-29T14:00:00.000Z', '2026-12-22T24:00:00.000Z', '2026-12-22T14:60:00.000Z', '2026-12-22T14:00:60.000Z', '2026-12-22t14:00:00.000z', '2026-12-00T14:00:00.000Z', 1, null].map((exportedAt) => card(undefined, { exportedAt })), card([]), card({ 0: {} }), card(['Wren']), row({ profession: 'Oracle' }), row({ name: undefined }), row({ id: undefined }),
    ...['crew-' + ID.replaceAll('-', ''), ID.toUpperCase(), ID.slice(1), ID + ' ', 7].map((id) => row({ id })), ...['', ['Wren'], ' Wren', 'Wren ', '\u00a0Wren', 'Wren\nIto', 'Wren\tIto', 'Wren\u202eoracle', 'Wren\u2066x', 'Wren\u2028x', 'Wren\u0085x', 'Wren\u200bx', 'Wren\ufffd'].map((name) => row({ name })), JSON.stringify(row({ name: 'Wren#' })).replace('#', '\\ud800'), JSON.stringify(row({ name: 'Wren#' })).replace('#', '\\uFFFD'), JSON.stringify(row({ name: 'Wren#' })).replace('#', '\\ud83c\\udf03'),
    card([{ id: ID, name: 'Wren' }, { id: ID, name: 'Sable' }]), card([{ id: ID, name: 'Wren' }, { id: OTHER, name: 'WREN' }])].map(read).concat([['readLong', [JSON.stringify(card()), LIMIT - JSON.stringify(card()).length]], ['readLong', [JSON.stringify(card()), LIMIT - JSON.stringify(card()).length + 1]]]) },
  { name: 'reading one from disk', steps: [['file', ['crew.json', 'crew.json']], ['@write', ['crew.json', JSON.stringify(card())]], ['file', ['crew.json', 'crew.json']], ['@write', ['bom.json', '\ufeff{}']], ['file', ['bom.json', 'bom.json']], ['@write', ['folder/x', '']], ['file', ['folder', 'folder']], ['fill64', ['full.json', LIMIT]], ['fileLong', ['full.json', 'full.json']], ['fill64', ['more.json', LIMIT + 1]], ['file', ['more.json', 'more.json']], ['bytes', ['odd.json', 'ff7b7d']], ['file', ['odd.json', 'odd.json']]] },
  { name: 'a link is not followed', only: 'unix', steps: [['@write', ['crew.json', '{}']], ['link', ['crew.json', 'link.json']], ['file', ['link.json', 'link.json']]] },
  { name: 'who is on staff', steps: [['identityCard'], agent('a', 'Atlas', scripted(say('Hi.')), { profession: 'Architect' }), ['@clock', [T + 61_001]], agent('b', 'Bo', scripted(say('Hi.'))), ['identityCard'], ['identityCard', [$('b.id')]], ['identityCard', ['none']], ['news'], ['tables']] },
  { name: 'taking a traveler in', steps: [agent('a', 'Atlas', scripted(say('Hi.')), { profession: 'Architect' }), take(ID, 'Wren'), take(ID, 'Wren'), take(ID, 'Someone Else'), take($('a.id'), 'Borrowed'), take(OTHER, 'wren'), take(OTHER, 'ATLAS'), take(OTHER, 'x'.repeat(41)), take(OTHER, 'Sable', {}), take(OTHER, 'Sable', { provider: { kind: 'no-such-kind' } }), take(OTHER, 'Sable', { ...model, profession: 'p'.repeat(41) }), take('crew-' + OTHER.replaceAll('-', ''), 'Sable'), take(OTHER, 'Sable\u202e'), take(OTHER), ['adoptIdentity', [null, model]], ['adoptIdentity', [{ id: OTHER, name: 'Sable' }, null]],
    ['identityRefusal', [{ id: OTHER, name: 'Sable' }]], ['identityRefusal', [null]], ['createProject', [{ name: OTHER }]], ['identityRefusal', [{ id: OTHER, name: 'Sable' }]], take(OTHER, 'Sable'), take(OTHER.replace('fedc', 'fedd'), 'Sable Ito', { ...model, profession: 'Oracle', avatar: { hair: 'bun' } }), project, ['createTask', [{ projectId: $('p.id'), agentId: ID, title: 'Say', goal: 'Hello' }]], ['work'],
    ['hire', [{ leadId: $('a.id'), name: 'Ren', profession: 'Oracle' }], 'r'], ['hr.review', [$('r.id')], 'v'], ['hr.fire', [$('v')]], take($('r.id'), 'Ren Again'), ['identityCard'], ['news'], ['tables']] },
]);
async function call(w, op, a) {
  switch (op) {
    case 'read': return readGodotCard(a[0]);
    case 'readLong': return readGodotCard(a[0] + ' '.repeat(a[1]));
    case 'file': return readCrewFile(path.join(w.dir, a[0]), a[1]);
    case 'fileLong': return readCrewFile(path.join(w.dir, a[0]), a[1]).length;
    case 'fill64': fs.writeFileSync(path.join(w.dir, a[0]), 'x'.repeat(a[1])); return null;
    case 'bytes': fs.writeFileSync(path.join(w.dir, a[0]), Buffer.from(a[1], 'hex')); return null;
    case 'link': fs.symlinkSync(path.join(w.dir, a[0]), path.join(w.dir, a[1])); return null;
    default: return base.call(w, op, a);
  }
}
export default { ...base, call };
