export type Level = 'quiet' | 'moderate' | 'busy';
export const algorithms = ['rms', 'peak', 'speech', 'events', 'hybrid'] as const;
export type Algorithm = typeof algorithms[number];
export const algorithmLabels: Record<Algorithm, string> = { rms: 'RMS loudness', peak: 'Peak loudness', speech: 'YAMNet speech', events: 'YAMNet events', hybrid: 'Hybrid (intensity + sound type)' };
export type Classification = Record<Algorithm, Level>;

/** Exploratory cutoffs; amplitude values are not calibrated sound pressure. */
export function classifyAlgorithm(algorithm: Algorithm, samples: Float32Array, scores: Float32Array): Level {
  if (!samples.length || scores.length !== 521) throw new Error('Invalid classifier input');
  if (algorithm === 'hybrid') {
    const { rms, scores: categoryScores } = acousticFeatures(samples, scores);
    return classifyHybrid(rms, categoryScores);
  }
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

// Grouped AudioSet labels: these indices match the bundled yamnet_labels.txt.
// Max pooling avoids counting correlated parent/child labels as separate sounds.
export const categories = ['conversation', 'ventilation', 'traffic', 'study', 'music', 'disturbance'] as const;
export type Category = typeof categories[number];
export type CategoryValues = Record<Category, number>;
export const categoryLabels: Record<Category, string> = {
  conversation: 'Conversation / speech',
  ventilation: 'Ventilation / steady hum',
  traffic: 'Traffic / vehicles',
  study: 'Typing / writing',
  music: 'Music',
  disturbance: 'Intermittent sounds',
};
const categoryIndices: Record<Category, number[]> = {
  conversation: [0, 1, 2, 63, 64, 65],
  ventilation: [406, 407, 490, 510],
  traffic: [294, 300, 321],
  study: [378, 380, 381],
  music: [132, 262],
  disturbance: [6, 7, 8, 9, 10, 11, 42, 58, 61, 62, 348, 351],
};
// Initial heuristics, not calibrated or probabilities of study suitability.
export const categoryThresholds: CategoryValues = {
  conversation: 0.30, ventilation: 0.30, traffic: 0.30, study: 0.30, music: 0.30, disturbance: 0.30,
};
export const mapCategories = (fn: (category: Category) => number): CategoryValues =>
  Object.fromEntries(categories.map(category => [category, fn(category)])) as CategoryValues;

export function groupScores(scores: Float32Array): CategoryValues {
  if (scores.length !== 521) throw new Error('Expected 521 YAMNet scores');
  return mapCategories(category => {
    const values = categoryIndices[category].map(index => scores[index]);
    if (values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) throw new Error('Invalid model score');
    return Math.max(...values);
  });
}

export function acousticFeatures(samples: Float32Array, scores: Float32Array) {
  if (!samples.length) throw new Error('Empty audio window');
  let sum = 0, peak = 0;
  for (const sample of samples) {
    if (!Number.isFinite(sample)) throw new Error('Invalid audio sample');
    sum += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  const rms = Math.sqrt(sum / samples.length);
  return { rms, peak, dbfs: rmsToDbfs(rms), scores: groupScores(scores) };
}

// dBFS is relative to digital full scale, not calibrated sound pressure.
// Floor at -100 dBFS so silence can be stored as a finite numeric value.
export function rmsToDbfs(rms: number) {
  if (!Number.isFinite(rms) || rms < 0) throw new Error('Invalid RMS');
  return Math.max(-100, Math.min(0, 20 * Math.log10(Math.max(1e-5, rms))));
}

export const hybridThresholds = { rmsVeryHigh: 0.12, rmsModerate: 0.035, disruptiveHigh: 0.40, speechHigh: 0.65, speechModerate: 0.30, musicTraffic: 0.50, elevatedRms: 0.06 };
/** Optional subjective summary; acoustic profile is the primary output. */
export function classifyHybrid(rms: number, scores: CategoryValues): Level {
  const t = hybridThresholds;
  if (rms >= t.rmsVeryHigh || scores.disturbance >= t.disruptiveHigh ||
      (scores.conversation >= t.speechHigh && rms >= t.rmsModerate) ||
      (Math.max(scores.music, scores.traffic) >= t.musicTraffic && rms >= t.elevatedRms)) return 'busy';
  if (rms >= t.rmsModerate || scores.conversation >= t.speechModerate ||
      Math.max(scores.music, scores.traffic, scores.disturbance) >= t.speechModerate) return 'moderate';
  return 'quiet';
}

export type AcousticObservation = { time: number; rms: number; scores: CategoryValues };
export type AcousticProfile = { frequencies: CategoryValues; dbfs: number; windowCount: number };
/** Percentages describe detections in sampled windows, not elapsed time or source loudness. */
export function aggregateAcoustic(observations: AcousticObservation[], now: number): AcousticProfile | null {
  const recent = observations.filter(row => row.time <= now && now - row.time <= 35000).slice(-5);
  if (recent.length < 3) return null;
  return {
    frequencies: mapCategories(category => recent.filter(row => row.scores[category] >= categoryThresholds[category]).length / recent.length),
    dbfs: rmsToDbfs(Math.sqrt(recent.reduce((sum, row) => sum + row.rms ** 2, 0) / recent.length)),
    windowCount: recent.length,
  };
}
/** Device intensities are not averaged into room sound pressure. Return a range instead. */
export function summarizeRoomProfiles(profiles: AcousticProfile[]) {
  if (!profiles.length) return null;
  const values = profiles.map(profile => profile.dbfs);
  return {
    frequencies: mapCategories(category => profiles.reduce((sum, profile) => sum + profile.frequencies[category], 0) / profiles.length),
    minDbfs: Math.min(...values),
    maxDbfs: Math.max(...values),
    contributors: profiles.length,
  };
}
export function persistenceLabel(fraction: number) {
  return fraction >= 0.8 ? 'Persistent' : fraction >= 0.4 ? 'Frequent' : fraction > 0 ? 'Occasional' : 'Not recently detected';
}
