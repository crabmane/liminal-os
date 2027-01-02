// The Station Finder's lists, order and phrases, and its calculator: pure functions of what is typed.
import { directory, matches, panelCommand } from '../../src/ui/station-finder.mjs';
import { commandCalculation } from '../../src/ui/calculator.mjs';
import { rideCard } from '../../src/ui/colony-map.mjs';
const crew = [
  { id: 'a1', label: 'Ada', role: 'Builder', status: 'active' }, { id: 'b2', label: 'Kit Åström', role: 'Reviewer', status: 'idle', offDuty: { district: 'mall', doing: 'window shopping' } },
  { id: 'h:1', label: 'June', role: 'Agent', agent: true, profession: 'Archivist', state: 'waiting', status: 'idle', scripted: true }, { id: 'h:2', label: 'Memory', role: 'Agent', agent: true, profession: 'Engineer', state: 'thinking', status: 'active' },
];
const at = { crew, pins: ['treasury', 'memory'], from: 'mall' };
const shape = (e) => ({ key: e.key, code: e.code, label: e.label, detail: e.detail, pinned: e.pinned, stop: e.stop?.id ?? null, card: e.plan ? (({ legs, total }) => ({ legs, total }))(rideCard(e.plan)) : null });
const find = (query, recent = [], where = at) => ['find', [where, query, recent]];
export default {
  open: () => ({}),
  call(_, op, a) {
    if (op === 'sum') return commandCalculation(a[0]);
    if (op === 'phrase') return panelCommand(a[0]);
    if (op === 'find') return matches(directory(a[0]), a[1], a[2]).map((e) => e.key);
    if (op === 'entries') return directory(a[0]).map(shape);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'everything that can be found, and the way there', steps: [['entries', [at]], ['entries', [{ ...at, from: 'nexus', pins: [] }]], ['entries', [{ ...at, riding: true }]], ['entries', [{ from: 'hypernet' }]]] },
    { name: 'what is found and in which order', steps: ['', ' ', 'mem', 'memory', 'MEM', 'TRS', '08', '#08', '# 08', '#', '@', '>', '@kit', 'åström', 'astrom', 'ＭＥＭ', 'mall', 'the mall', 'mall the', 'vaporwave', 'websites', 'no such station', 'june scripted', 'off duty', '>june', '@ada', 'approval', 'o', '#archive', '>>', '@@kit', 'ﬁ', 'command mode', 'é'].map((q) => find(q))
      .concat([find('mem', ['Crew:h:2']), find('', ['District:archive', 'App:command', 'App:memory']), find('o', ['App:office', 'App:outbox']), find('mem', [], { ...at, pins: [] })]) },
    { name: 'phrases that open a panel', steps: ['open treasury', ' Open  Planning\tRoom ', 'OPEN approval office', 'open memory archive', 'open', 'open ', 'open the door', 'open treasury!', 'open treasury\n', 'opening', 'reopen treasury', 'open 1', 'open ' + 'a'.repeat(96), 'open trésor', ''].map((q) => ['phrase', [q]]) },
    { name: 'sums', steps: ['=1+2*3', ' \t= (1+2)*3', '=2+2=4', '1+1', '=', '= ', '=1/3', '=-2--3', '=−4×2÷8', '=+-+5', '=.5+5.', '=0.1+0.2', '=1/0', '=0/5', '=-0', '=1e5', '=0x10', '=2(3)', '=(1', '=1)', '=1 2', '=1,5', '=' + '9'.repeat(101), '=1' + '0'.repeat(100), '=1' + '0'.repeat(100) + '*10', '=' + '('.repeat(32) + '1' + ')'.repeat(32), '=' + '('.repeat(33) + '1' + ')'.repeat(33), '=' + '-'.repeat(32) + '1', '=' + '-'.repeat(33) + '1',
      '=' + '1'.repeat(255), '=' + '1'.repeat(256), '=1\n', '=1+\u00a02', '=0.' + '0'.repeat(200) + '1*0.' + '0'.repeat(30) + '1', '=0.' + '0'.repeat(180) + '1/1' + '0'.repeat(60), '=100000000000000000000000', '=1/1000000000', '=123456789012345678', '=abc', '=.', '=5%2'].map((q) => ['sum', [q]]) },
    { name: 'units', steps: ['=1 m to cm', '=1 m to kg', '=5 km to mi', '=1 in to mm', '=(2+3) ft to in', '=72 F to C', '=100 C to F', '=0 K to C', '=-40 C to F', '=-40 F to C', '=1 GiB to MB', '=1 TB to TiB', '=1 b to B', '=1 M to cm', '=1 m to m', '=1/3 m to m', '=0 m to km', '=1 lb to oz', '=16 oz to lb', '=1 m  to\tcm  ', '=1m to cm', '=m to cm', '= m to cm', '=x m to cm', '=1 m to', '=1 m to cm to mm', '=1/0 m to cm', '=1 toString to m', '=1 m to constructor', '=1 to to to', '=100000000000000.5 m to m', '=1000000000000005 mm to m', '=1' + '0'.repeat(99) + ' km to mm', '=3 yd to m', '=0.' + '0'.repeat(200) + '1 mm to km', '=98.6 F to C', '=1 kg to lb', '=20 C to K', '=1 mg to kg', '=1 g to mg'].map((q) => ['sum', [q]]) },
  ],
};
