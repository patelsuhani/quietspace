export type Level = 'quiet' | 'moderate' | 'busy';
export const algorithms = ['rms', 'peak', 'speech', 'events'] as const;
export type Algorithm = typeof algorithms[number];
export const algorithmLabels: Record<Algorithm, string> = { rms: 'RMS loudness', peak: 'Peak loudness', speech: 'YAMNet speech', events: 'YAMNet events' };
export type Classification = Record<Algorithm, Level>;

/** Exploratory cutoffs; amplitude values are not calibrated sound pressure. */
export function classifyAlgorithm(algorithm: Algorithm, samples: Float32Array, scores: Float32Array): Level {
  if (!samples.length || scores.length !== 521) throw new Error('Invalid classifier input');
  if (algorithm === 'rms' || algorithm === 'peak') {
    let sum = 0; let peak = 0;
    for (const sample of samples) {
      if (!Number.isFinite(sample)) throw new Error('Invalid audio sample');
      if (algorithm === 'rms') sum += sample * sample;
      else peak = Math.max(peak, Math.abs(sample));
    }
    const value = algorithm === 'rms' ? Math.sqrt(sum / samples.length) : peak;
    return value >= (algorithm === 'rms' ? 0.12 : 0.8) ? 'busy' : value >= (algorithm === 'rms' ? 0.035 : 0.25) ? 'moderate' : 'quiet';
  }
  const speech = Math.max(scores[0], scores[1], scores[2], scores[63], scores[64], scores[65]);
  if (!Number.isFinite(speech)) throw new Error('Invalid model output');
  if (algorithm === 'speech') return speech >= 0.65 ? 'busy' : speech >= 0.3 ? 'moderate' : 'quiet';
  const loud = Math.max(...Array.from(scores.slice(6, 12)), ...Array.from(scores.slice(61, 67)));
  if (!Number.isFinite(loud)) throw new Error('Invalid model output');
  return loud >= 0.4 ? 'busy' : speech >= 0.3 ? 'moderate' : 'quiet';
}

export function classifyWindow(samples: Float32Array, scores: Float32Array): Classification {
  return Object.fromEntries(algorithms.map(algorithm => [algorithm, classifyAlgorithm(algorithm, samples, scores)])) as Classification;
}

export function benchmarkClassifiers(samples: Float32Array, scores: Float32Array, now: () => number = () => performance.now()) {
  const outputs = {} as Classification;
  const durations = {} as Record<Algorithm, number>;
  for (const algorithm of algorithms) {
    const start = now();
    outputs[algorithm] = classifyAlgorithm(algorithm, samples, scores);
    durations[algorithm] = now() - start;
  }
  return { outputs, durations };
}

export function calibrationFeatures(samples: Float32Array, scores: Float32Array) {
  if (!samples.length || scores.length !== 521) throw new Error('Invalid classifier input');
  let sum = 0; let peak = 0;
  for (const sample of samples) { if (!Number.isFinite(sample)) throw new Error('Invalid audio sample'); sum += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
  const speech = Math.max(scores[0], scores[1], scores[2], scores[63], scores[64], scores[65]);
  const loud = Math.max(...Array.from(scores.slice(6, 12)), ...Array.from(scores.slice(61, 67)));
  if (!Number.isFinite(speech) || !Number.isFinite(loud)) throw new Error('Invalid model output');
  return { rms: Math.sqrt(sum / samples.length), peak, speech, loud };
}

/** Aggregate recent classifications only when at least 60% agree. */
export function aggregateRecent(readings: { level: Level; time: number }[], now: number): Level | null {
  const recent = readings.filter(item => item.time <= now && now - item.time <= 35000).slice(-5);
  if (recent.length < 3) return null;
  const counts = { quiet: 0, moderate: 0, busy: 0 };
  for (const item of recent) counts[item.level]++;
  return (['quiet', 'moderate', 'busy'] as const).find(level => counts[level] / recent.length >= 0.6) ?? null;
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
