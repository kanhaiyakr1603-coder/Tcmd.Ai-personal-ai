import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePasswordStrength } from './passwordStrength.ts';

test('returns Empty with score 0 for blank password', () => {
  const res = evaluatePasswordStrength('', 4);
  assert.equal(res.score, 0);
  assert.equal(res.label, 'Empty');
});

test('scores short simple passwords as Weak', () => {
  const res = evaluatePasswordStrength('abc', 4);
  assert.equal(res.label, 'Weak');
  assert.equal(res.score, 1);
});

test('scores 12+ character mixed passphrases as Strong', () => {
  const res4 = evaluatePasswordStrength('SonalStudy!2026', 4);
  assert.equal(res4.label, 'Strong');
  assert.equal(res4.score, 4);

  const res5 = evaluatePasswordStrength('SonalStudy!2026', 5);
  assert.equal(res5.label, 'Strong');
  assert.equal(res5.score, 5);
});
