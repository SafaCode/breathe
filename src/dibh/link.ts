export type Role = 'display' | 'remote';
export type Cue = 'normal' | 'inhale' | 'hold';
export const targetLow = 40;
export const targetHigh = 60;
export const inTarget = (level: number | null) => level !== null && level >= targetLow && level <= targetHigh;
export function feedbackText(cue: Cue, level: number | null): string {
  if (cue === 'normal' || level === null) return cueText[cue];
  if (level < targetLow) return 'Too little';
  if (level > targetHigh) return 'Too much';
  return cue === 'hold' ? cueText.hold : 'Just right';
}
export const cueText: Record<Cue, string> = {
  normal: 'Breathe normally',
  inhale: 'Take a deep breath in',
  hold: 'Hold your breath',
};

export type LinkView = {
  phase: 'connecting' | 'connected' | 'lost' | 'ended';
  cue: Cue;
  level: number | null;
  confirmedLevel: number | null;
  revision: number;
  shown: number;
  confirmed: Cue | null;
  message: string;
};
export const initialView: LinkView = {
  phase: 'connecting', cue: 'normal', level: null, confirmedLevel: null, revision: 0, shown: -1, confirmed: null, message: '',
};

export function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
}

export class RelayError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function post<T>(body: object, parent?: AbortSignal, timeoutMs = 4000): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (parent?.aborted) abort();
  parent?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(abort, timeoutMs);
  try {
    const response = await fetch('/api/dibh', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      cache: 'no-store', body: JSON.stringify(body), signal: controller.signal,
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new RelayError(503, 'The pairing service is unavailable at this address.');
    }
    const data = await response.json();
    if (!response.ok) throw new RelayError(response.status, data.error || 'The pairing service is unavailable.');
    return data as T;
  } finally {
    clearTimeout(timeout);
    parent?.removeEventListener('abort', abort);
  }
}

const PULSE_MS = 250;
const LEASE_MS = 4000;
const CONNECT_MS = 18000;
const stamp = () => ({ mono: performance.now(), wall: Date.now() });
type Stamp = ReturnType<typeof stamp>;
// Some mobile clocks pause during system sleep; either elapsed clock can expire a cue.
const age = (t: Stamp) => Math.max(performance.now() - t.mono, Date.now() - t.wall);

type Packet = {
  serial: number; probe: string; echo: string | null;
  level?: number;
  cue?: Cue; revision?: number; shown?: number;
};

export class CueLink {
  private view: LinkView = { ...initialView };
  private readonly started = stamp();
  private readonly probes = new Map<string, Stamp>();
  private readonly sent = new Map<number, { cue: Cue; level: number | null }>([[0, { cue: 'normal', level: null }]]);
  private readonly abort = new AbortController();
  private lastProof: Stamp | null = null;
  private targetSince: Stamp | null = null;
  private pendingSince: Stamp | null = null;
  private serial = 0;
  private peerSerial = 0;
  private echo: string | null = null;
  private requests = 0;
  private timers: number[] = [];
  private closed = false;

  constructor(
    private readonly role: Role,
    private readonly token: string,
    private readonly notify: (view: LinkView) => void,
  ) {}

  start() {
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pagehide', this.interrupted);
    window.addEventListener('offline', this.interrupted);
    if (document.hidden || !navigator.onLine) { this.interrupted(); return; }
    this.timers.push(window.setInterval(() => {
      if (!this.requests) void this.exchange();
    }, PULSE_MS));
    this.timers.push(window.setInterval(() => this.tick(), 100));
    void this.exchange();
  }

  private visibility = () => { if (document.hidden) this.interrupted(); };
  private interrupted = () => this.stop('lost', 'A device went offline or left the coaching page.');

  private emit(change: Partial<LinkView>) {
    this.view = { ...this.view, ...change };
    this.notify(this.view);
  }

  private checkTime() {
    if (this.closed) return false;
    if (this.lastProof && age(this.lastProof) >= LEASE_MS) {
      this.stop('lost', 'The devices stopped confirming a live connection.');
    } else if (this.pendingSince && age(this.pendingSince) >= LEASE_MS) {
      this.stop('lost', 'The display did not acknowledge the cue in time.');
    } else if (!this.lastProof && age(this.started) >= CONNECT_MS) {
      this.stop('lost', 'The devices could not establish a live connection.');
    }
    return !this.closed;
  }

  private tick() {
    if (!this.checkTime() || !this.targetSince || age(this.targetSince) < 1000 ||
        this.view.cue !== 'inhale' || this.view.shown !== this.view.revision || !inTarget(this.view.level)) return;
    this.send('hold', this.view.level);
  }

  private async exchange() {
    if (!this.checkTime()) return;
    const probe = randomHex(12);
    for (const [key, time] of this.probes) if (age(time) >= LEASE_MS) this.probes.delete(key);
    this.probes.set(probe, stamp());
    const packet: Packet = { serial: ++this.serial, probe, echo: this.echo };
    if (this.role === 'remote') {
      packet.cue = this.view.cue;
      if (this.view.level !== null) packet.level = this.view.level;
      packet.revision = this.view.revision;
    } else {
      packet.shown = this.view.shown;
    }
    this.requests++;
    try {
      const { peer } = await post<{ peer: Packet | null }>(
        { action: 'exchange', token: this.token, packet }, this.abort.signal, 2000,
      );
      if (!this.checkTime() || !peer || peer.serial <= this.peerSerial) return;
      this.peerSerial = peer.serial;
      this.echo = peer.probe;

      // A replayed/cache-stale packet cannot renew a hold. Only a returned
      // challenge from our own recent clock proves a current round trip.
      const proof = peer.echo && this.probes.get(peer.echo);
      if (!proof || age(proof) >= LEASE_MS) return;
      if (!this.lastProof || proof.mono > this.lastProof.mono) this.lastProof = proof;
      if (this.view.phase === 'connecting') this.emit({ phase: 'connected' });
      if (this.role === 'display') {
        if (peer.revision !== undefined && peer.revision > this.view.revision &&
            peer.cue && Object.hasOwn(cueText, peer.cue)) {
          this.emit({ revision: peer.revision, cue: peer.cue, level: peer.level ?? null });
        }
      } else if (peer.shown !== undefined && peer.shown > this.view.shown) {
        const confirmed = this.sent.get(peer.shown);
        if (!confirmed) return;
        this.pendingSince = peer.shown === this.view.revision ? null : stamp();
        // Start the dwell only once the current in-zone position has reached the display.
        if (peer.shown === this.view.revision && confirmed.cue === 'inhale' &&
            inTarget(confirmed.level) && !this.targetSince) this.targetSince = stamp();
        for (const id of this.sent.keys()) if (id < peer.shown) this.sent.delete(id);
        this.emit({ shown: peer.shown, confirmed: confirmed.cue, confirmedLevel: confirmed.level });
      }
    } catch (error) {
      if (error instanceof RelayError && [403, 410].includes(error.status)) {
        this.stop('ended', 'The session ended on the other device or expired.');
      }
      // Transient failures get another pulse. The independent watchdog also
      // runs while fetch is pending and before any delayed reply is processed.
    } finally {
      this.requests--;
    }
  }

  drag(level: number) {
    const { cue, confirmed } = this.view;
    if (this.role !== 'remote' || this.view.phase !== 'connected' ||
        cue === 'normal' || confirmed === null || confirmed === 'normal' ||
        !this.checkTime() || this.view.level === level) return;
    this.update(cue, level);
  }

  send(cue: Cue, level: number | null = null) {
    if (!this.checkTime() || this.role !== 'remote' || this.view.phase !== 'connected') return;
    if (cue !== 'normal' && this.view.shown !== this.view.revision) return;
    if (cue === this.view.cue && this.view.shown !== this.view.revision) return;
    this.update(cue, level);
    void this.exchange();
  }

  private update(cue: Cue, level: number | null) {
    if (cue !== 'inhale' || !inTarget(level)) this.targetSince = null;
    const revision = this.view.revision + 1;
    this.pendingSince ??= stamp();
    this.sent.set(revision, { cue, level });
    this.emit({ revision, cue, level });
  }

  painted(revision: number) {
    if (!this.checkTime() || this.role !== 'display' || document.hidden ||
        this.view.phase !== 'connected' || this.view.revision !== revision || this.view.shown === revision) return;
    this.emit({ shown: revision });
    void this.exchange();
  }

  stop(phase: 'ended' | 'lost' = 'ended', message = 'Session ended.') {
    if (this.closed) return;
    this.closed = true;
    this.timers.forEach(clearInterval);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('pagehide', this.interrupted);
    window.removeEventListener('offline', this.interrupted);
    this.abort.abort();
    this.emit({ phase, cue: 'normal', level: null, confirmed: null, confirmedLevel: null, shown: -1, message });
    // Best effort only. The peer's own watchdog is independent of this request.
    void fetch('/api/dibh', {
      method: 'POST', keepalive: true, cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'end', token: this.token }),
    }).catch(() => {});
  }
}
