import test from 'node:test';
import assert from 'node:assert/strict';
import { Resampler, classifyWindow } from '../src/lib/classifiers.ts';

test('classifiers distinguish silence and a loud speech event', () => {
  const quiet = classifyWindow(new Float32Array(100).fill(0.001), new Float32Array(521));
  assert.deepEqual(quiet, { rms: 'quiet', peak: 'quiet', speech: 'quiet', events: 'quiet', hybrid: 'quiet' });
  const scores = new Float32Array(521); scores[64] = 0.9;
  const loud = classifyWindow(new Float32Array(100).fill(0.9), scores);
  assert.deepEqual(loud, { rms: 'busy', peak: 'busy', speech: 'busy', events: 'busy', hybrid: 'busy' });
  assert.throws(() => classifyWindow(new Float32Array(), scores));
});

test('resampler preserves phase across irregular stereo chunks', () => {
  const input = Float32Array.from({ length: 960 }, (_, i) => Math.sin(Math.floor(i / 2) / 12));
  const whole = new Resampler().push(input, 48000, 2);
  const split = new Resampler();
  const chunks = [...split.push(input.slice(0, 122), 48000, 2), ...split.push(input.slice(122, 468), 48000, 2), ...split.push(input.slice(468), 48000, 2)];
  assert.equal(chunks.length, whole.length);
  chunks.forEach((value, i) => assert.ok(Math.abs(value - whole[i]) < 1e-8));
});

test('benchmark reports an individual duration for every classifier', async () => {
  const { benchmarkClassifiers } = await import('../src/lib/classifiers.ts');
  let clock = 0;
  const result = benchmarkClassifiers(new Float32Array(16), new Float32Array(521), () => clock++);
  assert.deepEqual(result.durations, { rms: 1, peak: 1, speech: 1, events: 1, hybrid: 1 });
  assert.deepEqual(result.outputs, { rms: 'quiet', peak: 'quiet', speech: 'quiet', events: 'quiet', hybrid: 'quiet' });
});

test('temporal consensus requires recent observations and 60 percent agreement', async () => {
  const { aggregateRecent } = await import('../src/lib/classifiers.ts');
  const levels = (values, time = 100000) => values.map((level, i) => ({ level, time: time - i * 5000 }));
  assert.equal(aggregateRecent(levels(['quiet', 'quiet']), 100000), null);
  assert.equal(aggregateRecent(levels(['quiet', 'quiet', 'busy']), 100000), 'quiet');
  assert.equal(aggregateRecent(levels(['quiet', 'busy', 'moderate']), 100000), null);
  assert.equal(aggregateRecent(levels(['busy', 'busy', 'busy'], 1000), 100000), null);
  assert.equal(aggregateRecent([{ level: 'busy', time: 100001 }, ...levels(['quiet', 'quiet'])], 100000), null);
});

test('grouped scores preserve overlapping sounds and use maximum, not sum', async () => {
  const { groupScores, acousticFeatures, rmsToDbfs, classifyHybrid } = await import('../src/lib/classifiers.ts');
  const scores = new Float32Array(521);
  scores[0] = 0.7; scores[2] = 0.8; scores[407] = 0.9; scores[321] = 0.5;
  const grouped = groupScores(scores);
  assert.ok(Math.abs(grouped.conversation - 0.8) < 1e-6);
  assert.ok(Math.abs(grouped.ventilation - 0.9) < 1e-6);
  assert.equal(grouped.traffic, 0.5);
  assert.equal(grouped.study, 0);
  assert.equal(rmsToDbfs(0), -100);
  assert.ok(Math.abs(acousticFeatures(new Float32Array(10).fill(0.1), scores).dbfs + 20) < 1e-5);
  assert.equal(classifyHybrid(0.04, grouped), 'busy');
  scores.fill(0); scores[407] = 0.9;
  assert.equal(classifyHybrid(0.01, groupScores(scores)), 'quiet');
});
test('acoustic persistence uses recent sampled windows and does not require a single winning class', async () => {
  const { mapCategories, aggregateAcoustic, summarizeRoomProfiles } = await import('../src/lib/classifiers.ts');
  const rows = Array.from({length: 5}, (_, i) => ({time: 100000-i*5000, rms: 0.01, scores: mapCategories(c => c === 'ventilation' || (c === 'conversation' && i < 3) ? 0.8 : 0)}));
  assert.equal(aggregateAcoustic(rows.slice(0,2), 100000), null);
  assert.equal(aggregateAcoustic(rows, 200000), null);
  const profile = aggregateAcoustic(rows, 100000);
  assert.equal(profile.frequencies.ventilation, 1);
  assert.equal(profile.frequencies.conversation, 0.6);
  assert.equal(profile.dbfs, -40);
  const second = {...profile, dbfs: -20, frequencies: mapCategories(() => 0)};
  const room = summarizeRoomProfiles([profile, second]);
  assert.equal(room.frequencies.conversation, 0.3);
  assert.equal(room.minDbfs, -40);
  assert.equal(room.maxDbfs, -20);
});
