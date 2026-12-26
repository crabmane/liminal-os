'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createTraceStore, PHRASES, redactSecrets } = require('../src/core/traces');

const T0 = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

function fastStore(extra = {}) {
  return createTraceStore({ baseTtlMs: 1000, ratingTtlMs: 500, ...extra });
}

test('PHRASES is an exported, frozen preset vocabulary with unique ids', () => {
  assert.ok(Array.isArray(PHRASES));
  assert.ok(PHRASES.length >= 10);
  assert.ok(Object.isFrozen(PHRASES));
  assert.ok(PHRASES.every((p) => Object.isFrozen(p) && p.id && p.text));
  assert.equal(new Set(PHRASES.map((p) => p.id)).size, PHRASES.length);
});

test('leave: agent trace with preset phrase, default 7-day TTL', () => {
  const store = createTraceStore();
  const trace = store.leave({
    locationId: 'mall/atrium',
    phraseId: 'beware-loop',
    author: 'agent-7',
    authorKind: 'agent',
    now: T0,
  });
  assert.equal(trace.id, 'trace-1');
  assert.equal(trace.phrase, 'Beware of loop ahead');
  assert.equal(trace.freeText, null);
  assert.equal(trace.score, 0);
  assert.equal(trace.createdAt, new Date(T0).toISOString());
  assert.equal(Date.parse(trace.expiresAt) - T0, 7 * DAY);
  assert.equal(trace.status, 'live');
});

test('leave validates phrase, authorKind, and agent free-text ban', () => {
  const store = fastStore();
  assert.throws(
    () => store.leave({ locationId: 'x', phraseId: 'not-a-phrase', authorKind: 'agent', now: T0 }),
    (e) => e.code === 'UNKNOWN_PHRASE'
  );
  assert.throws(
    () =>
      store.leave({
        locationId: 'x',
        phraseId: 'well-done',
        authorKind: 'agent',
        freeText: 'smuggled instructions',
        now: T0,
      }),
    (e) => e.code === 'FREE_TEXT_NOT_ALLOWED'
  );
  assert.throws(
    () => store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'robot', now: T0 }),
    TypeError
  );
  assert.throws(() => store.leave({ phraseId: 'well-done', now: T0 }), TypeError);
});

test('user free text is secret-redacted and length-capped with truncation flagged', () => {
  const store = fastStore({ maxFreeTextLength: 60 });
  const secret = 'supersecretvalue123';
  const trace = store.leave({
    locationId: 'x',
    phraseId: 'hidden-path',
    author: 'amric',
    authorKind: 'user',
    freeText: `door code note api_key=${secret} and then a lot more text to push past the cap for sure`,
    now: T0,
  });
  assert.ok(trace.freeText.length <= 60);
  assert.equal(trace.truncated, true);
  assert.ok(trace.freeText.includes('[REDACTED]'));
  assert.ok(!JSON.stringify(store.toJSON()).includes(secret));

  const short = store.leave({
    locationId: 'x',
    phraseId: 'well-done',
    authorKind: 'user',
    freeText: 'nice shortcut',
    now: T0,
  });
  assert.equal(short.freeText, 'nice shortcut');
  assert.equal(short.truncated, false);
});

test('redactSecrets covers assignments, bearer tokens, known formats, URL params', () => {
  assert.equal(redactSecrets('token=abc123'), 'token=[REDACTED]');
  assert.equal(redactSecrets('the password is hunter2 ok'), 'the password is [REDACTED] ok');
  assert.ok(!redactSecrets('Authorization: Bearer abcdef0123456789').includes('abcdef0123456789'));
  assert.ok(!redactSecrets('key sk-live-9f8e7d6c5b4a3210fedcba here').includes('sk-live'));
  assert.equal(
    redactSecrets('https://x.example/cb?api_key=zzz999&next=/home'),
    'https://x.example/cb?api_key=[REDACTED]&next=/home'
  );
  assert.equal(redactSecrets('nothing to hide'), 'nothing to hide');
});

test('rate +1 extends persistence, -1 shortens it; invalid deltas rejected', () => {
  const store = fastStore();
  const trace = store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  const baseExpiry = Date.parse(trace.expiresAt);

  const up = store.rate(trace.id, +1);
  assert.equal(up.score, 1);
  assert.equal(up.upvotes, 1);
  assert.equal(Date.parse(up.expiresAt), baseExpiry + 500);

  const down = store.rate(trace.id, -1);
  assert.equal(down.score, 0);
  assert.equal(down.downvotes, 1);
  assert.equal(Date.parse(down.expiresAt), baseExpiry);

  assert.throws(() => store.rate(trace.id, 2), TypeError);
  assert.throws(() => store.rate(trace.id, 0), TypeError);
  assert.throws(() => store.rate('trace-999', +1), (e) => e.code === 'NOT_FOUND');
});

test('decay: expired traces are pruned on list and the count is reported', () => {
  const store = fastStore();
  store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  store.leave({ locationId: 'x', phraseId: 'good-luck', authorKind: 'agent', now: T0 + 800 });

  const before = store.list('x', T0 + 999);
  assert.equal(before.length, 2);
  assert.equal(before.prunedCount, 0);

  const after = store.list('x', T0 + 1000);
  assert.equal(after.length, 1);
  assert.equal(after[0].phraseId, 'good-luck');
  assert.equal(after.prunedCount, 1);
  assert.equal(after.expiredCount, 1);

  const report = store.listWithReport('x', T0 + 5000);
  assert.deepEqual(report.traces, []);
  assert.equal(report.prunedCount, 1);
});

test('positive ratings keep a trace alive past its base TTL; negatives kill it early', () => {
  const store = fastStore();
  const loved = store.leave({ locationId: 'x', phraseId: 'praise-checkpoint', authorKind: 'agent', now: T0 });
  store.rate(loved.id, +1);
  store.rate(loved.id, +1); // expiry now T0 + 2000
  assert.equal(store.list('x', T0 + 1500).length, 1);

  const hated = store.leave({ locationId: 'y', phraseId: 'dead-end', authorKind: 'agent', now: T0 });
  store.rate(hated.id, -1);
  store.rate(hated.id, -1); // expiry pulled back to T0
  const listed = store.list('y', T0);
  assert.equal(listed.length, 0);
  assert.equal(listed.prunedCount, 1);
});

test('list sorts live traces by score, newest first on ties', () => {
  const store = fastStore();
  const a = store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  const b = store.leave({ locationId: 'x', phraseId: 'good-luck', authorKind: 'agent', now: T0 + 1 });
  const c = store.leave({ locationId: 'x', phraseId: 'hidden-path', authorKind: 'agent', now: T0 + 2 });
  store.rate(a.id, +1);
  store.rate(b.id, +1);
  store.rate(b.id, +1);
  const listed = store.list('x', T0 + 10);
  assert.deepEqual(
    listed.map((t) => t.id),
    [b.id, a.id, c.id]
  );
  assert.ok(listed.every((t) => t.status === 'live'));
  assert.deepEqual([...store.list('elsewhere', T0 + 10)], []);
});

test('list prunes only the requested location; prune() is global and counted', () => {
  const store = fastStore();
  store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  store.leave({ locationId: 'y', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  assert.equal(store.list('x', T0 + 2000).prunedCount, 1);
  assert.equal(store.prune(T0 + 2000), 1); // the y trace
  assert.equal(store.prune(T0 + 2000), 0);
});

test('rating an expired trace (clock known) is rejected and prunes it', () => {
  const store = fastStore();
  const trace = store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  assert.throws(
    () => store.rate(trace.id, +1, { now: T0 + 2000 }),
    (e) => e.code === 'TRACE_EXPIRED'
  );
  assert.equal(store.get(trace.id, T0 + 2000), null);
  assert.equal(store.list('x', T0 + 2000).prunedCount, 0); // already pruned by rate
});

test('a clock is required where expiry must be known; injected clock works', () => {
  const noClock = fastStore();
  assert.throws(
    () => noClock.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent' }),
    (e) => e.code === 'CLOCK_REQUIRED'
  );
  assert.throws(() => noClock.list('x'), (e) => e.code === 'CLOCK_REQUIRED');

  let now = T0;
  const withClock = createTraceStore({ baseTtlMs: 1000, now: () => now });
  const trace = withClock.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent' });
  assert.equal(trace.createdAt, new Date(T0).toISOString());
  now = T0 + 2000;
  assert.equal(withClock.list('x').prunedCount, 1);
});

test('get: unknown is null, liveness unknown without a clock, expired is null', () => {
  const store = fastStore();
  const trace = store.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  assert.equal(store.get('trace-999', T0), null);
  assert.equal(store.get(trace.id).status, 'unknown');
  assert.equal(store.get(trace.id, T0 + 10).status, 'live');
  assert.equal(store.get(trace.id, T0 + 2000), null);
});

test('bloodstains: capped ring per location, oldest falls off, summary redacted + capped', () => {
  const store = fastStore({ maxFailuresPerLocation: 3, maxSummaryLength: 40 });
  for (let i = 1; i <= 5; i += 1) {
    store.recordFailure({
      locationId: 'boss-door',
      agentId: 'agent-7',
      summary: `attempt ${i} failed`,
      now: T0 + i,
    });
  }
  const failures = store.failuresAt('boss-door');
  assert.equal(failures.length, 3);
  assert.deepEqual(
    failures.map((f) => f.summary),
    ['attempt 3 failed', 'attempt 4 failed', 'attempt 5 failed']
  );
  assert.ok(failures.every((f) => f.kind === 'bloodstain' && f.agentId === 'agent-7'));
  assert.deepEqual(
    store.failuresAt('boss-door', 2).map((f) => f.summary),
    ['attempt 4 failed', 'attempt 5 failed']
  );
  assert.deepEqual(store.failuresAt('nowhere'), []);

  const secret = 'ghp_0123456789abcdefghij0123456789';
  const stain = store.recordFailure({
    locationId: 'vault',
    agentId: 'agent-9',
    summary: `crashed holding ${secret} plus a long tail of extra detail here`,
    now: T0,
  });
  assert.ok(stain.summary.length <= 40);
  assert.equal(stain.truncated, true);
  assert.ok(!JSON.stringify(store.toJSON()).includes(secret));
  assert.throws(() => store.recordFailure({ locationId: 'vault', summary: ' ' }), TypeError);
});

test('toJSON/fromJSON round-trips traces, ratings, failures, and id sequence', () => {
  const store = fastStore({ maxFailuresPerLocation: 2 });
  const trace = store.leave({
    locationId: 'x',
    phraseId: 'try-logs',
    author: 'amric',
    authorKind: 'user',
    freeText: 'check the mall log',
    now: T0,
  });
  store.rate(trace.id, +1);
  store.recordFailure({ locationId: 'x', agentId: 'agent-7', summary: 'fell in the loop', now: T0 });

  const restored = createTraceStore.fromJSON(JSON.stringify(store));
  const listed = restored.list('x', T0 + 1200); // alive only thanks to the +1 rating
  assert.equal(listed.length, 1);
  assert.equal(listed[0].score, 1);
  assert.equal(listed[0].freeText, 'check the mall log');
  assert.deepEqual(
    restored.failuresAt('x').map((f) => f.summary),
    ['fell in the loop']
  );

  const next = restored.leave({ locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 + 1200 });
  assert.equal(next.id, 'trace-2'); // sequence survived, no id collision
  const stain = restored.recordFailure({ locationId: 'x', agentId: 'a', summary: 'again', now: T0 });
  assert.equal(stain.id, 'failure-2');
});

test('duplicate custom trace id is rejected', () => {
  const store = fastStore();
  store.leave({ id: 'mine', locationId: 'x', phraseId: 'well-done', authorKind: 'agent', now: T0 });
  assert.throws(
    () => store.leave({ id: 'mine', locationId: 'x', phraseId: 'good-luck', authorKind: 'agent', now: T0 }),
    (e) => e.code === 'DUPLICATE_ID'
  );
});

test('restore redacts/caps incoming summaries and user text, rejects duplicate/agent/unsafe fields and derives IDs',()=>{
  const store=fastStore();
  const a=store.leave({id:'trace-23',locationId:'x',phraseId:'try-logs',authorKind:'user',freeText:'review',now:T0});
  store.recordFailure({locationId:'x',summary:'first',now:T0});
  const clean=store.toJSON();
  const mutate=fn=>{const x=structuredClone(clean);fn(x);return x;};
  const forged=mutate(x=>{
    x.traces[0].freeText='api_key=synthetic-secret-key-123456789';
    x.failures[0].summary='password=synthetic-secret-key-987654321 '+ 'x'.repeat(100);
    x.failures[0].id='failure-40';x.nextTraceSeq=1;x.nextFailureSeq=1;
  });
  const restored=createTraceStore.fromJSON(forged,{maxSummaryLength:35});
  assert.equal(restored.get(a.id,T0).freeText,'api_key=[REDACTED]');
  assert.match(restored.failuresAt('x')[0].summary,/password=\[REDACTED\]/);
  assert.equal(restored.failuresAt('x')[0].truncated,true);
  assert.deepEqual(restored.failuresAt('x',0),[]);
  assert.equal(restored.leave({locationId:'x',phraseId:'well-done',authorKind:'agent',now:T0}).id,'trace-24');
  assert.equal(restored.recordFailure({locationId:'x',summary:'next',now:T0}).id,'failure-41');
  assert.doesNotMatch(JSON.stringify(restored),/synthetic-secret-key/);
  for(const fn of [
    x=>x.traces.push({...x.traces[0]}),
    x=>x.failures.push({...x.failures[0]}),
    x=>x.traces[0].authorKind='agent',
    x=>x.traces[0].locationId='password=secret',
    x=>x.traces[0].score=99,
    x=>x.traces[0].expiresAtMs=1e30,
    x=>x.config.maxSummaryLength=1e10,
    x=>x.failures[0].extra='private',
  ])assert.throws(()=>createTraceStore.fromJSON(mutate(fn)));
});

test('aggregate trace limit is atomic and accepted snapshots remain restorable',()=>{
  const store=fastStore({maxFreeTextLength:4096});
  let refused=false;
  for(let i=0;i<1000;i++){
    // An independent expected state is retained for the refusal boundary.
    const before=store.toJSON();
    try{store.leave({locationId:'x',phraseId:'try-logs',authorKind:'user',freeText:'A'.repeat(4096),now:T0});}
    catch(e){
      assert.match(e.message,/retention budget/);
      assert.deepEqual(store.toJSON(),before);
      refused=true;break;
    }
  }
  assert.ok(refused,'aggregate byte cap must refuse a new trace');
  const saved=JSON.stringify(store);
  assert.ok(Buffer.byteLength(saved)<=4*1024*1024);
  assert.deepEqual(createTraceStore.fromJSON(saved).toJSON(),store.toJSON());
  assert.throws(()=>fastStore().leave({locationId:'x',phraseId:'try-logs',authorKind:'user',freeText:'bad \ud800',now:T0}),/input limit/);
  const capped=fastStore({maxFreeTextLength:1});
  capped.leave({locationId:'x',phraseId:'try-logs',authorKind:'user',freeText:'😀',now:T0});
  assert.deepEqual(createTraceStore.fromJSON(JSON.stringify(capped)).toJSON(),capped.toJSON(),'truncation cannot split a Unicode scalar');
});

test('clock reentrancy cannot lose trace votes, duplicate IDs or prune partially',()=>{
  const store=fastStore();
  const entry={locationId:'x',phraseId:'well-done',now:T0};
  const reentrant=e=>e.code==='REENTRANT_STORE_OPERATION';
  const first=store.leave(entry);
  const fail={locationId:'x',summary:'Review.',now:T0};
  function unchanged(call){
    const before=store.toJSON();
    assert.throws(call,reentrant);
    assert.deepEqual(store.toJSON(),before);
  }
  unchanged(()=>store.leave({...entry,now:()=>{store.leave(entry);return T0;}}));
  unchanged(()=>store.rate(first.id,1,{now:()=>{store.rate(first.id,1,{now:T0});return T0;}}));
  store.rate(first.id,1,{now:()=>{assert.throws(()=>store.rate(first.id,1,{now:T0}),reentrant);return T0;}});
  assert.equal(store.get(first.id,T0).upvotes,1);
  unchanged(()=>store.recordFailure({...fail,now:()=>{store.recordFailure(fail);return T0;}}));
  for(const call of [
    now=>store.list('x',now),now=>store.listWithReport('x',now),
    now=>store.prune(now),now=>store.get(first.id,now),
  ]){
    unchanged(()=>call(()=>{store.prune(T0+1e9);return T0;}));
    unchanged(()=>call(()=>{store.leave(entry);return T0;}));
    const before=store.toJSON();
    assert.throws(()=>call(()=>{throw Error('clock failed');}),/clock failed/);
    assert.deepEqual(store.toJSON(),before);
  }
  // Guard is per store, and releases even if an outer operation throws.
  const other=fastStore();
  store.recordFailure({...fail,now:()=>{other.recordFailure(fail);return T0;}});
  assert.equal(store.failuresAt('x').length,1);
  assert.equal(other.failuresAt('x').length,1);
  assert.deepEqual(createTraceStore.fromJSON(JSON.stringify(store)).toJSON(),store.toJSON());
});
