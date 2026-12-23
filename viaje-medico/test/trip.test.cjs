const test = require('node:test');
const assert = require('node:assert/strict');
const { searchPlaces, restoreTrip, toggle, byId } = require('../trip.cjs');

test('busca por palabras, categoría y zona, con y sin acentos', () => {
  assert.equal(byId.size, 338);
  const results = searchPlaces('zona dorada farmacia', 'pharmacies');
  assert.ok(results.length > 0);
  assert.ok(results.every(place => place.category === 'pharmacies' && place.district === 'Zona Dorada'));
  assert.deepEqual(searchPlaces('diagnóstico', 'all'), searchPlaces('diagnostico', 'all'));
  assert.deepEqual(searchPlaces('zzxyzzxy', 'all'), []);
});

test('restaura solo lugares y tareas válidos, y permite quitar elementos', () => {
  const [id] = byId.keys();
  assert.deepEqual(restoreTrip(JSON.stringify({ saved: [id, id, 'no-existe'], completed: ['stay', 'stay', 'fake'] })),
    { saved: [id], completed: ['stay'] });
  assert.deepEqual(restoreTrip('{malformado'), { saved: [], completed: [] });
  assert.deepEqual(toggle(toggle([], id), id), []);
});
