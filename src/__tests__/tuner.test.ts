import { describe, expect, it } from 'vitest';
import { centsBetween, midiToFreq } from '../audio/notes';
import { PitchDetector } from '../audio/pitch';
import { renderPluck } from '../guitar/pluck';
import { GSTRINGS } from '../guitar/theory';
import { fold, whichString } from '../ui/StringTuner';

const SR = 48000;
const S = GSTRINGS.map((s) => ({ ...s, nickname: '' }));

describe('guitar tuner', () => {
  // what the live mic sees: a 2048-sample window, detector limited to 60..2100 Hz
  GSTRINGS.forEach((s, i) => {
    for (const off of [-30, 0, 30])
      it(`hears the ${s.name} string ${off} cents off`, () => {
        const f = midiToFreq(s.midi) * 2 ** (off / 1200);
        const buf = renderPluck(f, SR, 1);
        const r = new PitchDetector(2048, SR, 60, 2100).detect(buf.slice(9600, 9600 + 2048));
        expect(r.freq).toBeGreaterThan(0);
        expect(whichString(S, r.freq, true)).toBe(i);
        const c = fold(centsBetween(r.freq, midiToFreq(s.midi)), true);
        expect(Math.abs(c - off)).toBeLessThan(8);
      });
  });
  it('treats an octave-high reading of the low E as the low E', () => {
    expect(whichString(S, midiToFreq(52), true)).toBe(0);
    expect(fold(1205, true)).toBe(5);
  });
  it('keeps a plain A string reading on the A string', () => {
    expect(whichString(S, midiToFreq(45), true)).toBe(1);
  });
});
