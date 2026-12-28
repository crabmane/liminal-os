'use strict';
// The Knowledge Library (Enterprise District, phase 3). A document is one record on one shelf:
// the organization's (colony), a department's, a project's or one employee's. Its text is split
// into parts, and each part is an ordinary memory that points back at the document, so search,
// recall, quoting and access stay the ones memory.js already has. Nothing here widens what an
// agent may read: a shelf is a memory layer, and recall decides who sees it.
//
// - A document keeps its earlier wordings (the last few), each with its hash and size.
// - Text is masked for known secret shapes before it is stored, like any memory.
// - memory_uses records which memories a task was really given, by the opening recall, by the
//   recall tool or to summarize, and the event library.retrieved says so. Nothing is recorded for a miss.
// - A document is data. It never adds a tool, a permission or an instruction.
const { randomUUID, createHash } = require('node:crypto');
const tools = require('./tools');
const { untrusted } = require('./db');
const { SCOPES, chunks, cleanTitle, INGEST_MAX, MAX_CHUNKS, MAX_MEMORIES, TITLE_MAX } = require('./memory');

const KINDS = Object.freeze(['reference', 'policy', 'procedure', 'report', 'research', 'contract', 'brand', 'note']);
const VIAS = Object.freeze(['context', 'recall', 'summary']);
const LIMITS = Object.freeze({ documents: 500, revisions: 5, bytes: INGEST_MAX, parts: MAX_CHUNKS, total: 64 * 1024 * 1024, recent: 100 });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TABLE = { agent: 'agents', department: 'departments', project: 'projects' };

const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const size = (text) => Buffer.byteLength(text, 'utf8');
// The text of a document as it is stored: checked, line ends made plain, secrets masked.
function textOf(v) {
  if (typeof v !== 'string' || !v.trim()) throw Error('The document is empty.');
  if (size(v) > LIMITS.bytes) throw Error(`A document may be at most ${LIMITS.bytes / 1024} KB.`);
  if (v.includes('\u0000')) throw Error('That looks like a binary file, not text.');
  const raw = v.replace(/\r\n?/g, '\n').replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  const body = tools.redact(raw);
  return { body, redacted: body !== raw };
}
function kindOf(v) {
  if (!KINDS.includes(v)) throw Error(`A document type is one of: ${KINDS.join(', ')}.`);
  return v;
}
const partTitle = (name, i, n) => (n > 1 ? `${name} · part ${i + 1} of ${n}`.slice(0, TITLE_MAX) : name);

// The words of a text in their order, with every run of spacing as one space.
const words = (x) => String(x).trim().replace(/\s+/g, ' ');
// Whether a text is these parts in their order with nothing but spacing between them. A part may
// end inside a word (a long paragraph is cut by length), so the parts are walked through the text
// and not compared word by word.
function made(text, parts) {
  const t = words(text);
  let at = 0;
  for (const p of parts) {
    const q = words(p);
    if (t.startsWith(q, at)) at += q.length;
    else if (t[at] === ' ' && t.startsWith(q, at + 1)) at += q.length + 1;
    else return false;
  }
  return at === t.length;
}
// A document's text after one of its parts was edited or deleted. Everything outside that part
// stays exactly as it was written, spacing included. The parts are walked through the text as it
// stands (each one's words in order, whatever the spacing): a part that still stands keeps its
// stretch; with as many parts as before (count), the one that does not is the edited one, and
// its stretch, up to where the next part begins, becomes its new text; with fewer, the stretch
// before the next standing part is a part that went, and leaves a blank line between two others.
// The result must be the parts in their order and nothing else. If it is not, or the parts
// cannot be walked, the text becomes the parts, a blank line apart.
function rebuilt(text, parts, count) {
  const plain = () => parts.join('\n\n');
  const pattern = (p) => p.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const here = (p, at) => { const re = new RegExp('\\s*(?:' + pattern(p) + ')', 'y'); re.lastIndex = at; const m = re.exec(text); return m ? at + m[0].length : -1; };
  const next = (p, at) => { const re = new RegExp(pattern(p), 'g'); re.lastIndex = at; const m = re.exec(text); return m ? m.index : -1; };
  if (parts.length > count || parts.some((p) => !p.trim())) return plain();
  const edit = parts.length === count;
  let out = '', at = 0, changed = 0;
  for (let i = 0; i < parts.length; i++) {
    const end = here(parts[i], at);
    if (end >= 0) { out += text.slice(at, end); at = end; continue; }
    if (changed++ > count) return plain();
    if (edit) {
      if (changed > 1) return plain(); // one part is edited at a time
      const k = i + 1 < parts.length ? next(parts[i + 1], at) : text.length;
      if (k < 0) return plain();
      const old = text.slice(at, k), lead = /^\s*/.exec(old)[0], tail = old.length > lead.length ? /\s*$/.exec(old)[0] : '';
      out += lead + parts[i] + tail;
      at = k;
    } else {
      const k = next(parts[i], at);
      if (k < 0) return plain();
      out = out.replace(/\s+$/, '');
      if (out) out += '\n\n';
      at = k; i--; // this part stands here: take it on the next turn
    }
  }
  // What is left is spacing, or, after a deletion, the last parts that went.
  const rest = text.slice(at);
  if (edit && rest.trim()) return plain();
  out += /\s*$/.exec(rest)[0];
  return made(out, parts) ? out : plain();
}

class Library {
  constructor(harness) { this.h = harness; }

  row(id) {
    const r = typeof id === 'string' && this.h.get('SELECT * FROM library_documents WHERE id=?', id);
    if (!r) throw Error('No such document.');
    return r;
  }
  map(r, full = false) {
    const d = { id: r.id, scope: r.scope, ownerId: r.owner_id, ownerName: this.h.memory.ownerName(r.scope, r.owner_id), name: r.name, kind: r.kind,
      revision: r.revision, parts: r.parts, bytes: r.bytes, sha256: r.sha256, createdAt: r.created_at, updatedAt: r.updated_at,
      retrievals: this.h.get('SELECT COUNT(*) n FROM memory_uses WHERE document_id=?', r.id).n };
    if (!full) return d;
    return { ...d, body: r.body,
      revisions: this.h.all('SELECT revision, name, sha256, bytes, changed_at FROM library_revisions WHERE document_id=? ORDER BY revision DESC', r.id)
        .map(v => ({ revision: v.revision, name: v.name, sha256: v.sha256, bytes: v.bytes, at: v.changed_at })) };
  }
  get(id) { return this.map(this.row(id), true); }
  // The text of one earlier wording, for the owner to read.
  wording(id, revision) {
    const d = this.row(id);
    if (revision === d.revision) return { revision, name: d.name, body: d.body };
    const v = Number.isSafeInteger(revision) && this.h.get('SELECT revision, name, body FROM library_revisions WHERE document_id=? AND revision=?', d.id, revision);
    if (!v) throw Error('That wording is not kept.');
    return { revision: v.revision, name: v.name, body: v.body };
  }
  list({ scope = null, ownerId = null, kind = null } = {}) {
    if (scope != null && !SCOPES.includes(scope)) throw Error('A shelf is agent, department, project or colony.');
    if (kind != null) kindOf(kind);
    const owner = scope == null || scope === 'colony' || !ownerId ? null : this.h.memory.owner(scope, ownerId).id;
    const rows = this.h.all(`SELECT * FROM library_documents WHERE (?1 IS NULL OR scope=?1) AND (?2 IS NULL OR owner_id=?2) AND (?3 IS NULL OR kind=?3)
      ORDER BY updated_at DESC, id LIMIT ${LIMITS.documents}`, scope, owner, kind);
    return { documents: rows.map(r => this.map(r)), kinds: KINDS, limits: { documents: LIMITS.documents, kb: LIMITS.bytes / 1024, revisions: LIMITS.revisions },
      total: this.h.get('SELECT COUNT(*) n FROM library_documents').n,
      // Parts taken in before the library existed that could not be filed as a record.
      loose: this.h.get("SELECT COUNT(*) n FROM memories WHERE source='document' AND document_id IS NULL").n };
  }
  byName(scope, ownerId, name) {
    return this.h.get('SELECT * FROM library_documents WHERE scope=? AND owner_id IS ? AND lower(name)=lower(?) ORDER BY created_at LIMIT 1', scope, ownerId, name) ?? null;
  }
  stored() {
    return this.h.get('SELECT (SELECT COALESCE(SUM(bytes),0) FROM library_documents) + (SELECT COALESCE(SUM(bytes),0) FROM library_revisions) AS n').n;
  }
  // Room for a document of `bytes` with `parts` parts, when `freed` parts and bytes go away first.
  room(bytes, parts, freedParts = 0) {
    if (parts > LIMITS.parts) throw Error(`A document may make at most ${LIMITS.parts} memories.`);
    if (this.h.memory.count() - freedParts + parts > MAX_MEMORIES) throw Error(`A world holds at most ${MAX_MEMORIES} memories. Delete or consolidate some first.`);
    if (this.stored() + bytes > LIMITS.total) throw Error(`The library holds at most ${LIMITS.total / (1024 * 1024)} MB of text with its earlier wordings. Remove a document first.`);
  }
  writeParts(d, name, list) {
    return list.map((body, i) => this.h.memory.create({ scope: d.scope, ownerId: d.owner_id, title: partTitle(name, i, list.length), body,
      source: 'document', sourceRef: name }, { event: false, documentId: d.id }).id);
  }
  dropParts(id) {
    this.h.run('DELETE FROM memory_versions WHERE memory_id IN (SELECT id FROM memories WHERE document_id=?)', id);
    this.h.run('DELETE FROM memories WHERE document_id=?', id);
  }

  // Files a new document on a shelf. A shelf holds one document of a name.
  add(input) {
    const allowed = ['scope', 'ownerId', 'name', 'kind', 'text'];
    if (!input || typeof input !== 'object' || Object.keys(input).some(k => !allowed.includes(k))) throw Error('Invalid document.');
    const o = this.h.memory.owner(input.scope, input.ownerId ?? null);
    const name = tools.redact(cleanTitle(input.name));
    const kind = kindOf(input.kind ?? 'reference');
    const { body, redacted } = textOf(input.text);
    const list = chunks(body);
    if (!list.length) throw Error('The document is empty.');
    if (this.byName(input.scope, o.id, name)) throw Error(`This shelf already has a document named “${name}”. Revise that one, or choose another name.`);
    if (this.h.get('SELECT COUNT(*) n FROM library_documents').n >= LIMITS.documents) throw Error(`The library holds at most ${LIMITS.documents} documents. Remove one first.`);
    this.room(size(body), list.length);
    const id = randomUUID(), at = this.h.now();
    let ids = [];
    this.h.events.transaction(() => {
      this.h.run(`INSERT INTO library_documents(id,scope,owner_id,name,kind,body,sha256,bytes,parts,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)`,
        id, input.scope, o.id, name, kind, body, sha(body), size(body), list.length, at, at);
      ids = this.writeParts({ id, scope: input.scope, owner_id: o.id }, name, list);
      this.h.events.append('memory.ingested', { scope: input.scope, document: name, count: list.length, redacted });
    });
    return { ...this.get(id), ids, redacted };
  }
  // A new wording, a new name or a new type. The wording before it is kept.
  revise(id, input) {
    const allowed = ['name', 'kind', 'text'];
    if (!input || typeof input !== 'object' || Object.keys(input).some(k => !allowed.includes(k))) throw Error('Invalid document change.');
    const d = this.row(id);
    const name = input.name === undefined ? d.name : tools.redact(cleanTitle(input.name));
    const kind = input.kind === undefined ? d.kind : kindOf(input.kind);
    const next = input.text === undefined ? { body: d.body, redacted: false } : textOf(input.text);
    if (name === d.name && kind === d.kind && next.body === d.body) return { ...this.get(id), ids: [], redacted: false };
    if (name.toLowerCase() !== d.name.toLowerCase() && this.byName(d.scope, d.owner_id, name)) throw Error(`This shelf already has a document named “${name}”.`);
    const list = chunks(next.body);
    if (!list.length) throw Error('The document is empty.');
    const wording = next.body !== d.body || name !== d.name;
    // The wording kept takes the room of the one that falls off the end, if one does.
    const falls = wording ? this.h.get('SELECT COALESCE(SUM(bytes),0) n FROM library_revisions WHERE document_id=? AND revision<=?', d.id, d.revision - LIMITS.revisions).n : 0;
    if (wording) this.room(size(next.body) - falls, list.length, d.parts);
    const at = this.h.now();
    let ids = [];
    this.h.events.transaction(() => {
      if (wording) {
        this.h.run('INSERT OR REPLACE INTO library_revisions(document_id,revision,name,body,sha256,bytes,changed_at) VALUES(?,?,?,?,?,?,?)', d.id, d.revision, d.name, d.body, d.sha256, d.bytes, d.updated_at);
        this.h.run('DELETE FROM library_revisions WHERE document_id=? AND revision<=?', d.id, d.revision - LIMITS.revisions);
        this.dropParts(d.id);
        ids = this.writeParts(d, name, list);
      }
      this.h.run('UPDATE library_documents SET name=?, kind=?, body=?, sha256=?, bytes=?, parts=?, revision=?, updated_at=? WHERE id=?',
        name, kind, next.body, sha(next.body), size(next.body), list.length, d.revision + (wording ? 1 : 0), at, d.id);
      this.h.events.append('library.revised', { scope: d.scope, document: name, kind, revision: d.revision + (wording ? 1 : 0), count: list.length, redacted: next.redacted });
    });
    return { ...this.get(id), ids, redacted: next.redacted };
  }
  // The legacy way in (memory.ingest): a name already on the shelf is revised, a new one is filed.
  file({ scope, ownerId = null, name, text, kind } = {}) {
    const o = this.h.memory.owner(scope, ownerId);
    const have = this.byName(scope, o.id, tools.redact(cleanTitle(name)));
    return have ? this.revise(have.id, kind === undefined ? { text } : { text, kind }) : this.add({ scope, ownerId, name, text, kind: kind ?? 'reference' });
  }
  // Parts taken in before the library existed (memories "from document ...", with no record) are
  // filed as documents, one per shelf and name, when the owner asks. The text is the parts joined.
  // A name the shelf already holds is left alone, and so is anything past the limits.
  adopt() {
    const groups = this.h.all(`SELECT scope, owner_id, source_ref, MIN(created_at) AS c, MAX(updated_at) AS u FROM memories
      WHERE source='document' AND document_id IS NULL AND source_ref IS NOT NULL AND trim(source_ref)<>'' GROUP BY scope, owner_id, source_ref ORDER BY c`);
    let filed = 0, left = 0;
    this.h.events.transaction(() => {
      for (const g of groups) {
        const rows = this.h.all(`SELECT id, body FROM memories WHERE source='document' AND document_id IS NULL AND scope=? AND owner_id IS ? AND source_ref=? ORDER BY n`, g.scope, g.owner_id, g.source_ref);
        const body = rows.map(r => r.body).join('\n\n');
        let name = null;
        try { name = cleanTitle(g.source_ref); } catch { /* a name this code would not accept */ }
        if (name !== g.source_ref || !body.trim() || size(body) > LIMITS.bytes || rows.length > LIMITS.parts || this.byName(g.scope, g.owner_id, name)
          || this.h.get('SELECT COUNT(*) n FROM library_documents').n >= LIMITS.documents || this.stored() + size(body) > LIMITS.total) { left++; continue; }
        const id = randomUUID();
        this.h.run(`INSERT INTO library_documents(id,scope,owner_id,name,kind,body,sha256,bytes,parts,revision,created_at,updated_at) VALUES(?,?,?,?,'reference',?,?,?,?,1,?,?)`,
          id, g.scope, g.owner_id, name, body, sha(body), size(body), rows.length, g.c, g.u);
        for (const r of rows) this.h.run('UPDATE memories SET document_id=? WHERE id=?', id, r.id);
        this.h.events.append('library.filed', { scope: g.scope, document: name, count: rows.length });
        filed++;
      }
    });
    return { filed, left };
  }
  // Removal is real: the document, its earlier wordings and its parts are gone.
  remove(id) {
    const d = this.row(id);
    this.h.events.transaction(() => {
      this.dropParts(d.id);
      this.h.run('DELETE FROM library_revisions WHERE document_id=?', d.id);
      this.h.run('DELETE FROM library_documents WHERE id=?', d.id);
      this.h.events.append('library.removed', { scope: d.scope, document: d.name, count: d.parts });
    });
    return { removed: 1, parts: d.parts };
  }
  // A part was edited or deleted in the memory archive: the document follows its parts, as a new
  // wording, and goes when its last part goes. Called inside the caller's transaction.
  follow(documentId) {
    const d = this.h.get('SELECT * FROM library_documents WHERE id=?', documentId);
    if (!d) return;
    const parts = this.h.all('SELECT body FROM memories WHERE document_id=? ORDER BY n', d.id).map(r => r.body);
    if (!parts.length) {
      this.h.run('DELETE FROM library_revisions WHERE document_id=?', d.id);
      this.h.run('DELETE FROM library_documents WHERE id=?', d.id);
      this.h.events.append('library.removed', { scope: d.scope, document: d.name, count: 0 });
      return;
    }
    const body = rebuilt(d.body, parts, d.parts);
    if (body === d.body && parts.length === d.parts) return;
    this.h.run('INSERT OR REPLACE INTO library_revisions(document_id,revision,name,body,sha256,bytes,changed_at) VALUES(?,?,?,?,?,?,?)', d.id, d.revision, d.name, d.body, d.sha256, d.bytes, d.updated_at);
    this.h.run('DELETE FROM library_revisions WHERE document_id=? AND revision<=?', d.id, d.revision - LIMITS.revisions);
    this.h.run('UPDATE library_documents SET body=?, sha256=?, bytes=?, parts=?, revision=revision+1, updated_at=? WHERE id=?', body, sha(body), size(body), parts.length, this.h.now(), d.id);
    this.h.events.append('library.revised', { scope: d.scope, document: d.name, kind: d.kind, revision: d.revision + 1, count: parts.length, redacted: false });
  }
  // A whole memory layer was cleared: its documents go with it. Inside the caller's transaction.
  clearShelf(scope, ownerId) {
    for (const d of this.h.all('SELECT name, parts FROM library_documents WHERE scope=? AND owner_id IS ? ORDER BY created_at, id', scope, ownerId)) this.h.events.append('library.removed', { scope, document: d.name, count: d.parts });
    this.h.run('DELETE FROM library_revisions WHERE document_id IN (SELECT id FROM library_documents WHERE scope=? AND owner_id IS ?)', scope, ownerId);
    this.h.run('DELETE FROM library_documents WHERE scope=? AND owner_id IS ?', scope, ownerId);
  }

  // Records what a task was given. `hits` are memories as memory.map returns them. Inside the
  // caller's transaction, so the record and the task's message are written together.
  record(taskId, agentId, hits, via) {
    if (!VIAS.includes(via) || !hits.length) return 0;
    const at = this.h.now();
    const docs = new Set();
    for (const m of hits) {
      const revision = m.documentId ? this.h.get('SELECT revision FROM library_documents WHERE id=?', m.documentId)?.revision ?? null : null;
      if (m.documentId) docs.add(m.documentId);
      this.h.run('INSERT INTO memory_uses(task_id,agent_id,memory_id,version,document_id,revision,via,at) VALUES(?,?,?,?,?,?,?,?)',
        taskId, agentId, m.id, m.version, m.documentId ?? null, revision, via, at);
    }
    this.h.events.append('library.retrieved', { via, count: hits.length, documents: docs.size }, { agentId, taskId });
    return hits.length;
  }
  use(r) {
    const gone = r.title == null;
    return { memoryId: r.memory_id, title: gone ? null : r.title, version: r.version, current: gone ? null : r.current, via: r.via, at: r.at,
      taskId: r.task_id, task: r.task ?? null, agentId: r.agent_id, agent: r.agent ?? null,
      documentId: r.document_id, document: r.document ?? null, kind: r.kind ?? null, revision: r.revision, currentRevision: r.doc_revision ?? null,
      // What became of it since: still as given, reworded since, or deleted since.
      state: gone ? 'gone' : r.current !== r.version || (r.document_id && r.doc_revision !== r.revision) ? 'changed' : 'current' };
  }
  uses(where, ...args) {
    return this.h.all(`SELECT u.*, m.title, m.version AS current, d.name AS document, d.kind, d.revision AS doc_revision, t.title AS task, a.name AS agent
      FROM memory_uses u LEFT JOIN memories m ON m.id=u.memory_id LEFT JOIN library_documents d ON d.id=u.document_id
      LEFT JOIN tasks t ON t.id=u.task_id LEFT JOIN agents a ON a.id=u.agent_id ${where}`, ...args).map(r => this.use(r));
  }
  // What one task was given, in the order it was given.
  cited(taskId) {
    if (typeof taskId !== 'string' || !taskId) throw Error('Choose a task.');
    return this.uses('WHERE u.task_id=? ORDER BY u.n', taskId);
  }
  // The latest retrievals of the whole library, newest first.
  recent(limit = 20) {
    return this.uses(`ORDER BY u.n DESC LIMIT ${Math.max(1, Math.min(LIMITS.recent, Number.isInteger(limit) ? limit : 20))}`);
  }
}

// A restored backup's library is data the owner did not write through this code. A document does
// not grant anything, so it is kept when it is one this file could have written: a known shelf
// whose owner exists, a known type, text within the limits. Its hash, size and part count are
// taken again from what is really there. Anything else is unfiled: its parts stay plain memories.
function restoreLibrary(db) {
  const stamp = (x) => Number.isSafeInteger(x) && x >= 0;
  const kept = new Map();
  const unfile = (rid, id) => {
    if (typeof id === 'string') {
      db.prepare('UPDATE memories SET document_id=NULL WHERE document_id=?').run(id);
      db.prepare('DELETE FROM library_revisions WHERE document_id=?').run(id);
    }
    db.prepare('DELETE FROM library_documents WHERE rowid=?').run(rid);
  };
  const names = new Set();
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM library_documents ORDER BY created_at, id')) {
    let ok = false;
    try {
      ok = !r.bad && kept.size < LIMITS.documents && typeof r.id === 'string' && UUID.test(r.id) && SCOPES.includes(r.scope) && KINDS.includes(r.kind)
        && cleanTitle(r.name) === r.name && typeof r.body === 'string' && !!r.body.trim() && size(r.body) <= LIMITS.bytes && !r.body.includes('\u0000')
        && Number.isSafeInteger(r.revision) && r.revision >= 1 && stamp(r.created_at) && stamp(r.updated_at)
        && (r.scope === 'colony' ? r.owner_id === null : typeof r.owner_id === 'string' && !!db.prepare(`SELECT 1 FROM ${TABLE[r.scope]} WHERE id=?`).get(r.owner_id));
    } catch { ok = false; }
    if (!ok) { unfile(r.rid, r.id); continue; }
    // A part belongs to its document's own shelf; one filed elsewhere is no part of it.
    db.prepare("UPDATE memories SET document_id=NULL WHERE document_id=? AND (source<>'document' OR scope<>? OR owner_id IS NOT ?)").run(r.id, r.scope, r.owner_id);
    const parts = db.prepare('SELECT COUNT(*) n FROM memories WHERE document_id=?').get(r.id).n;
    if (!parts) { unfile(r.rid, r.id); continue; }
    // What the library shows must be what agents are handed under its name: the same words in
    // the same order, with only spacing between the parts. And one document of a name per shelf,
    // by the rule the library itself files under (byName: SQLite's lower(), which folds A to Z
    // and no other letter), so a restore never drops a document the library accepted.
    const handed = untrusted(db, 'SELECT body FROM memories WHERE document_id=? ORDER BY n', r.id).map((p) => p.body);
    const shelf = JSON.stringify([r.scope, r.owner_id, r.name.replace(/[A-Z]/g, (c) => c.toLowerCase())]);
    if (handed.some((p) => typeof p !== 'string') || !made(r.body, handed) || names.has(shelf)) { unfile(r.rid, r.id); continue; }
    names.add(shelf);
    db.prepare('UPDATE library_documents SET sha256=?, bytes=?, parts=? WHERE rowid=?').run(sha(r.body), size(r.body), parts, r.rid);
    kept.set(r.id, r);
  }
  db.exec('UPDATE memories SET document_id=NULL WHERE document_id IS NOT NULL AND document_id NOT IN (SELECT id FROM library_documents)');
  // An earlier wording is below the current revision; only the last few are kept.
  for (const v of untrusted(db, 'SELECT rowid AS rid, document_id, revision, name, body, changed_at FROM library_revisions')) {
    const d = kept.get(v.document_id);
    let ok = false;
    try {
      ok = !v.bad && !!d && Number.isSafeInteger(v.revision) && v.revision >= 1 && v.revision < d.revision && v.revision > d.revision - LIMITS.revisions - 1
        && cleanTitle(v.name) === v.name && typeof v.body === 'string' && size(v.body) <= LIMITS.bytes && stamp(v.changed_at);
    } catch { ok = false; }
    if (!ok) db.prepare('DELETE FROM library_revisions WHERE rowid=?').run(v.rid);
    else db.prepare('UPDATE library_revisions SET sha256=?, bytes=? WHERE rowid=?').run(sha(v.body), size(v.body), v.rid);
  }
  // A record of use names a task and an agent of this file; anything else is not a record.
  for (const u of untrusted(db, 'SELECT rowid AS rid, * FROM memory_uses')) {
    const ok = !u.bad && typeof u.task_id === 'string' && !!db.prepare('SELECT 1 FROM tasks WHERE id=? AND agent_id=?').get(u.task_id, u.agent_id)
      && typeof u.memory_id === 'string' && Number.isSafeInteger(u.version) && u.version >= 1 && VIAS.includes(u.via) && stamp(u.at)
      && (u.document_id === null ? u.revision === null : typeof u.document_id === 'string' && Number.isSafeInteger(u.revision) && u.revision >= 1);
    if (!ok) db.prepare('DELETE FROM memory_uses WHERE rowid=?').run(u.rid);
  }
}

module.exports = { Library, restoreLibrary, KINDS, LIMITS };
