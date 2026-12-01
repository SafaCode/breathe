import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QRCodeSVG } from 'qrcode.react';
import { CueLink, cueText, levelText, initialView, post, randomHex, RelayError } from './link';
import type { Cue, Level, Role } from './link';
import { Icon } from './icons';
import './style.css';

type Credentials = { role: Role; token: string; code: string };
type Paired = { onPaired: (credentials: Credentials) => void };
const formatCode = (code: string) => code.slice(0, 5) + ' ' + code.slice(5);
const normalize = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();
const validCode = (code: string) => /^[2-9A-HJ-NP-Z]{10}$/.test(code);
function readPairingLink() {
  const code = normalize(new URLSearchParams(location.hash.slice(1)).get('pair') || '');
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  return validCode(code) ? code : '';
}
const scannedCode = readPairingLink();

function Back({ onClick }: { onClick?: () => void }) {
  return onClick
    ? <button className="back" onClick={onClick}><Icon name="back" /> DIBH coaching</button>
    : <a className="back" href="/"><Icon name="back" /> Coaching modes</a>;
}

function Roles({ choose }: { choose: (role: Role) => void }) {
  return <main className="shell">
    <Back />
    <div className="intro">
      <h1>DIBH coaching</h1>
      <p>Pair the patient’s screen with a therapist’s phone or console.</p>
    </div>
    <div className="role-grid">
      <button className="role-card" onClick={() => choose('display')}>
        <span className="device-icon"><Icon name="tablet" /></span>
        <strong>Patient display</strong>
        <span>Show visual breathing cues on the iPad.</span>
        <span className="role-action">Set up display <Icon name="next" /></span>
      </button>
      <button className="role-card" onClick={() => choose('remote')}>
        <span className="device-icon remote"><Icon name="phone" /></span>
        <strong>Therapist remote</strong>
        <span>Send a cue and see when the display acknowledges it.</span>
        <span className="role-action">Open remote <Icon name="next" /></span>
      </button>
    </div>
  </main>;
}

function DisplaySetup({ onPaired, back }: Paired & { back: () => void }) {
  const [invite, setInvite] = useState<{ code: string; token: string } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    setInvite(null);
    setError('');
    async function open() {
      try {
        const next = await post<{ code: string; token: string }>({ action: 'create' }, controller.signal);
        if (controller.signal.aborted) return;
        setInvite(next);
        const expires = Date.now() + 300_000;
        async function wait() {
          if (controller.signal.aborted) return;
          if (Date.now() >= expires) { setError('This pairing code expired. Generate a new one.'); return; }
          try {
            const result = await post<{ token: string | null }>({ action: 'wait', token: next.token }, controller.signal);
            if (controller.signal.aborted) return;
            if (result.token && !document.hidden) {
              onPaired({ role: 'display', token: result.token, code: next.code });
              return;
            }
          } catch {
            if (controller.signal.aborted) return;
          }
          timer = window.setTimeout(wait, 900);
        }
        void wait();
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof RelayError ? e.message : 'Could not reach the pairing service.');
      }
    }
    void open();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [attempt, onPaired]);

  return <main className="shell pairing">
    <Back onClick={back} />
    <div className="intro"><h1>Pair the patient display</h1>
      <p>Scan with the therapist’s phone, or enter the code on the therapist remote.</p></div>
    {error ? <div className="notice"><p role="alert">{error}</p>
      <button className="primary" onClick={() => setAttempt(a => a + 1)}>Get a new code</button></div>
      : invite ? <div className="pair-panel">
        <div className="qr"><QRCodeSVG value={location.origin + '/dibh/#pair=' + invite.code}
          size={192} level="M" marginSize={4} title="Open the therapist remote for this display" /></div>
        <div className="pair-info"><div className="label">Pairing code</div>
          <div className="pair-code" aria-label={'Pairing code ' + invite.code.split('').join(' ')}>{formatCode(invite.code)}</div>
          <div className="status"><i /> Waiting for therapist</div>
          <p className="helper">Code valid for five minutes.</p>
        </div>
      </div> : <p role="status" className="helper">Getting a pairing code…</p>}
  </main>;
}

function RemoteSetup({ onPaired, back, initialCode }: Paired & { back: () => void; initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => randomHex(32));
  const [controller] = useState(() => new AbortController());
  useEffect(() => () => controller.abort(), [controller]);
  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const clean = normalize(code);
    if (!validCode(clean)) { setError('Enter the 10 characters shown on the iPad.'); return; }
    setBusy(true); setError('');
    try {
      const { token } = await post<{ token: string }>({ action: 'join', code: clean, requestId }, controller.signal);
      if (!controller.signal.aborted) onPaired({ role: 'remote', token, code: clean });
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof RelayError ? e.message : 'Could not reach the pairing service. Try again.');
        setBusy(false);
      }
    }
  }
  return <main className="shell pairing">
    <Back onClick={back} />
    <div className="intro"><h1>Therapist remote</h1>
      <p>On the iPad, open DIBH coaching and choose Patient display.</p></div>
    <form className="join-panel" onSubmit={join}>
      <label htmlFor="code" className="label">iPad pairing code</label>
      <input id="code" placeholder="XXXXX XXXXX" autoComplete="off" autoCapitalize="characters"
        autoCorrect="off" spellCheck={false} maxLength={18} value={code} disabled={busy}
        onChange={e => { setCode(e.target.value.toUpperCase()); setError(''); }} aria-describedby={error ? 'join-error' : undefined} />
      {error && <p className="error" role="alert" id="join-error">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Pairing…' : 'Pair with display'} <Icon name="next" /></button>
    </form>
  </main>;
}

const levelLabels = ['Too little', 'Just right', 'Too much'] as const;

function FeedbackControl({ level, disabled, send }: {
  level: Level | null; disabled: boolean; send: (level: Level) => void;
}) {
  const dragging = useRef(false);
  const [draft, setDraft] = useState<Level | null>(null);
  const position = draft ?? level ?? 1;
  return <section className="feedback-control">
    <div><label htmlFor="breath-feedback"><strong>Inhale feedback</strong></label>
      <p>Drag the ball or choose a level. Feedback is manual.</p></div>
    <div className="feedback-picker">
      <input id="breath-feedback" type="range" min="0" max="2" step="1"
        value={position} disabled={disabled} aria-orientation="vertical"
        aria-valuetext={levelLabels[position]}
        onPointerDown={() => { dragging.current = true; }}
        onPointerCancel={() => { dragging.current = false; setDraft(null); }}
        onBlur={() => { dragging.current = false; setDraft(null); }}
        onPointerUp={event => {
          if (!dragging.current) return;
          dragging.current = false;
          send(Number(event.currentTarget.value) as Level);
          setDraft(null);
        }}
        onChange={event => {
          const next = Number(event.currentTarget.value) as Level;
          if (dragging.current) setDraft(next);
          else send(next);
        }} />
      <div className="feedback-options">
        {([2, 1, 0] as const).map(value => <button key={value} type="button"
          className="quiet" onClick={() => send(value)} disabled={disabled}
          aria-pressed={level === value}>{levelLabels[value]}</button>)}
      </div>
    </div>
  </section>;
}

function PatientDisplay({ cue, level = null, header, footer }: {
  cue: Cue; level?: Level | null; header: React.ReactNode; footer: React.ReactNode;
}) {
  const showGuide = cue === 'inhale';
  const prompt = showGuide && level !== null ? levelText[level] : cueText[cue];
  return <main className={'patient cue-' + cue}>
    {header}
    <div className={'patient-cue' + (showGuide ? ' patient-guide' : '')} role="status" aria-live="polite" aria-atomic="true">
      {showGuide ? <div className="feedback-track" aria-hidden="true">
        <div className="feedback-target" />
        <span data-level={level ?? 1} data-active={level !== null} className="feedback-ball" />
      </div> : <span className="cue-symbol"><Icon name={cue} /></span>}
      <h1>{prompt}</h1>
    </div>
    <div className="patient-foot">{footer}</div>
  </main>;
}

function Session({ credentials, restart, back, onClosed }: {
  credentials: Credentials; restart: () => void; back: () => void; onClosed: (closed: boolean) => void;
}) {
  const { token, role, code } = credentials;
  const [view, setView] = useState(initialView);
  const link = useRef<CueLink | null>(null);
  const closed = view.phase === 'lost' || view.phase === 'ended';
  const connected = view.phase === 'connected';
  useEffect(() => { onClosed(closed); }, [closed, onClosed]);

  useEffect(() => {
    // A reloaded display must open on the neutral instruction. Persist only
    // that UI flag in this history entry, never a cue or session credential.
    if (role === 'display') history.replaceState({ dibhDisplay: true }, '');
    const active = new CueLink(role, token, setView);
    link.current = active;
    active.start();
    return () => active.stop();
  }, [role, token]);

  useEffect(() => {
    if (!connected || role !== 'display') return;
    // Give the browser a visible paint opportunity before confirming this revision.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => link.current?.painted(view.revision));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [connected, role, view.revision]);

  useEffect(() => {
    if (closed || !('wakeLock' in navigator)) return;
    let done = false;
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock.request('screen').then(result => {
      if (done) void result.release(); else lock = result;
    }).catch(() => {});
    return () => { done = true; if (lock) void lock.release(); };
  }, [closed]);

  const header = <div className="session-bar">
    <div className="device-name"><Icon name={role === 'display' ? 'tablet' : 'phone'} />
      {role === 'display' ? 'Patient display' : 'Therapist remote'}
      {role === 'display' && <small>{formatCode(code)}</small>}</div>
    {closed ? <button className="quiet" onClick={back}>Finish</button>
      : <button className="quiet" onClick={() => link.current?.stop()}>End session</button>}
  </div>;

  if (role === 'display') return <PatientDisplay cue={view.cue} level={view.level} header={header}
    footer={closed ? <><span>{view.phase === 'ended' ? 'Session ended' : 'Connection lost'}</span>
      <button className="quiet" onClick={restart}>Pair again</button></>
      : !connected ? <span>Connecting to therapist…</span> : null} />;

  const ready = connected && view.shown === view.revision;
  const send = (cue: Cue) => link.current?.send(cue);
  return <main className="remote-shell">
    {header}
    <div className="remote-main">
      <div className="remote-title"><h1>Breathing cues</h1>
        <span className={'status ' + (connected ? 'linked' : '')}><i />
          {connected ? 'Connected' : closed ? 'Disconnected' : 'Connecting…'}</span></div>
      <p className="session-code">Display {formatCode(code)}</p>
      <section className={'readback ' + (closed ? 'closed' : '')} aria-live="polite" aria-atomic="true">
        <span className="label">{closed ? 'Display status' : 'Last acknowledged by iPad'}</span>
        <strong>{closed ? 'Unconfirmed' : view.confirmedLevel !== null ? levelText[view.confirmedLevel] : view.confirmed ? cueText[view.confirmed] : 'Awaiting display'}</strong>
        <p>{closed ? view.message : !connected ? 'Establishing a two-way connection…'
          : ready ? 'Ready for the next cue.' : view.revision > 0
          ? 'Sent “' + (view.level === null ? cueText[view.cue] : levelText[view.level]) + '” · awaiting display' : 'Waiting for the first acknowledgement…'}</p>
      </section>
      {closed ? <div className="reconnect"><p>Check the patient and display before resuming.</p>
        <button className="primary" onClick={restart}>Pair again <Icon name="next" /></button></div>
      : <div className="cue-controls" aria-label="Send a patient cue">
        <button className="release" onClick={() => send('normal')} disabled={!connected}>
          <Icon name="normal" /><span>Breathe normally</span></button>
        <button className="cue-key inhale" onClick={() => send('inhale')} disabled={!ready}>
          <Icon name="inhale" /><span>Breathe in</span></button>
        <button className="cue-key hold" onClick={() => send('hold')} disabled={!ready}>
          <Icon name="hold" /><span>Hold</span></button>
      </div>}
      {connected && view.cue === 'inhale' && <FeedbackControl level={view.level} disabled={!ready}
        send={level => link.current?.send('inhale', level)} />}
      {!closed && <p className="remote-note">The acknowledgement confirms a screen update. Verify the breath hold on your clinical monitoring system.</p>}
    </div>
  </main>;
}

function DibhPage() {
  const [role, setRole] = useState<Role | null>(scannedCode ? 'remote' : null);
  const [code, setCode] = useState(scannedCode);
  const [interruptedDisplay, setInterruptedDisplay] = useState(Boolean(history.state?.dibhDisplay));
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const scan = () => {
      const newCode = readPairingLink();
      if (newCode && (!credentials || closed) && !interruptedDisplay) {
        history.replaceState(null, '');
        setCredentials(null); setClosed(false); setCode(newCode); setRole('remote');
      }
    };
    window.addEventListener('hashchange', scan);
    return () => window.removeEventListener('hashchange', scan);
  }, [credentials, closed, interruptedDisplay]);
  const clear = () => {
    history.replaceState(null, '');
    setInterruptedDisplay(false);
    setClosed(false);
    setCredentials(null);
    setCode('');
  };
  const back = () => { clear(); setRole(null); };
  const restart = () => { clear(); if (interruptedDisplay) setRole('display'); };
  if (credentials) return <Session credentials={credentials} restart={restart} back={back} onClosed={setClosed} />;
  if (interruptedDisplay) return <PatientDisplay cue="normal"
    header={<div className="session-bar"><span className="device-name"><Icon name="tablet" /> Patient display</span>
      <button className="quiet" onClick={back}>Finish</button></div>}
    footer={<><span>Session interrupted</span><button className="quiet" onClick={restart}>Pair again</button></>} />;
  if (role === 'display') return <DisplaySetup back={back} onPaired={setCredentials} />;
  if (role === 'remote') return <RemoteSetup key={code} back={back} onPaired={setCredentials} initialCode={code} />;
  return <Roles choose={setRole} />;
}

createRoot(document.getElementById('root')!).render(<DibhPage />);
