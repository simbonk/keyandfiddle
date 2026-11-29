import { useRef, useState } from 'react';
import { usePitchListener, usePitchState } from '../audio/hooks';
import { centsBetween, freqToMidiFloat, midiName, midiToFreq } from '../audio/notes';
import { ding, playNote } from '../audio/synth';
import { MicGate } from '../ui/MicButton';
import { StringTuner, TunerSheet, type TunerKit } from '../ui/StringTuner';
import { STRINGS, stopFraction } from './theory';
import { VIOLIN_SIZES } from './touch/instrument';

const VIOLIN_KIT: TunerKit = {
  instrument: 'violin',
  strings: STRINGS,
  verb: 'Bow',
  verbArt: <span className="bow-arrows">⟵ 🎻 ⟶</span>,
  howTo: (s) => `Bow the ${s.name} string with long, smooth bows`,
  firstTip: 'Start with the G string, the thickest one.',
  advice: {
    wayLow: 'Too low. Turn the peg away from you (tighter) very slowly, or ask a grown-up to help.',
    low: 'A little low. Turn the fine tuner clockwise ↻ a tiny bit.',
    wayHigh: 'Too high. Turn the peg toward you (looser) very slowly.',
    high: 'A little high. Turn the fine tuner anticlockwise ↺ a tiny bit.',
  },
  art: (active) => <ViolinStringsArt active={active} />,
  hear: (s) => playNote(s.midi, 2, 0.8, 'violin'),
};

export function ViolinTuner({ onDone }: { onDone?: () => void }) {
  return <StringTuner kit={VIOLIN_KIT} onDone={onDone} />;
}
/** Cartoon violin head-on with the active string highlighted and a bow sweeping across it. */
export function ViolinStringsArt({ active }: { active: number }) {
  const xs = [-21, -7, 7, 21];
  return (
    <svg viewBox="-80 -150 160 300" className="violin-art" aria-hidden>
      <defs>
        <linearGradient id="wood" x1="0" x2="1">
          <stop offset="0" stopColor="#8a3d12" />
          <stop offset="0.5" stopColor="#c8692b" />
          <stop offset="1" stopColor="#8a3d12" />
        </linearGradient>
      </defs>
      <path
        d="M -60 30 C -60 0 -40 -10 -38 -20 C -36 -30 -55 -40 -55 -70 C -55 -95 -30 -100 0 -100 C 30 -100 55 -95 55 -70 C 55 -40 36 -30 38 -20 C 40 -10 60 0 60 30 C 60 70 35 85 0 85 C -35 85 -60 70 -60 30 Z"
        fill="url(#wood)"
        stroke="#4a1f08"
        strokeWidth="2"
      />
      <rect x="-14" y="-150" width="28" height="140" rx="6" fill="#1a1a1a" />
      <rect x="-26" y="28" width="52" height="5" rx="2" fill="#f2d7a8" />
      {xs.map((x, i) => (
        <line
          key={i}
          x1={x * 0.45}
          y1={-150}
          x2={x}
          y2={80}
          stroke={i === active ? STRINGS[i].color : '#ddd'}
          strokeWidth={i === active ? 3.5 - i * 0.4 : 1.6 - i * 0.2}
          className={i === active ? 'string-vibrate' : ''}
        />
      ))}
      <g className="bow-sweep">
        <rect x="-120" y="10" width="240" height="4" rx="2" fill="#5b3a1a" />
        <rect x="-120" y="14" width="240" height="2" fill="#f5f0e6" />
        <rect x="88" y="6" width="22" height="12" rx="3" fill="#222" />
      </g>
      <text x="0" y="122" textAnchor="middle" className="art-label">
        {STRINGS[active].name} string
      </text>
    </svg>
  );
}

/** The tuner in its own full-screen window (a sheet on bigger screens): strings, or finger tapes. */
export function TunerModal({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [tab, setTab] = useState<'strings' | 'tapes'>('strings');
  return (
    <TunerSheet
      onClose={onClose}
      head={
        <div className="seg">
          <button className={tab === 'strings' ? 'on' : ''} onClick={() => setTab('strings')}>
            Tune strings
          </button>
          <button className={tab === 'tapes' ? 'on' : ''} onClick={() => setTab('tapes')}>
            Finger tapes
          </button>
        </div>
      }
    >
      {tab === 'strings' ? (
        <ViolinTuner
          onDone={
            onDone &&
            (() => {
              onDone();
              onClose();
            })
          }
        />
      ) : (
        <TapeGuide />
      )}
    </TunerSheet>
  );
}

/** Where beginner finger tapes go, measured from the nut, and a listening check for each. */
const TAPES = [
  { finger: 1, semis: 2, name: '1st finger', hint: 'pointer' },
  { finger: 2, semis: 4, name: '2nd finger', hint: 'middle (high 2)' },
  { finger: 3, semis: 5, name: '3rd finger', hint: 'ring' },
  { finger: 4, semis: 7, name: '4th finger', hint: 'pinky (optional)' },
];
const SCALE_MM = 328;
const TAPE_OK = 15; // cents: a tape this close is fine for a beginner

function TapeGuide() {
  const [size, setSize] = useState(() => {
    try {
      return (JSON.parse(localStorage.getItem('kf.tv.opts') || '{}').size as string) || '4/4';
    } catch {
      return '4/4';
    }
  });
  const [check, setCheck] = useState<number | null>(null);
  const k = VIOLIN_SIZES.find((z) => z[0] === size)?.[1] ?? 1;
  const mm = (semis: number) => SCALE_MM * k * stopFraction(semis);
  const inch = (v: number) => (v / 25.4).toFixed(2);

  return (
    <div className="panel tuner tapes">
      <p className="muted small" style={{ margin: 0 }}>
        Thin tape across the fingerboard shows where each finger goes. Tune the strings first, then measure from the
        nut (the little ridge where the strings leave the pegbox) toward the bridge.
      </p>
      <div className="opt-row">
        <b>Violin size</b>
        <div className="seg">
          {VIOLIN_SIZES.map(([n]) => (
            <button key={n} className={n === size ? 'on' : ''} onClick={() => setSize(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="tape-list">
        {TAPES.map((t, i) => (
          <div key={t.finger} className={`tape-row ${check === i ? 'on' : ''}`}>
            <span className="tape-dot" style={{ background: ['', '#ff9f1c', '#52d273', '#2ec4f1', '#e056fd'][t.finger] }}>
              {t.finger}
            </span>
            <span className="tape-name">
              <b>{t.name}</b>
              <span className="muted small"> {t.hint}</span>
            </span>
            <span className="tape-mm">
              <b>{Math.round(mm(t.semis))} mm</b>
              <span className="muted small"> {inch(mm(t.semis))} in</span>
            </span>
            <button className={`btn small ${check === i ? 'primary' : 'ghost'}`} onClick={() => setCheck(check === i ? null : i)}>
              Check
            </button>
          </div>
        ))}
      </div>
      {check !== null ? (
        <MicGate why="I listen to check each taped note.">
          <TapeCheck key={check} semis={TAPES[check].semis} finger={TAPES[check].finger} />
        </MicGate>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Measure with a ruler, or press where the note sounds right and stick the tape just behind your fingertip.
          Then tap <b>Check</b> on a tape and play it on the A string: I'll tell you if the tape needs to move.
        </p>
      )}
    </div>
  );
}

/** Listen to a taped note on the A string and say which way to move the tape. */
function TapeCheck({ semis, finger }: { semis: number; finger: number }) {
  const frame = usePitchState(true);
  const muteUntil = useRef(0);
  const smoothed = useRef<number | null>(null);
  const [good, setGood] = useState(false);
  const target = STRINGS[2].midi + semis;
  const steady = useRef<number | null>(null);
  usePitchListener((f) => {
    const fq = f.t < muteUntil.current ? 0 : f.freq;
    if (!fq) {
      steady.current = null;
      return;
    }
    const c = centsBetween(fq, midiToFreq(target));
    if (Math.abs(c) > 150) return;
    smoothed.current = smoothed.current === null ? c : smoothed.current * 0.7 + c * 0.3;
    if (Math.abs(smoothed.current) < TAPE_OK) {
      if (steady.current === null) steady.current = f.t;
      else if (f.t - steady.current > 700 && !good) {
        setGood(true);
        ding(true);
      }
    } else steady.current = null;
  });
  const heard = frame && frame.t >= muteUntil.current && frame.freq ? centsBetween(frame.freq, midiToFreq(target)) : null;
  const near = heard !== null && Math.abs(heard) <= 150;
  const c = near ? (smoothed.current ?? heard) : null;
  const msg =
    heard === null
      ? `Press finger ${finger} right on its tape on the A string and bow.`
      : !near
        ? `That's ${midiName(Math.round(freqToMidiFloat(frame!.freq)))}. Aim for ${midiName(target)} on the A string.`
        : Math.abs(c!) < TAPE_OK
          ? 'Right on! This tape is in a good spot ✅'
          : c! > 0
            ? 'A bit high: move the tape a little toward the scroll (away from the bridge).'
            : 'A bit low: move the tape a little toward the bridge.';
  return (
    <div className={`tape-check ${good ? 'good' : ''}`}>
      <div className="tape-target">
        <span style={{ color: STRINGS[2].color }}>{midiName(target)}</span>
        <span className="muted small">
          {c === null ? 'listening…' : `${c > 0 ? '+' : ''}${Math.round(c)}¢`}
        </span>
      </div>
      <p className="advice">{msg}</p>
      <button
        className="btn small"
        onClick={() => {
          muteUntil.current = performance.now() + 2600;
          smoothed.current = null;
          playNote(target, 2, 0.8, 'violin');
        }}
      >
        🔊 Hear {midiName(target)}
      </button>
    </div>
  );
}
