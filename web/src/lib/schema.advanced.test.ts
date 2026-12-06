import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVisible, type Failure, type Field } from './schema.ts';

const plain: Field = { name: 'host', type: 'textbox' };
const expert: Field = { name: 'Timeout', type: 'number', advanced: true };

test('plain fields are always visible', () => {
  assert.equal(isVisible(plain, false, []), true);
  assert.equal(isVisible(plain, true, []), true);
});

test('advanced fields need the switch', () => {
  assert.equal(isVisible(expert, false, []), false);
  assert.equal(isVisible(expert, true, []), true);
});

test('an advanced field with a failure stays visible, ignoring case', () => {
  const failures: Failure[] = [{ propertyName: 'timeout', errorMessage: 'bad' }];
  assert.equal(isVisible(expert, false, failures), true);
});

test('a failure of another field does not help', () => {
  assert.equal(isVisible(expert, false, [{ propertyName: 'host', errorMessage: 'bad' }, { errorMessage: 'general' }]), false);
});

test('hidden fields stay hidden whatever the switch says', () => {
  const hidden: Field = { name: 'x', type: 'textbox', hidden: 'hidden' };
  assert.equal(isVisible(hidden, true, []), false);
  assert.equal(isVisible({ ...expert, hidden: 'hidden' }, true, [{ propertyName: 'Timeout', errorMessage: 'bad' }]), false);
});

test('advanced false counts as plain', () => {
  assert.equal(isVisible({ ...plain, advanced: false }, false, []), true);
});
