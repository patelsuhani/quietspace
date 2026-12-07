export type Level = 'quiet' | 'moderate' | 'busy';
export const algorithms = ['rms', 'peak', 'speech', 'events'] as const;
export type Algorithm = typeof algorithms[number];
export const algorithmLabels: Record<Algorithm, string> = { rms: 'RMS loudness', peak: 'Peak loudness', speech: 'YAMNet speech', events: 'YAMNet events' };
export type Classification = Record<Algorithm, Level>;

/** Baseline cutoffs are exploratory, not calibrated sound-pressure measurements. */
export function classifyWindow(samples: Float32Array, scores: Float32Array): Classification {
  if (!samples.length || scores.length !== 521) throw new Error('Invalid classifier input');
  let sum = 0; let peak = 0;
  for (const sample of samples) { if (!Number.isFinite(sample)) throw new Error('Invalid audio sample'); sum += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
  const rms = Math.sqrt(sum / samples.length);
  const speech = Math.max(scores[0], scores[1], scores[2], scores[63], scores[64], scores[65]);
  const loud = Math.max(...Array.from(scores.slice(6, 12)), ...Array.from(scores.slice(61, 67)));
  if (!Number.isFinite(speech) || !Number.isFinite(loud)) throw new Error('Invalid model output');
  return {
    rms: rms >= 0.12 ? 'busy' : rms >= 0.035 ? 'moderate' : 'quiet',
    peak: peak >= 0.8 ? 'busy' : peak >= 0.25 ? 'moderate' : 'quiet',
    speech: speech >= 0.65 ? 'busy' : speech >= 0.3 ? 'moderate' : 'quiet',
    events: loud >= 0.4 ? 'busy' : speech >= 0.3 ? 'moderate' : 'quiet',
  };
}

/** Streaming mono conversion and linear resampling, maintaining phase between buffers. */
export class Resampler {
  private pending: number[] = [];
  private offset = 0;
  private rate = 0;
  push(input: Float32Array, rate: number, channels: number): number[] {
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isInteger(channels) || channels < 1 || input.length % channels !== 0) throw new Error('Invalid audio format');
    if (rate !== this.rate) { this.pending = []; this.offset = 0; this.rate = rate; }
    for (let i = 0; i < input.length; i += channels) {
      let mono = 0;
      for (let c = 0; c < channels; c++) mono += input[i + c];
      this.pending.push(mono / channels);
    }
    const output: number[] = [];
    const step = rate / 16000;
    while (this.offset + 1 < this.pending.length) {
      const i = Math.floor(this.offset); const fraction = this.offset - i;
      output.push(this.pending[i] * (1 - fraction) + this.pending[i + 1] * fraction);
      this.offset += step;
    }
    const consumed = Math.min(Math.floor(this.offset), this.pending.length - 1);
    this.pending = this.pending.slice(consumed); this.offset -= consumed;
    return output;
  }
  reset() { this.pending = []; this.offset = 0; this.rate = 0; }
}
