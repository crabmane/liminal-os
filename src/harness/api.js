'use strict';
// Routes of the headless API over one world's Harness and Runner. server.js serves them on
// loopback with the world's token; this file only maps requests onto harness calls.
const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const at = (p) => new RegExp('^/v1/' + p.replace(/:id/g, ID) + '$');

function object(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Send a JSON object.');
  return body;
}
function int(raw, fallback) {
  if (raw == null || raw === '') return fallback;
  if (!/^\d{1,15}$/.test(raw)) throw Error('Numbers in the query must be whole numbers.');
  return Number(raw);
}

function routes(h, runner) {
  return [
    { method: 'GET', path: at('state'), run: () => ({ ...h.state(), runner: runner.status() }) },
    { method: 'GET', path: at('events'), run: (m, b, url) => h.events.list({ after: int(url.searchParams.get('after'), 0), limit: int(url.searchParams.get('limit'), 200), taskId: url.searchParams.get('task') || null }) },
    { method: 'POST', path: at('agents'), run: (m, b) => h.createAgent(object(b)) },
    { method: 'POST', path: at('agents/:id'), run: (m, b) => h.updateAgent(m[1], object(b)) },
    { method: 'POST', path: at('projects'), run: (m, b) => h.createProject(object(b)) },
    { method: 'POST', path: at('tasks'), run: (m, b) => {
      const input = object(b);
      if ('parentId' in input) throw Error('Sub-tasks are made by agents with the delegate tool.');
      return h.createTask(input);
    } },
    { method: 'GET', path: at('tasks/:id'), run: (m) => ({ ...h.task(m[1]), messages: h.messages(m[1]) }) },
    { method: 'POST', path: at('tasks/:id/cancel'), run: (m) => ({ cancelled: runner.cancel(m[1]) }) },
    { method: 'POST', path: at('approvals/:id'), run: (m, b) => h.decide(m[1], object(b).decision) },
    { method: 'POST', path: at('stop'), run: () => { runner.stopAll(); return runner.status(); } },
    { method: 'POST', path: at('resume'), run: () => { runner.resume(); return runner.status(); } },
  ];
}

module.exports = { routes };
