// Run: node tools/qa/test_reminders.mjs — one-line reminder keys/helpers + their survival through sync merge/normalize.
import assert from 'node:assert/strict';
import { MAX_REMINDER, remQKey, remUKey, cleanReminder, cardRemKey, reminderOf, topicReminders } from '../../src/lib/reminders.js';
import { mergeStores as m, normalize } from '../../src/lib/merge.js';

// keys
assert.equal(remQKey('interview-qa.core-java', '12'), 'r:interview-qa.core-java#q:12');
assert.equal(remUKey('dsa.arrays', '1-two-sum'), 'r:dsa.arrays#u:1-two-sum');

// clean: single line, collapsed whitespace, max length
assert.equal(cleanReminder('  use   two\npointers \t '), 'use two pointers');
assert.equal(cleanReminder(undefined), '');
assert.equal(cleanReminder('x'.repeat(500)).length, MAX_REMINDER);
assert.equal(MAX_REMINDER, 160);

// card → reminder key (q cards by question id, d cards by DSA anchor, others none)
assert.equal(cardRemKey({ id: 't1#q:7', type: 'q', topic: 't1' }), 'r:t1#q:7');
assert.equal(cardRemKey({ id: 't1#q:abc-def', type: 'q', topic: 't1', anchor: '' }), 'r:t1#q:abc-def');
assert.equal(cardRemKey({ id: 'dsa.a#d:x1', type: 'd', topic: 'dsa.a', anchor: '3-kadane' }), 'r:dsa.a#u:3-kadane');
assert.equal(cardRemKey({ id: 'dsa.a#d:x1', type: 'd', topic: 'dsa.a', anchor: '' }), '');
assert.equal(cardRemKey({ id: 't1#rq:zz', type: 'rq', topic: 't1' }), '');
assert.equal(cardRemKey(null), '');

// reading
const notes = {
  'r:t1#q:7': { md: '  hash map  ', use: true, updatedAt: 5 },
  'r:t1#u:2-b': { md: 'sliding window', use: true, updatedAt: 6 },
  'r:t1#q:8': { md: '', use: true, updatedAt: 7 },                 // cleared (tombstone)
  'r:t10#q:1': { md: 'other topic', use: true, updatedAt: 8 },     // prefix must not leak (t1 vs t10)
  'n:t1#q:7': { md: 'a note', use: true, updatedAt: 9 },
};
assert.equal(reminderOf(notes, 'r:t1#q:7'), 'hash map');
assert.equal(reminderOf(notes, 'r:t1#q:8'), '');
assert.equal(reminderOf(notes, 'r:missing'), '');
assert.equal(reminderOf(undefined, 'r:t1#q:7'), '');
assert.deepEqual(topicReminders(notes, 't1'), [
  { key: 'r:t1#q:7', kind: 'q', id: '7', text: 'hash map' },
  { key: 'r:t1#u:2-b', kind: 'u', id: '2-b', text: 'sliding window' },
]);

// sync: reminder + edited-code keys survive normalize and merge (last-write-wins, clears propagate)
const long = 'y'.repeat(MAX_REMINDER);
const A = { version: 1, topics: {}, days: [], qa: {}, notes: {
  'r:dsa.arrays#u:1-two-sum': { md: 'complement in a map', use: true, updatedAt: 100 },
  'r:interview-qa.core-java#q:12': { md: long, use: true, updatedAt: 100 },
  'e:dsa.arrays#b17': { md: 'int[] twoSum(int[] a, int t) {\n    // mine\n}', use: true, updatedAt: 100 },
} };
const B = { version: 1, topics: {}, days: [], qa: {}, notes: {
  'r:dsa.arrays#u:1-two-sum': { md: '', use: true, updatedAt: 200 },           // cleared later on another device
  'e:dsa.arrays#b17': { md: 'int[] twoSum(int[] a, int t) {\n    // mine\n}', use: false, updatedAt: 150 }, // toggled to Original
} };
const nA = normalize(A);
assert.equal(nA.notes['r:interview-qa.core-java#q:12'].md, long, 'reminder kept by normalize');
assert.equal(nA.notes['e:dsa.arrays#b17'].md.includes('    // mine'), true, 'code indentation kept');
const AB = m(A, B);
assert.deepEqual(AB, m(B, A), 'commutative with reminder keys');
assert.deepEqual(m(AB, AB), AB, 'idempotent');
assert.equal(reminderOf(AB.notes, 'r:dsa.arrays#u:1-two-sum'), '', 'clear propagates (newer tombstone wins)');
assert.equal(reminderOf(AB.notes, 'r:interview-qa.core-java#q:12'), long, 'A-only reminder kept');
assert.equal(AB.notes['e:dsa.arrays#b17'].use, false, 'Original/My version toggle syncs');
console.log('test_reminders: all passed');
