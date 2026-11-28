import { test } from 'node:test';
import assert from 'node:assert/strict';
import { burstGate } from './celebrate.ts';

test('the first call is allowed', () => {
  assert.equal(burstGate(1000)(5000), true);
  assert.equal(burstGate(1000)(0), true);
});

test('a call within the gap after an allowed one is refused', () => {
  const gate = burstGate(1000);
  assert.equal(gate(5000), true);
  assert.equal(gate(5001), false);
  assert.equal(gate(5999), false);
});

test('a call after the gap is allowed again', () => {
  const gate = burstGate(1000);
  assert.equal(gate(5000), true);
  assert.equal(gate(6000), true);
  assert.equal(gate(6500), false);
  assert.equal(gate(7000), true);
});

test('a refused call does not extend the lock', () => {
  const gate = burstGate(1000);
  assert.equal(gate(5000), true);
  assert.equal(gate(5900), false);
  assert.equal(gate(6000), true);
});

test('every gate has its own state', () => {
  const a = burstGate(1000);
  const b = burstGate(1000);
  assert.equal(a(5000), true);
  assert.equal(b(5100), true);
  assert.equal(a(5200), false);
  assert.equal(b(5200), false);
});
