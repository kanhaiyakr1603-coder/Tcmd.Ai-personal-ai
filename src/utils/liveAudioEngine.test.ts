import assert from 'node:assert/strict';
import test from 'node:test';
import {
  base64ToInt16,
  computeRmsLevel,
  downsampleFloat32ToInt16,
  int16ToBase64,
  int16ToFloat32,
} from './liveAudioEngine.ts';

test('downsampleFloat32ToInt16 preserves length at 16kHz and downsamples 48kHz to 16kHz cleanly', () => {
  const input16k = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const out16k = downsampleFloat32ToInt16(input16k, 16000, 16000);
  assert.equal(out16k.length, 5);
  assert.equal(out16k[0], 0);
  assert.ok(out16k[1] > 16000 && out16k[1] < 16500);
  assert.ok(out16k[2] < -16000 && out16k[2] > -16500);
  assert.equal(out16k[3], 32767);
  assert.equal(out16k[4], -32768);

  // 48kHz -> 16kHz is 3:1 reduction
  const input48k = new Float32Array(480).fill(0.25);
  const outDown = downsampleFloat32ToInt16(input48k, 48000, 16000);
  assert.equal(outDown.length, 160);
  assert.ok(Math.abs(outDown[0] - 8192) <= 2);
});

test('int16ToBase64 and base64ToInt16 round-trip PCM16 audio losslessly', () => {
  const original = new Int16Array([-32768, -12345, -1, 0, 1, 12345, 32767]);
  const encoded = int16ToBase64(original);
  assert.ok(encoded.length > 0);
  const decoded = base64ToInt16(encoded);
  assert.deepEqual(Array.from(decoded), Array.from(original));
});

test('int16ToFloat32 and computeRmsLevel calculate bounded audio energy', () => {
  const silent = new Float32Array(256).fill(0);
  assert.equal(computeRmsLevel(silent), 0);

  const loud = int16ToFloat32(new Int16Array(256).fill(24000));
  const level = computeRmsLevel(loud);
  assert.ok(level > 0.5 && level <= 1);
});
