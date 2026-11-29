import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePitchListener, usePitchState } from '../audio/hooks';
import { centsBetween, freqToMidiFloat, midiName, midiToFreq } from '../audio/notes';
import { ding } from '../audio/synth';
import { LevelMeter, MicGate } from './MicButton';

const IN_TUNE = 6; // cents

export interface TunerString {
  name: string;
  midi: number;
  color: string;
  nickname: string;
}

/** What makes a tuner a violin tuner or a guitar tuner: the strings, the words, the picture, the sound. */
export interface TunerKit {
  instrument: string;
  strings: TunerString[];
  /** "Bow" / "Pluck" */
  verb: string;
  /** the moving picture in step 1 */
  verbArt: ReactNode;
  /** "Bow the G string with long, smooth bows" */
  howTo: (s: TunerString) => string;
  /** shown in Auto before anything is tuned */
  firstTip: string;
  advice: { wayLow: string; low: string; wayHigh: string; high: string };
  art: (active: number) => ReactNode;
  hear: (s: TunerString, i: number) => void;
  /** low guitar strings often read an octave up (their 2nd harmonic is loudest): fold that back */
  foldOctaves?: boolean;
}

/** semitones from `m` to the nearest string, and which string */
export function nearestString(strings: TunerString[], m: number) {
  let best = 0;
  strings.forEach((s, i) => {
    if (Math.abs(s.midi - m) < Math.abs(strings[best].midi - m)) best = i;
  });
  return { i: best, d: Math.abs(strings[best].midi - m) };
}

/** which string a heard pitch most likely is (null: none of them) */
export function whichString(strings: TunerString[], freq: number, foldOctaves?: boolean) {
  const m = freqToMidiFloat(freq);
  let n = nearestString(strings, m);
  if (foldOctaves) {
    for (const o of [-12, 12]) {
      const k = nearestString(strings, m + o);
      if (k.d < n.d - 1) n = k;
    }
  }
  return n.d < 3.5 ? n.i : null;
}

/** a reading an octave off the target (a harmonic) counts as the target */
export function fold(c: number, on?: boolean) {
  if (!on) return c;
  if (Math.abs(c - 1200) < 250) return c - 1200;
  if (Math.abs(c + 1200) < 250) return c + 1200;
  return c;
}

export function StringTuner({ kit, onDone }: { kit: TunerKit; onDone?: () => void }) {
  const S = kit.strings;
  const all = S.map((_, i) => i);
  // Auto by default: the iPad sits on a stand, so it works out which string is being played.
  const [sel, setSel] = useState<number | 'auto'>('auto');
  const lastString = useRef<number | null>(null);
  const [party, setParty] = useState<{ i: number; id: number; all: boolean } | null>(null);
  const lastParty = useRef<{ i: number; t: number }>({ i: -1, t: 0 });
  useEffect(() => {
    if (!party) return;
    const t = setTimeout(() => setParty(null), party.all ? 3200 : 2000);
    return () => clearTimeout(t);
  }, [party]);
  const [tuned, setTuned] = useState<boolean[]>(() => S.map(() => false));
  const frame = usePitchState(true);
  const steadySince = useRef<number | null>(null);
  const smoothed = useRef<number | null>(null);
  // while "Hear" plays its note the mic would hear it too: ignore it until it's done
  const muteUntil = useRef(0);
  const muted = !!frame && frame.t < muteUntil.current;

  // which string are we listening to?
  // a bowed or plucked string is not always a perfectly clean tone, so accept a slightly rougher pitch too
  const heardFreq =
    frame && !muted
      ? frame.freq || (frame.rawFreq && frame.clarity >= 0.6 && frame.rms > 0.01 ? frame.rawFreq : 0)
      : 0;
  const detectedString = (() => {
    if (!heardFreq) return null;
    return whichString(S, heardFreq, kit.foldOctaves);
  })();
  if (detectedString !== null) lastString.current = detectedString;
  // stay on the last string heard between notes, so the screen doesn't jump back to the first string
  const active = sel === 'auto' ? (detectedString ?? lastString.current ?? 0) : sel;
  const target = S[active];

  usePitchListener((f) => {
    const fq = f.t < muteUntil.current ? 0 : f.freq || (f.rawFreq && f.clarity >= 0.6 && f.rms > 0.01 ? f.rawFreq : 0);
    if (!fq) {
      steadySince.current = null;
      return;
    }
    const c = fold(centsBetween(fq, midiToFreq(target.midi)), kit.foldOctaves);
    if (Math.abs(c) > 300) return;
    smoothed.current = smoothed.current === null ? c : smoothed.current * 0.7 + c * 0.3;
    if (Math.abs(smoothed.current) < IN_TUNE) {
      if (steadySince.current === null) steadySince.current = f.t;
      else if (
        f.t - steadySince.current > 900 &&
        (!tuned[active] || (lastParty.current.i !== active && f.t - lastParty.current.t > 2500))
      ) {
        const nowTuned = tuned.map((v, i) => (i === active ? true : v));
        setTuned(nowTuned);
        lastParty.current = { i: active, t: f.t };
        setParty({ i: active, id: f.t, all: nowTuned.every(Boolean) });
        ding(true);
        // move on to the next untuned string automatically
        if (sel !== 'auto') {
          const next = all.find((i) => i !== active && !tuned[i]);
          if (next !== undefined) window.setTimeout(() => setSel(next), 900);
        }
      }
    } else steadySince.current = null;
  });

  // near the note: the smoothed reading; way off (up to an octave): the raw one, so
  // the needle still leans the right way and says which way to turn
  const raw = heardFreq ? fold(centsBetween(heardFreq, midiToFreq(target.midi)), kit.foldOctaves) : null;
  const cents = raw === null || Math.abs(raw) > 1250 ? null : Math.abs(raw) < 300 ? (smoothed.current ?? raw) : raw;
  const angle = cents === null ? 0 : Math.max(-50, Math.min(50, cents)) * 1.6;
  const ok = cents !== null && Math.abs(cents) < IN_TUNE;
  const way = cents === null ? null : cents < -50 ? 'low' : cents > 50 ? 'high' : null;

  // what the child is playing right now, as a note name
  const heardMidi = heardFreq ? Math.round(freqToMidiFloat(heardFreq)) : null;
  const otherString = detectedString !== null && detectedString !== active ? S[detectedString] : null;
  const playing = !!frame && frame.rms > 0.01;
  const dir: 'up' | 'down' | 'ok' | null = cents === null ? null : ok ? 'ok' : cents < 0 ? 'up' : 'down';
  const verb = kit.verb.toLowerCase();

  const nextUntuned = all.find((i) => !tuned[i]);
  let advice =
    sel === 'auto'
      ? tuned.every(Boolean)
        ? `All ${S.length === 4 ? 'four' : 'six'} strings are in tune! 🎉`
        : `${kit.verb} any string and I'll find it. ${nextUntuned !== undefined && tuned.some(Boolean) ? `Try the ${S[nextUntuned].name} string next.` : kit.firstTip}`
      : `${kit.howTo(target)}`;
  if (cents !== null) {
    if (ok) advice = 'Perfect! Keep it there ✨';
    else if (cents < -50) advice = kit.advice.wayLow;
    else if (cents < 0) advice = kit.advice.low;
    else if (cents > 50) advice = kit.advice.wayHigh;
    else advice = kit.advice.high;
  }

  return (
    <MicGate why={`The tuner listens to your ${kit.instrument} through the microphone.`}>
      <div className="panel tuner">
        {party && <TunedParty key={party.id} name={S[party.i].name} color={S[party.i].color} all={party.all} />}
        <div className="row wrap center">
          {S.map((s, i) => (
            <button
              key={i}
              className={`string-btn ${active === i ? 'on' : ''} ${tuned[i] ? 'done' : ''}`}
              style={{ ['--c' as string]: s.color }}
              onClick={() => setSel(i)}
              aria-label={`${s.name} string`}
            >
              <span className="string-name">{s.name}</span>
              {tuned[i] && <span className="tick">✓</span>}
            </button>
          ))}
          <button className={`btn small ${sel === 'auto' ? 'primary' : 'ghost'}`} onClick={() => setSel('auto')}>
            Auto
          </button>
        </div>

        <div className="tuner-main">
          {kit.art(active)}
          <div className="gauge-wrap">
            <svg viewBox="-110 -110 220 130" className="gauge">
              <path d="M -90 0 A 90 90 0 0 1 90 0" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="18" />
              <path d="M -16 -88.6 A 90 90 0 0 1 16 -88.6" fill="none" stroke="#52d273" strokeWidth="18" />
              {[-50, -25, 0, 25, 50].map((c) => {
                const a = ((c * 1.6 - 90) * Math.PI) / 180;
                return (
                  <line
                    key={c}
                    x1={Math.cos(a) * 72}
                    y1={Math.sin(a) * 72}
                    x2={Math.cos(a) * 100}
                    y2={Math.sin(a) * 100}
                    stroke="rgba(255,255,255,0.4)"
                    strokeWidth={c === 0 ? 3 : 1.5}
                  />
                );
              })}
              <text x="-98" y="16" className="gauge-txt">
                low
              </text>
              <text x="74" y="16" className="gauge-txt">
                high
              </text>
              <g style={{ transform: `rotate(${angle}deg)`, transition: 'transform 120ms linear' }}>
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="-86"
                  stroke={ok ? '#52d273' : cents === null ? '#888' : '#ffd60a'}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </g>
              <circle r="9" fill="#fff" />
            </svg>
            <div className={`tuner-note ${ok ? 'ok' : ''}`} style={{ color: target.color }}>
              {target.name}
              <span className={`tuner-cents ${way ? 'way' : ''}`}>
                {cents === null
                  ? muted
                    ? 'Listen…'
                    : ''
                  : way === 'low'
                    ? 'Too low · tune up ⬆'
                    : way === 'high'
                      ? 'Too high · tune down ⬇'
                      : `${cents > 0 ? '+' : ''}${Math.round(cents)}¢`}
              </span>
            </div>
          </div>
        </div>

        <div className="tuner-steps">
          <div className={`tstep ${playing ? 'on' : ''}`}>
            <div className="tstep-k">1 · {kit.verb}</div>
            <div className="tstep-big">{kit.verbArt}</div>
            <div className="tstep-v">
              {playing ? `Good, keep ${verb === 'bow' ? 'bowing' : 'plucking'} the ${target.name} string` : kit.howTo(target)}
            </div>
          </div>
          <div className="tstep">
            <div className="tstep-k">2 · You're playing</div>
            <div className="tstep-big" style={{ color: heardMidi !== null ? (ok ? 'var(--good)' : '#fff') : undefined }}>
              {heardMidi !== null ? midiName(heardMidi) : '—'}
            </div>
            <div className="tstep-v">
              {otherString && sel !== 'auto'
                ? `That sounds like the ${otherString.name} string. Aim for ${target.name}.`
                : `Aim for ${midiName(target.midi)}`}
            </div>
          </div>
          <div className={`tstep dir ${dir ?? ''}`}>
            <div className="tstep-k">3 · Turn</div>
            <div className="tstep-big">{dir === 'ok' ? '✅' : dir === 'up' ? '⬆️' : dir === 'down' ? '⬇️' : '…'}</div>
            <div className="tstep-v">
              {dir === 'ok'
                ? 'In tune! Stop turning'
                : dir === 'up'
                  ? 'Too low: tune UP (tighten)'
                  : dir === 'down'
                    ? 'Too high: tune DOWN (loosen)'
                    : 'Listening for your note…'}
            </div>
          </div>
        </div>

        <p className={`advice ${ok ? 'good' : ''}`}>{advice}</p>
        <div className="row wrap center">
          <LevelMeter level={frame?.rms ?? 0} />
          <button
            className="btn small"
            onClick={() => {
              muteUntil.current = performance.now() + 2600;
              steadySince.current = null;
              smoothed.current = null;
              kit.hear(target, active);
            }}
          >
            🔊 Hear {target.name}
          </button>
          {tuned.every(Boolean) && onDone && (
            <button className="btn primary" onClick={onDone}>
              All tuned! Next ▶
            </button>
          )}
        </div>
      </div>
    </MicGate>
  );
}

/** A tuner window: full screen on phones, a sheet on bigger screens. */
export function TunerSheet({ head, onClose, children }: { head: ReactNode; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="tuner-scrim" onClick={onClose}>
      <div className="tuner-sheet" role="dialog" aria-label="Tuner" onClick={(e) => e.stopPropagation()}>
        <div className="tuner-head">
          {head}
          <button className="btn small ghost tuner-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Confetti and a big "perfect!" when a string is in tune. */
function TunedParty({ name, color, all }: { name: string; color: string; all: boolean }) {
  const bits = Array.from({ length: all ? 60 : 32 }, (_, i) => {
    const a = (i / (all ? 60 : 32)) * Math.PI * 2 + Math.random() * 0.4;
    const d = 140 + Math.random() * (all ? 260 : 180);
    return {
      x: Math.cos(a) * d,
      y: Math.sin(a) * d - 40,
      r: Math.random() * 720 - 360,
      c: ['#ffd60a', '#52d273', '#2ec4f1', '#ff4d6d', '#e056fd', '#ffffff'][i % 6],
      delay: Math.random() * 0.12,
    };
  });
  return (
    <div className="tuned-party" aria-live="polite">
      {bits.map((b, i) => (
        <span
          key={i}
          className="confetti"
          style={{
            background: b.c,
            ['--x' as string]: `${b.x}px`,
            ['--y' as string]: `${b.y}px`,
            ['--r' as string]: `${b.r}deg`,
            animationDelay: `${b.delay}s`,
          }}
        />
      ))}
      <div className="tuned-badge" style={{ borderColor: color }}>
        <div className="tuned-check">✓</div>
        <div>{all ? 'All strings tuned! 🎉' : `${name} is perfect!`}</div>
      </div>
    </div>
  );
}

