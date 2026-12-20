import assert from 'node:assert/strict';
import test from 'node:test';
import { cycles, advice } from './feeds.mjs';

const start = Date.parse('2030-01-03T15:00:00Z') / 1000;
const at = hours => start + hours * 3600;
const stamp = hours => new Date(at(hours) * 1000).toISOString();
const tide = {
  tidalEventList: [0, 6, 12].map((hour, i) => ({
    dateTime: stamp(hour).slice(0, -1), height: i === 1 ? 4 : 1, eventType: i === 1 ? 0 : 1,
  })),
  tidalHeightOccurrenceList: Array.from({length: 25}, (_, i) => ({
    dateTime: stamp(i/2), height: 2.5 - 1.5 * Math.cos(i * Math.PI / 12),
  })),
};
const rolled = {...tide, tidalHeightOccurrenceList: tide.tidalHeightOccurrenceList.slice(16)};

test('the current tide survives a midnight feed rollover on cold and warm starts', () => {
  const [last] = cycles(tide, at(7), at(13));
  const [warm] = cycles(rolled, at(9), at(13), last.tide);
  assert.deepEqual(warm, last);
  const [cold] = cycles(rolled, at(9), at(13));
  assert.equal(cold.firstSample, at(8));
  assert.deepEqual(cold.tide.slice(0, 2), [[at(0), 1], [at(6), 4]]);
  assert.deepEqual(cold.tide.slice(2), last.tide.slice(16));
});

test('an incomplete current forecast cannot be replaced with last night’s data', () => {
  const [last] = cycles(tide, at(7), at(13));
  const missing = {...rolled, tidalHeightOccurrenceList: rolled.tidalHeightOccurrenceList.slice(0, 2)};
  assert.throws(() => cycles(missing, at(9), at(13), last.tide));
  const gap = {...rolled, tidalHeightOccurrenceList: rolled.tidalHeightOccurrenceList.filter((_,i) => i < 3 || i > 6)};
  assert.throws(() => cycles(gap, at(9), at(13), last.tide));
});

test('advice must be readable and for Walpole Bay', () => {
  const feed = id => ({format:'linked-data-api',result:{items:[{bathingWater:{eubwidNotation:id},type:'PollutionIncident'}]}});
  assert.throws(() => advice({}, start));
  assert.throws(() => advice(feed('elsewhere'), start));
  assert.equal(advice(feed('ukj4210-12630'), start).active, true);
});
