const test = require('node:test');
const assert = require('node:assert/strict');
const { searchPlaces, displayName, restoreTrip, toggle, byId } = require('../trip.cjs');

test('filters the complete directory by English and Spanish search terms', () => {
  assert.equal(byId.size, 338);
  const results = searchPlaces('zona dorada farmacia', 'pharmacies');
  assert.ok(results.length > 0);
  assert.ok(results.every(place => place.category === 'pharmacies' && place.district === 'Zona Dorada'));
  assert.deepEqual(searchPlaces('diagnóstico', 'all'), searchPlaces('diagnostico', 'all'));
  assert.deepEqual(searchPlaces('golden zone pharmacy', 'pharmacies'), results);
  assert.ok(searchPlaces('', 'care').some(place => place.category === 'dental'));
  assert.ok(searchPlaces('', 'care').every(place => place.category !== 'lodging' && place.category !== 'pharmacies'));
  assert.deepEqual(searchPlaces('pharmacy', 'pharmacies', 'Zona Dorada'), results);
  assert.deepEqual(searchPlaces('golden zone pharmacy', 'pharmacies', 'Cerritos'), []);
  assert.deepEqual(searchPlaces('zzxyzzxy', 'all'), []);
});

test('restores valid saved places and tasks and supports removing them', () => {
  const [id] = byId.keys();
  assert.deepEqual(restoreTrip(JSON.stringify({ saved: [id, id, 'no-existe'], completed: ['stay', 'stay', 'fake'] })),
    { saved: [id], completed: ['stay'] });
  assert.deepEqual(restoreTrip('{malformado'), { saved: [], completed: [] });
  assert.deepEqual(toggle(toggle([], id), id), []);
});

test('formats display names without translating or altering source records', () => {
  assert.equal(displayName('HOSPITAL DEL IMSS'), 'Hospital del IMSS');
  assert.equal(displayName('Clínica Santa Rosa'), 'Clínica Santa Rosa');
});
