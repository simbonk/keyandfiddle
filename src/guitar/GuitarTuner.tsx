import { StringTuner, TunerSheet, type TunerKit } from '../ui/StringTuner';
import { pluck, unlockGuitar } from './pluck';
import { GSTRINGS } from './theory';

/** Standard tuning, thickest string first: E A D G B e */
const NICK = [
  'the thickest string, nearest your chin',
  'the second thickest string',
  'the third string',
  'the fourth string',
  'the fifth string',
  'the thinnest string, nearest the floor',
];
const STRINGS = GSTRINGS.map((s, i) => ({ ...s, nickname: NICK[i] }));

const GUITAR_KIT: TunerKit = {
  instrument: 'guitar',
  strings: STRINGS,
  verb: 'Pluck',
  verbArt: <span className="pluck-hand">👆</span>,
  howTo: (s) => `Pluck the ${s.name} string, ${s.nickname}, and let it ring`,
  firstTip: 'Start with the thick E string.',
  advice: {
    wayLow: 'Too low. Turn its tuning key slowly to tighten the string, or ask a grown-up to help.',
    low: 'A little low. Tighten the tuning key a tiny bit.',
    wayHigh: 'Too high. Turn its tuning key slowly to loosen the string.',
    high: 'A little high. Loosen the tuning key a tiny bit.',
  },
  art: (active) => <GuitarHeadArt active={active} />,
  hear: (s, i) => {
    unlockGuitar();
    pluck(i, s.midi, 0.9);
  },
  foldOctaves: true,
};

export function GuitarTuner({ onDone }: { onDone?: () => void }) {
  return <StringTuner kit={GUITAR_KIT} onDone={onDone} />;
}

/** The guitar tuner in its own window. */
export function GuitarTunerModal({ onClose }: { onClose: () => void }) {
  return (
    <TunerSheet onClose={onClose} head={<b className="tuner-title">🎸 Tune my guitar</b>}>
      <GuitarTuner onDone={onClose} />
    </TunerSheet>
  );
}

/**
 * Cartoon guitar headstock, three tuning keys a side, with the active string and
 * its key lit up (so you can see which key to turn) and the string wiggling.
 */
export function GuitarHeadArt({ active }: { active: number }) {
  // keys: E A D on the left (nut upward), G B e on the right (top down to the nut)
  const keyAt = (i: number) => (i < 3 ? { x: -44, y: -40 - i * 34 } : { x: 44, y: -108 + (i - 3) * 34 });
  const nutX = (i: number) => -15 + i * 6;
  return (
    <svg viewBox="-80 -150 160 300" className="violin-art guitar-art" aria-hidden>
      <defs>
        <linearGradient id="gwood" x1="0" x2="1">
          <stop offset="0" stopColor="#7a3f14" />
          <stop offset="0.5" stopColor="#b5652a" />
          <stop offset="1" stopColor="#7a3f14" />
        </linearGradient>
      </defs>
      {/* headstock */}
      <path d="M -30 -20 L -34 -140 Q 0 -152 34 -140 L 30 -20 Z" fill="url(#gwood)" stroke="#3f1c06" strokeWidth="2" />
      {/* neck */}
      <rect x="-20" y="-22" width="40" height="120" fill="#2a1a10" />
      <rect x="-21" y="-24" width="42" height="5" rx="2" fill="#f2e6c8" />
      {[20, 52, 80].map((y) => (
        <rect key={y} x="-20" y={y} width="40" height="2" fill="#c9c2b0" />
      ))}
      {STRINGS.map((s, i) => {
        const k = keyAt(i);
        const on = i === active;
        return (
          <g key={i}>
            {/* tuning key */}
            <line x1={k.x * 0.62} y1={k.y} x2={k.x} y2={k.y} stroke="#ddd" strokeWidth="3" />
            <ellipse
              cx={k.x + (k.x < 0 ? -10 : 10)}
              cy={k.y}
              rx="12"
              ry="9"
              fill={on ? s.color : '#e8e2d2'}
              stroke={on ? '#fff' : '#8a8273'}
              strokeWidth="2"
              className={on ? 'key-turn' : ''}
            />
            <circle cx={k.x * 0.62} cy={k.y} r="4" fill="#cfc8b8" />
            {/* string: from its key post to the nut, then down the neck */}
            <polyline
              points={`${k.x * 0.62},${k.y} ${nutX(i)},-22 ${nutX(i)},110`}
              fill="none"
              stroke={on ? s.color : '#ddd'}
              strokeWidth={on ? 3.2 - i * 0.3 : 1.6 - i * 0.15}
              className={on ? 'string-vibrate' : ''}
            />
          </g>
        );
      })}
      <text x="0" y="132" textAnchor="middle" className="art-label">
        {STRINGS[active].name} string
      </text>
    </svg>
  );
}
