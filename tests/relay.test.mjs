import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { relay } from '../api/dibh.js';

function makeStore() {
  const values = new Map();
  return {
    get: async key => values.get(key),
    set: async (key, value) => { values.set(key, structuredClone(value)); },
    delete: async key => { values.delete(key); },
  };
}
const nonce = () => randomBytes(32).toString('hex');
const pulse = { serial: 1, probe: 'ac'.repeat(12), echo: null };

async function pair(store) {
  const invite = await relay({ action: 'create' }, store);
  const requestId = nonce();
  const join = { action: 'join', code: invite.code, requestId };
  const remote = await relay(join, store);
  const display = await relay({ action: 'wait', token: invite.token }, store);
  return { invite, join, remote: remote.token, display: display.token };
}

test('one controller per accepted display, idempotent join, and no revival after end', async () => {
  const store = makeStore();
  const room = await pair(store);
  assert.equal((await relay(room.join, store)).token, room.remote);
  await assert.rejects(relay({ ...room.join, requestId: nonce() }, store), { status: 409 });
  await relay({ action: 'end', token: room.display }, store);
  await assert.rejects(relay(room.join, store), { status: 410 });
  await assert.rejects(relay({ action: 'exchange', token: room.remote, packet: pulse }, store), { status: 410 });
});

test('only the selected remote reaches the display if claims race', async () => {
  const store = makeStore();
  const invite = await relay({ action: 'create' }, store);
  const [a, b] = await Promise.all([nonce(), nonce()].map(requestId =>
    relay({ action: 'join', code: invite.code, requestId }, store)));
  const display = await relay({ action: 'wait', token: invite.token }, store);
  await relay({ action: 'exchange', token: a.token, packet: { ...pulse, cue: 'hold', revision: 10 } }, store);
  await relay({ action: 'exchange', token: b.token, packet: { ...pulse, cue: 'normal', revision: 11 } }, store);
  const read = () => relay({ action: 'exchange', token: display.token, packet: { ...pulse, shown: -1 } }, store);
  const chosen = (await read()).peer.revision;
  const loser = chosen === 10 ? b : a;
  await relay({ action: 'exchange', token: loser.token, packet: { ...pulse, cue: 'inhale', revision: 12 } }, store);
  assert.equal((await read()).peer.revision, chosen);
});

test('packets are role-specific, isolated between rooms, and carry no free-form text', async () => {
  const store = makeStore();
  const a = await pair(store), b = await pair(store);
  const update = (token, packet) => relay({ action: 'exchange', token, packet }, store);
  const command = { ...pulse, cue: 'hold', revision: 2 };
  await update(a.remote, { ...command, name: 'unused' });
  assert.deepEqual((await update(a.display, { ...pulse, shown: -1 })).peer, command);
  assert.equal((await update(b.display, { ...pulse, shown: -1 })).peer, null);
  await assert.rejects(update(a.display, command), { status: 400 });
  await assert.rejects(update(a.invite.token, command), { status: 410 });
  await assert.rejects(update(a.remote, { ...command, cue: 'custom' }), { status: 400 });
  await assert.rejects(update(a.remote, { ...command, serial: 0 }), { status: 400 });
});

test('expired or incorrect codes and missing grants fail closed', async () => {
  const store = makeStore();
  const invite = await relay({ action: 'create' }, store);
  const key = 'invite/' + invite.code;
  await store.set(key, { ...(await store.get(key)), until: Date.now() - 1 });
  const join = { action: 'join', code: invite.code, requestId: nonce() };
  await assert.rejects(relay(join, store), { status: 404 });
  await assert.rejects(relay({ ...join, code: 'SHORT' }, store), { status: 400 });
  await assert.rejects(relay({ action: 'exchange', token: nonce(), packet: pulse }, store), { status: 410 });
});
