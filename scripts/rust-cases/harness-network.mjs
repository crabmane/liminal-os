// The runner with models that are asked over HTTP: two tasks at once, a route that moves on, stopping
// and cancelling while a model is asked, what is kept while the database takes no writes, and the
// Model Lab's check. The models are a stand-in on this computer.
import { $, say, use, scripted, local, agent, project, task, wired } from './lib/harness-world.mjs';
import { http, HERE, DEAD } from './lib/stand-in.mjs';
const O = (host, model = 'tide:1b') => ({ kind: 'ollama', model, endpoint: `http://${host}` }), C = (host, more) => ({ kind: 'openai-compatible', model: 'own', endpoint: `http://${host}/v1`, keyEnv: 'MADE_UP_KEY', ...more });
const from = (content, calls, more = {}) => ({ ...http(200, { model: 'tide:1b', message: { role: 'assistant', content, ...(calls ? { tool_calls: calls.map(([name, args]) => ({ function: { name, arguments: args } })) } : {}) }, prompt_eval_count: 30, eval_count: 5 }), ...more });
const tell = (content) => http(200, { model: 'own-1', choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 40, completion_tokens: 6 } });
const late = (a, pause, match) => ({ raw: '', rest: a.raw, pause, match });
const set = (who, list, more) => ['models.setFallbacks', [$(who + '.id'), list, 0, ...(more ? [more] : [])]], check = (who, more = {}) => ['models.check', [$(who + '.id'), { env: { MADE_UP_KEY: 'made-up-key' }, ...more }]];
const big = 'word '.repeat(3500);
const held = (name, first, ...rest) => ({ name, steps: [agent('a', 'Ada', local), project, task('t', 'a'), ['queueAll', [first, ...rest]], ['held'], ['news'], ['rows', ['SELECT state, output FROM tool_calls']], ['rows', ['SELECT title, body FROM memories WHERE kind<>\'result\'']]] });
export default wired([
  { name: 'a route that moves on, and a tool', steps: [agent('a', 'Ada', O(DEAD)), project, set('a', [C(HERE), O(HERE)]), task('t', 'a'), ['@write', ['world/workspaces/tide-tables/a.md', 'High water 04:10.']],
    ['serve', http(503, 'busy'), from('Reading.', [['read_file', { path: 'a.md' }]]), tell('High water is at 04:10.')], ['run'], ['asked'], ['news'], ['models.moved'], ['serve', http(401, { error: 'no' })], task('u', 'a'), ['run'], ['asked'], ['news']] },
  { name: 'two at once, one for each agent', steps: [agent('a', 'Ada', O(HERE)), agent('b', 'Bo', O(HERE)), agent('c', 'Cy', scripted(say('Read from a script.'))), project, task('one', 'a'), task('two', 'a'), task('three', 'b'), task('four', 'c'),
    ['serve', late(from('First.'), 500, 'table for one'), from('Third.', null, { match: 'table for three' }), late(from('Second.'), 0, 'table for two')], ['run'], ['asked'], ['news']] },
  { name: 'a check of one agent holds up no other', steps: [agent('a', 'Ada', scripted(use('run_check', { name: 'slow' }), say('It passed.'))), agent('b', 'Bo', O(HERE)), project, ['dev.saveCheck', [null, { projectId: $('p.id'), name: 'slow', program: 'sh', args: ['-c', 'sleep 0.7; echo ran'], ask: false }]], task('one', 'a'), task('two', 'b'), ['serve', from('Meanwhile.')], ['run'], ['news']] },
  { name: 'stopped while a model is asked', steps: [agent('a', 'Ada', O(HERE)), agent('b', 'Bo', C(HERE)), project, task('one', 'a'), task('two', 'b'), ['serve', { raw: '', open: true }, { raw: '', open: true }, from('Then.', null, { match: '"options"' }), { ...tell('Then too.'), match: '"stream"' }], ['stopDuring', [2]]] },
  { name: 'cancelled by another window while a model is asked', steps: [agent('a', 'Ada', O(HERE)), project, task('one', 'a'), task('two', 'a'), ['serve', { raw: '', open: true }, from('The next.')], ['cancelDuring', [$('one.id')]], ['news']] },
  held('a reply is kept while nothing can be saved', { refuse: true, text: 'Kept.' }),
  held('a reply that does not fit is kept', { fill: true, text: 'Kept. ' + big }),
  held('what a kept reply asks for is done afterwards', { refuse: true, text: 'Listing.', calls: [{ id: 'c1', name: 'list_files', arguments: {} }] }, { text: 'Done.' }),
  held('a model that could not be reached is noted afterwards', { refuse: true, error: 'No answer.', unreachable: true }),
  { name: 'stopping keeps a reply that waits', steps: [agent('a', 'Ada', local), project, task('t', 'a'), ['queueAll', [{ refuse: true, text: 'Listing.', calls: [{ id: 'c1', name: 'list_files', arguments: {} }] }]], ['held', [true]], ['rows', ['SELECT state FROM tool_calls']], ['rows', ['SELECT role FROM (SELECT json_extract(body, \'$.role\') role FROM messages)']]] },
  { name: 'whether the models of a route can be reached', steps: [agent('a', 'Ada', O(DEAD)), agent('b', 'Bo', scripted(say('x'))), set('a', [O(HERE), C(HERE), { kind: 'claude-code', model: '' }], { allowOffDevice: true }), ['serve', http(200, { models: [{ name: 'tide:1b' }] }), http(200, { data: [{ id: 'own' }] })], check('a'), ['asked'], ['news'],
    ['serve', http(200, { models: [] })], check('a', { env: {} }), ['news'], check('b'), ['models.check', ['nobody']], ['@sql', ['world/harness.db', `UPDATE agents SET provider='{"kind":"ollama","model":"x:cloud"}', fallbacks='[7]' WHERE name='Ada'`]], check('a'), ['news'], ['integrations', [{ MADE_UP_KEY: 'x' }]]] },
]);
