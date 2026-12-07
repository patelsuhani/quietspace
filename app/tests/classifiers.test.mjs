import test from 'node:test';
import assert from 'node:assert/strict';
import { Resampler, classifyWindow } from '../src/lib/classifiers.ts';

test('classifiers distinguish silence and a loud speech event', () => {
  const quiet = classifyWindow(new Float32Array(100).fill(0.001), new Float32Array(521));
  assert.deepEqual(quiet, { rms: 'quiet', peak: 'quiet', speech: 'quiet', events: 'quiet' });
  const scores = new Float32Array(521); scores[64] = 0.9;
  const loud = classifyWindow(new Float32Array(100).fill(0.9), scores);
  assert.deepEqual(loud, { rms: 'busy', peak: 'busy', speech: 'busy', events: 'busy' });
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
