import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import './App.css';

type Phase = 'Ready' | 'Inhale' | 'Hold' | 'Exhale';

export default function App() {
  const [inhaleSeconds, setInhaleSeconds] = useState(2);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [exhaleSeconds, setExhaleSeconds] = useState(3);
  const [sessionSeconds, setSessionSeconds] = useState(90);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<Phase>('Ready');

  const audioContextRef = useRef<AudioContext | null>(null);
  const lastPhaseRef = useRef<Phase>('Ready');

  const totalCycle = inhaleSeconds + holdSeconds + exhaleSeconds;

  function smooth(x: number) {
    return 0.5 - 0.5 * Math.cos(Math.PI * x);
  }

  const ballY = useMemo(() => {
    if (!running || totalCycle <= 0) return 50;

    const t = elapsed % totalCycle;

    if (t < inhaleSeconds) {
      const p = t / inhaleSeconds;
      return 80 - 60 * smooth(p);
    }

    if (t < inhaleSeconds + holdSeconds) {
      return 20;
    }

    const exhaleT = t - inhaleSeconds - holdSeconds;
    const p = exhaleT / exhaleSeconds;
    return 20 + 60 * smooth(p);
  }, [elapsed, running, inhaleSeconds, holdSeconds, exhaleSeconds, totalCycle]);

  const progress =
    running && totalCycle > 0 ? (elapsed % totalCycle) / totalCycle : 0;

  const remaining = Math.max(0, sessionSeconds - elapsed);

  function beep(frequency: number) {
    if (!audioEnabled) return;

    const AudioContextClass = window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextClass) return;

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextClass();
    }

    const ctx = audioContextRef.current;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.frequency.value = frequency;
    oscillator.type = 'sine';

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

    oscillator.connect(gain);
    gain.connect(ctx.destination);

    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.45);
  }

  function startSession() {
    setElapsed(0);
    setRunning(true);
    setPhase('Inhale');
    lastPhaseRef.current = 'Ready';
    beep(660);
  }

  function stopSession() {
    setRunning(false);
    setElapsed(0);
    setPhase('Ready');
    lastPhaseRef.current = 'Ready';
  }

  function applyPreset(type: string) {
    if (type === 'gentle') {
      setInhaleSeconds(2);
      setHoldSeconds(0);
      setExhaleSeconds(3);
      setSessionSeconds(90);
    }

    if (type === 'slow') {
      setInhaleSeconds(2.5);
      setHoldSeconds(0);
      setExhaleSeconds(3.5);
      setSessionSeconds(90);
    }

    if (type === 'exhaleHold') {
      setInhaleSeconds(2);
      setHoldSeconds(0.5);
      setExhaleSeconds(3);
      setSessionSeconds(90);
    }
  }

  function makeEasier() {
    setInhaleSeconds((v) => Number((v + 0.2).toFixed(1)));
    setExhaleSeconds((v) => Number((v + 0.4).toFixed(1)));
    setHoldSeconds(0);
  }

  useEffect(() => {
    if (!running) return;

    const startTime = performance.now();

    const interval = window.setInterval(() => {
      const newElapsed = (performance.now() - startTime) / 1000;
      setElapsed(newElapsed);

      if (newElapsed >= sessionSeconds) {
        setRunning(false);
        setPhase('Ready');
        lastPhaseRef.current = 'Ready';
        return;
      }

      const t = newElapsed % totalCycle;
      let newPhase: Phase = 'Inhale';

      if (t < inhaleSeconds) {
        newPhase = 'Inhale';
      } else if (t < inhaleSeconds + holdSeconds) {
        newPhase = 'Hold';
      } else {
        newPhase = 'Exhale';
      }

      setPhase(newPhase);

      if (newPhase !== lastPhaseRef.current) {
        if (newPhase === 'Inhale') beep(523);
        if (newPhase === 'Hold') beep(400);
        if (newPhase === 'Exhale') beep(330);

        lastPhaseRef.current = newPhase;
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [
    running,
    inhaleSeconds,
    holdSeconds,
    exhaleSeconds,
    sessionSeconds,
    totalCycle,
    audioEnabled,
  ]);

  if (running) {
    const instruction =
      phase === 'Inhale'
        ? 'Breathe in'
        : phase === 'Exhale'
        ? 'Breathe out'
        : phase === 'Hold'
        ? 'Hold'
        : 'Ready';

    return (
      <main className="patient-screen">
        <button className="stop-button" onClick={stopSession}>
          Stop
        </button>

        <div className="instruction">{instruction}</div>
        <div className="timer">{Math.ceil(remaining)} seconds remaining</div>

        <div className="breathing-track">
          <div className="breathing-ball" style={{ top: `${ballY}%` }} />
        </div>

        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="setup-screen">
      <h1>4DCT Breathing Coach</h1>

      <p className="subtitle">By: Aryan Safakish, PhD</p>

      <nav className="coach-nav" aria-label="Coaching modes">
        <a href="/dibh/">DIBH coaching <span aria-hidden="true">→</span></a>
      </nav>

      <div className="preset-grid">
        <button onClick={() => applyPreset('gentle')}>
          <strong>Gentle 4DCT</strong>
          <span>2 s inhale / 3 s exhale</span>
        </button>

        <button onClick={() => applyPreset('slow')}>
          <strong>Slow shallow</strong>
          <span>2.5 s inhale / 3.5 s exhale</span>
        </button>

        <button onClick={() => applyPreset('exhaleHold')}>
          <strong>End-exhale stable</strong>
          <span>Small hold</span>
        </button>
      </div>

      <div className="control-panel">
        <Slider
          label="Inhale seconds"
          value={inhaleSeconds}
          setValue={setInhaleSeconds}
          min={1}
          max={5}
          step={0.1}
        />

        <Slider
          label="Hold seconds"
          value={holdSeconds}
          setValue={setHoldSeconds}
          min={0}
          max={5}
          step={0.1}
        />

        <Slider
          label="Exhale seconds"
          value={exhaleSeconds}
          setValue={setExhaleSeconds}
          min={1}
          max={7}
          step={0.1}
        />

        <Slider
          label="Session seconds"
          value={sessionSeconds}
          setValue={setSessionSeconds}
          min={30}
          max={240}
          step={5}
        />

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={audioEnabled}
            onChange={(e) => setAudioEnabled(e.target.checked)}
          />
          Audio prompts
        </label>

        <div className="cycle-readout">
          Total cycle: <strong>{totalCycle.toFixed(1)} seconds</strong>
        </div>
      </div>

      <div className="button-row">
        <button className="secondary-button" onClick={makeEasier}>
          Make easier
        </button>

        <button className="start-button" onClick={startSession}>
          Start Patient Coaching
        </button>
      </div>
    </main>
  );
}

type SliderProps = {
  label: string;
  value: number;
  setValue: Dispatch<SetStateAction<number>>;
  min: number;
  max: number;
  step: number;
};

function Slider({ label, value, setValue, min, max, step }: SliderProps) {
  return (
    <label className="slider-row">
      <div>
        <span>{label}</span>
        <strong>{Number(value).toFixed(1)}</strong>
      </div>

      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setValue(Number(e.target.value))}
      />
    </label>
  );
}
