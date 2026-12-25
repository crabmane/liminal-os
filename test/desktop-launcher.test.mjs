import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { DESKTOP_APP_IDS } from '../src/ui/desktop-panel.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const display = require('../src/core/display.js');
const { tempDir } = require('./tempdir.js');

const until = async (ok, label) => {
  for (let i = 0; i < 400; i++) {
    const v = ok();
    if (v) return v;
    await new Promise(r => setTimeout(r, 5));
  }
  assert.fail(label);
};

test('desktop pins are bounded data-only application IDs, not commands or authority', () => {
  const dir = tempDir('liminal-desktop-prefs-');
  const file = path.join(dir, display.FILE);
  const before = display.save(dir, { scale: 150, motion: 'reduce', desktopPins: ['office', 'memory'] });
  assert.deepEqual(DESKTOP_APP_IDS, display.DESKTOP_APP_IDS);
  assert.equal(new Set(DESKTOP_APP_IDS).size, DESKTOP_APP_IDS.length);
  assert.deepEqual(display.load(dir).desktopPins, ['office', 'memory']);
  for (const malformed of ['memory', null, {}, ['some-app'], ['memory', 'memory'], ['file:///tmp/private'], ['https://example.com'], [{ id: 'office', permission: 'shell' }], new Array(1), Array(200).fill('memory')]) {
    const merged = display.merge(before, { desktopPins: malformed });
    assert.deepEqual(merged, before, 'malformed requests keep the previous valid list');
    assert.deepEqual(display.normalize({ desktopPins: malformed }).desktopPins, [], 'malformed disk records fail closed');
  }
  const next = ['server'];
  const merged = display.merge(before, { desktopPins: next, unknown: true });
  next.push('command');
  assert.deepEqual(merged.desktopPins, ['server'], 'save copies the caller-owned list');
  assert.equal(merged.scale, 150);
  assert.equal(merged.motion, 'reduce');
  assert.equal('unknown' in merged, false);
  assert.deepEqual(display.merge(merged, { lighting: 'day' }).desktopPins, ['server'], 'other display changes preserve pins');
  assert.deepEqual(display.merge(merged, { desktopPins: [] }).desktopPins, [], 'can clear the list explicitly');
  // Existing profiles contain no pin field and continue loading. A corrupt field
  // does not discard the other legitimate display preferences.
  fs.writeFileSync(file, JSON.stringify({ scale: 125, motion: 'reduce', desktopPins: ['office', 'https://evil.invalid'] }));
  assert.deepEqual(display.load(dir).desktopPins, []);
  assert.equal(display.load(dir).scale, 125);
  fs.writeFileSync(file, JSON.stringify({ scale: 125 }));
  assert.deepEqual(display.load(dir).desktopPins, []);
  assert.equal(display.load(dir).scale, 125);
});

test('actual app launcher opens existing office, Archive and Command Mode; only pins write display preferences, retained on fresh renderer and profile reopen', async (t) => {
  keepGlobals(t,'window','document');
  const root = tempDir('liminal-desktop-');
  const world = { id: 'desktop-world', root, paused: true };
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => hub.closeAll());
  const actions = hub.actions(() => world);
  const employee = actions.harnessAgentCreate({ name: 'Alex', profession: 'Archivist', provider: { kind: 'scripted' } });
  actions.harnessProjectCreate({ name: 'Local test desk' });
  actions.harnessMemoryCreate({ scope: 'colony', title: 'Actual local archive entry', body: 'An existing saved document.' });
  const before = actions.harnessState();
  const writes = [];
  const calls = [];
  let failWrite = false, failRead = false;
  let passiveUpdate;
  let holdHarness, enteredHarness;
  async function start(id) {
    const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
    let focused = null;
    Object.assign(globalThis,{window,document:window.document});
    window.Element.prototype.focus = function () { focused = this; };
    Object.defineProperty(window.document,'activeElement',{configurable:true,get:()=>focused});
    window.mall = {
      call: async (name, ...args) => {
        calls.push(name);
        if (name === 'summary') return {worldId:world.id,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused:true,events:[]};
        if (name === 'displayGet') {
          if (failRead) throw Error('test: preferences could not be read');
          return { prefs: display.load(root), gpu: { drawing: true } };
        }
        if (name === 'displaySet') {
          if (failWrite) throw Error('test: preferences could not be saved');
          writes.push(args[0]);
          const changed = display.save(root, display.merge(display.load(root), args[0]));
          return { prefs: changed, gpu: { drawing: true } };
        }
        if(name==='harnessState' && holdHarness){enteredHarness();await holdHarness;}
        if (Object.hasOwn(actions,name)) return actions[name](...args);
        throw Error('unexpected '+name);
      },
      onUpdate: fn => { passiveUpdate = fn; },
      onHarness: () => {},
    };
    await import('../src/ui/app.mjs?desktop-'+id);
    const panel = document.getElementById('panel');
    const desktop = async () => {
      document.getElementById('desktop-open').click();
      return until(() => panel.querySelector('.station-desktop'), 'desktop opened via real dock');
    };
    const launch = id => panel.querySelector('[data-launch-app="'+id+'"]');
    const pin = id => panel.querySelector('[data-pin-app="'+id+'"]');
    const btn = label => [...panel.querySelectorAll('button')].find(b => b.textContent === label);
    return { window, panel, desktop, launch, pin, btn };
  }
  const first = await start('initial');
  // The physical Nexus route opens the very same launcher as the always-visible dock.
  first.btn('Calculator').click();
  await until(()=>first.panel.querySelector('.station-calculator'),'calculator opens directly at the physical Nexus');
  first.btn('Back to colony map').click();
  first.btn('Station desktop').click();
  await until(()=>first.panel.querySelector('.station-desktop'),'desktop opened at the physical Nexus');
  first.btn('Back to colony map').click();
  const launcher = await first.desktop();
  assert.equal(first.panel.querySelector('h2').textContent, 'Station desktop · application launcher');
  assert.deepEqual([...launcher.querySelectorAll('[data-launch-app]')].map(b=>b.dataset.launchApp), DESKTOP_APP_IDS);
  assert.equal([...launcher.querySelectorAll('[data-launch-app]')].every(b=>!b.disabled && b.getAttribute('aria-label')),true);
  assert.match(launcher.textContent,/Opening an app never starts a task/);
  assert.match(launcher.textContent,/simulation/);
  assert.match(launcher.textContent,/fictional mystery/);
  assert.equal(writes.length,0,'opening the launcher writes nothing');
  first.pin('memory').focus();
  first.pin('memory').click();
  await until(()=>first.pin('memory').getAttribute('aria-pressed')==='true','pin saved');
  assert.deepEqual(display.load(root).desktopPins,['memory']);
  assert.deepEqual(writes,[{ desktopPins:['memory'] }]);
  await passiveUpdate();
  assert.equal(first.panel.querySelector('.station-desktop'),launcher,'passive state refresh does not rebuild the launcher');
  assert.equal(document.activeElement,first.pin('memory'),'refresh preserves keyboard focus');
  first.btn('Show pinned only').click();
  assert.deepEqual([...launcher.querySelectorAll('[data-app]')].filter(c=>!c.hidden).map(c=>c.dataset.app),['memory']);
  first.btn('Show all applications').click();
  assert.equal([...launcher.querySelectorAll('[data-app]')].filter(c=>!c.hidden).length,DESKTOP_APP_IDS.length);
  first.pin('office').click();
  await until(()=>first.pin('office').getAttribute('aria-pressed')==='true','second pin saved');
  assert.deepEqual(display.load(root).desktopPins,['memory','office']);
  // Failed user save cannot display a false pin or hide the launcher.
  failWrite=true;
  first.pin('server').click();
  await until(()=>launcher.textContent.includes('Pins could not be saved'),'save error shown');
  assert.equal(first.pin('server').getAttribute('aria-pressed'),'false');
  assert.deepEqual(display.load(root).desktopPins,['memory','office']);
  failWrite=false;

  first.launch('memory').click();
  await until(()=>first.panel.querySelector('.memory-list'),'actual Memory Archive');
  assert.match(first.panel.textContent,/Actual local archive entry/);
  assert.equal(first.panel.querySelector('h2').textContent,'Memory Archive · colony memory');
  await first.desktop();
  first.launch('office').click();
  await until(()=>first.panel.querySelector('.employee-office'),'actual office panel');
  assert.match(first.panel.textContent,/desk is vacant/);
  await first.desktop();
  first.launch('command').click();
  await until(()=>first.panel.querySelector('[aria-label="Task goal"]'),'actual Command Mode');
  assert.match(first.panel.textContent,/Alex/);
  first.btn('Back to colony map').click();
  assert.equal(document.querySelector('#mall-map[data-mode="colony"]')!=null,true);
  assert.equal(first.panel.querySelector('.station-desktop'),null);
  assert.equal(actions.harnessState().tasks.length,before.tasks.length,'launching applications never starts tasks');
  assert.deepEqual(actions.harnessState().approvals,before.approvals,'launching applications grants nothing');
  assert.equal(actions.harnessOffice().assignment,null,'launching office does not assign it');
  assert.equal(actions.harnessState().agents[0].id,employee.id);

  // A new DOM/app module gets the pins from the real saved file, not a global
  // renderer variable. Neither the launcher nor its filter opens automatically.
  const second = await start('reopen');
  assert.equal(second.panel.querySelector('.station-desktop'),null);
  await second.desktop();
  assert.equal(second.pin('memory').getAttribute('aria-pressed'),'true');
  assert.equal(second.pin('office').getAttribute('aria-pressed'),'true');
  assert.equal(second.pin('server').getAttribute('aria-pressed'),'false');
  second.btn('Show pinned only').click();
  second.pin('office').focus();
  second.pin('office').click();
  await until(()=>second.pin('office').getAttribute('aria-pressed')==='false','unpin saved');
  assert.equal(second.panel.querySelector('[data-app="office"]').hidden,true);
  assert.equal(document.activeElement,second.btn('Show all applications'),'focus is moved before the card is hidden');
  second.pin('memory').click();
  await until(()=>second.pin('memory').getAttribute('aria-pressed')==='false','last unpin saved');
  assert.match(second.panel.textContent,/No pinned applications/);
  assert.deepEqual(display.load(root).desktopPins,[]);
  second.btn('Show all applications').click();
  assert.equal(second.panel.querySelector('[data-app="office"]').hidden,false);

  // With the preferences API temporarily unavailable, essential software is still reachable.
  failRead=true;
  second.btn('Back to colony map').click();
  await second.desktop();
  assert.match(second.panel.textContent,/Preferences are unavailable/);
  assert.equal(second.pin('office').disabled,true);
  assert.equal(second.launch('office').disabled,false);
  second.launch('office').click();
  await until(()=>second.panel.querySelector('.employee-office'),'office is still accessible');
  failRead=false;
  await second.desktop();
  const oldLauncher = second.launch('calculator');
  second.pin('calculator').click();
  await until(()=>second.pin('calculator').getAttribute('aria-pressed')==='true','calculator pin persisted');
  assert.deepEqual(display.load(root).desktopPins,['calculator']);
  oldLauncher.click();
  const calculator = await until(()=>second.panel.querySelector('.station-calculator'),'actual Calculator from Station desktop');
  assert.equal(second.panel.querySelector('h2').textContent,'Calculator · local arithmetic');
  const field=calculator.querySelector('#calculator-expression'), form=calculator.querySelector('form');
  const result=calculator.querySelector('[data-calculator-result]');
  assert.equal(calculator.querySelector('label').getAttribute('for'),field.id);
  assert.equal(result.getAttribute('role'),'status');
  assert.equal(form.querySelector('button').getAttribute('type'),'submit');
  const submit=()=>form.dispatchEvent(new second.window.Event('submit',{bubbles:true,cancelable:true}));
  const inputsBefore=calls.length;
  field.value='(7.5+2.5)*-2'; submit();
  assert.equal(result.textContent,'Result: -20');
  assert.equal(field.getAttribute('aria-invalid'),null);
  field.value='1/0'; field.dispatchEvent(new second.window.Event('input',{bubbles:true}));
  assert.equal(result.textContent,'No calculation yet.');
  submit();
  assert.match(result.textContent,/Cannot divide by zero/);
  assert.equal(field.getAttribute('aria-invalid'),'true');
  calculator.querySelector('button[type=button]').click();
  assert.equal(field.value,''); assert.equal(result.textContent,'No calculation yet.');
  assert.equal(field.getAttribute('aria-invalid'),null);
  assert.equal(document.activeElement,field);
  assert.equal(calls.length,inputsBefore,'arithmetic, editing and clearing make no IPC calls');
  field.value='3+4';
  await passiveUpdate();
  assert.equal(second.panel.querySelector('.station-calculator'),calculator,'passive refresh preserves the draft');
  assert.equal(field.value,'3+4');
  assert.equal(document.activeElement,field);
  second.btn('Back to colony map').click();
  assert.equal(field.value,'','old expression scrubbed immediately on route departure');
  oldLauncher.click(); submit();
  assert.equal(second.panel.querySelector('.station-calculator'),null,'detached launcher cannot navigate');
  assert.equal(result.textContent,'No calculation yet.','detached form cannot calculate');
  await second.desktop();
  second.launch('calculator').click();
  const reopened=await until(()=>second.panel.querySelector('.station-calculator'),'calculator reopened');
  assert.equal(reopened.querySelector('input').value,'','reopening never restores history or expression');
  assert.equal(reopened.querySelector('[data-calculator-result]').textContent,'No calculation yet.');
  const staleField=reopened.querySelector('input'); staleField.value='987654321+1';
  const staleForm=reopened.querySelector('form'); staleForm.dispatchEvent(new second.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(reopened.querySelector('[data-calculator-result]').textContent,'Result: 987654322');
  let release; holdHarness=new Promise(resolve=>{release=resolve});
  const entered=new Promise(resolve=>{enteredHarness=resolve});
  world.id='other-world';
  const refresh=passiveUpdate();
  await entered;
  try {
    assert.equal(Boolean(second.panel.querySelector('.station-calculator')),false,'old result must be removed before held harness refresh');
    assert.equal(staleField.value,'','old expression scrubbed before harness refresh');
    assert.equal(reopened.querySelector('[data-calculator-result]').textContent,'No calculation yet.','old result scrubbed before harness refresh');
    staleField.value='1+2';
    staleForm.dispatchEvent(new second.window.Event('submit',{bubbles:true,cancelable:true}));
    assert.equal(reopened.querySelector('[data-calculator-result]').textContent,'No calculation yet.','stale form cannot evaluate during refresh');
  } finally {release(); await refresh;}

  assert.equal(second.panel.querySelector('.station-calculator'),null,'world change closes the calculator');

});
