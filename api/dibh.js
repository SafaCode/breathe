// Each device writes only its own latest packet. The browsers verify freshness
// end to end; a successful cache read alone never authorizes a patient cue.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { getCache } from '@vercel/functions';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const deployment = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || 'local';
const cache = getCache({ namespace: 'breathe-dibh-v1', keyHashFunction: key => hash(deployment + '/' + key) });
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const INVITE_SECONDS = 900;
const SESSION_SECONDS = 3600;
const PACKET_SECONDS = 8;
const cues = new Set(['normal', 'inhale', 'hold']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

function isSecret(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function validNumber(value, min) {
  return Number.isSafeInteger(value) && value >= min;
}

function live(record) {
  return record && record.until > Date.now();
}

function newCode() {
  return Array.from(randomBytes(10), n => CODE_ALPHABET[n % 32]).join('');
}

async function openInvite(store) {
  const code = newCode();
  const key = 'invite/' + code;
  if (live(await store.get(key))) throw new RequestError(409, 'Start again for a new code.');
  const token = randomBytes(32).toString('hex');
  const until = Date.now() + INVITE_SECONDS * 1000;
  const invite = { owner: hash(token), seed: randomBytes(32).toString('hex'), until };
  await store.set(key, invite, { ttl: INVITE_SECONDS });
  return { code, token, until };
}

async function pair(store, { code, requestId }) {
  requireValue(typeof code === 'string' && /^[2-9A-HJ-NP-Z]{10}$/.test(code), 400, 'Enter the 10 characters shown on the iPad.');
  requireValue(isSecret(requestId), 400, 'Open the pairing page again.');
  const invite = await store.get('invite/' + code);
  requireValue(live(invite), 404, 'Code unavailable. Check the code on the iPad or start a new pairing.');
  const candidateKey = 'candidate/' + invite.owner;
  const candidate = await store.get(candidateKey);
  const requestHash = hash(requestId);
  requireValue(!candidate || candidate.requestHash === requestHash, 409, 'This display already has a remote.');

  // Concurrent claims get distinct pairs of credentials. The display selects
  // exactly one candidate and never changes its peer during that session.
  const derive = role => createHmac('sha256', invite.seed).update(role + '/' + requestId).digest('hex');
  const displayToken = derive('display');
  const remoteToken = derive('remote');
  const displayId = hash(displayToken);
  const remoteId = hash(remoteToken);
  if (candidate) {
    // Retry a lost join response without prolonging or reviving the session.
    const existing = await store.get('grant/' + remoteId);
    requireValue(live(existing), 410, 'Session ended. Pair with a new code.');
    return { token: remoteToken };
  }
  const until = Date.now() + SESSION_SECONDS * 1000;
  await Promise.all([
    store.set('grant/' + displayId, { role: 'display', peer: remoteId, until }, { ttl: SESSION_SECONDS }),
    store.set('grant/' + remoteId, { role: 'remote', peer: displayId, until }, { ttl: SESSION_SECONDS }),
  ]);
  await store.set(candidateKey, { token: displayToken, requestHash, until: invite.until }, { ttl: INVITE_SECONDS });
  return { token: remoteToken };
}

function readPacket(input, role) {
  requireValue(input && validNumber(input.serial, 1) && typeof input.probe === 'string' &&
    /^[a-f0-9]{24}$/.test(input.probe) && (input.echo === null ||
    (typeof input.echo === 'string' && /^[a-f0-9]{24}$/.test(input.echo))), 400, 'Invalid session update.');
  const packet = { serial: input.serial, probe: input.probe, echo: input.echo };
  if (role === 'display') {
    requireValue(validNumber(input.shown, -1), 400, 'Invalid display acknowledgement.');
    return { ...packet, shown: input.shown };
  }
  requireValue(cues.has(input.cue) && validNumber(input.revision, 0), 400, 'Invalid breathing cue.');
  const level = input.level ?? null;
  requireValue(level === null || (['inhale', 'hold'].includes(input.cue) && validNumber(level, 0) && level <= 100), 400, 'Invalid coaching feedback.');
  return { ...packet, cue: input.cue, revision: input.revision, ...(level === null ? {} : { level }) };
}

export async function relay(input, store = cache) {
  requireValue(input && typeof input === 'object', 400, 'Invalid request.');
  if (input.action === 'create') return openInvite(store);
  if (input.action === 'join') return pair(store, input);
  requireValue(isSecret(input.token), 403, 'This session is unavailable.');
  const id = hash(input.token);
  if (input.action === 'wait') {
    const candidate = await store.get('candidate/' + id);
    return { token: live(candidate) ? candidate.token : null };
  }
  const grant = await store.get('grant/' + id);
  requireValue(live(grant), 410, 'Session ended. Pair the devices again.');
  if (input.action === 'end') {
    await Promise.all([store.delete('grant/' + id), store.delete('grant/' + grant.peer)]);
    return { ended: true };
  }
  requireValue(input.action === 'exchange', 400, 'Unknown session action.');
  const packet = readPacket(input.packet, grant.role);
  const [, peer] = await Promise.all([
    store.set('packet/' + id, packet, { ttl: PACKET_SECONDS }),
    store.get('packet/' + grant.peer),
  ]);
  return { peer: peer ?? null };
}

async function readBody(req) {
  if (req.body !== undefined) {
    const body = req.body;
    const raw = typeof body === 'string' || Buffer.isBuffer(body) ? body.toString() : JSON.stringify(body);
    requireValue(Buffer.byteLength(raw) <= 2048, 413, 'Request too large.');
    return JSON.parse(raw);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireValue(size <= 2048, 413, 'Request too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (req.method !== 'POST') res.setHeader('Allow', 'POST');
    requireValue(req.method === 'POST', 405, 'Use POST.');
    requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Use JSON.');
    const origin = req.headers.origin;
    requireValue(!origin || new URL(origin).host === req.headers.host, 403, 'Use the same app address on both devices.');
    res.end(JSON.stringify(await relay(await readBody(req))));
  } catch (error) {
    const invalid = error instanceof SyntaxError;
    res.statusCode = error instanceof RequestError ? error.status : invalid ? 400 : 503;
    res.end(JSON.stringify({ error: error instanceof RequestError ? error.message :
      invalid ? 'Invalid JSON.' : 'Pairing service unavailable. Try again.' }));
  }
}
