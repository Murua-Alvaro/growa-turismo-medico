const directory = require('./data/directory.json');

const categories = {
  medical: { label: 'Clínicas', detail: 'Atención médica', symbol: '+', color: '#7d315d', tint: '#f4e7ef' },
  dental: { label: 'Dental', detail: 'Atención dental', symbol: '✧', color: '#395d6c', tint: '#e9f1f3' },
  diagnostics: { label: 'Laboratorios', detail: 'Laboratorio o diagnóstico', symbol: '◇', color: '#60548a', tint: '#efecf6' },
  lodging: { label: 'Hospedaje', detail: 'Hospedaje', symbol: '⌂', color: '#7b5734', tint: '#f6ede1' },
  pharmacies: { label: 'Farmacias', detail: 'Farmacia', symbol: '+', color: '#466756', tint: '#e8f1eb' },
  rehab: { label: 'Rehabilitación', detail: 'Rehabilitación', symbol: '○', color: '#724a69', tint: '#f3eaf2' },
};
const districts = { centro: 'Centro', 'zona-dorada': 'Zona Dorada', cerritos: 'Cerritos', reforma: 'Reforma' };
const checklist = {
  confirm: 'Confirmar la cita con el prestador',
  stay: 'Revisar fechas de hospedaje',
  transport: 'Organizar el traslado de llegada',
};

function normalize(value) {
  return value.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const places = directory.places.map(([id, name, area, category, address, longitude, latitude]) => {
  const district = districts[area] || area;
  const search = normalize([name, district, address, categories[category].label, categories[category].detail].join(' '));
  return { id, name, district, category, address, longitude, latitude, search };
});
const byId = new Map(places.map(place => [place.id, place]));

function searchPlaces(query, category) {
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return places.filter(place => (category === 'all' || place.category === category) &&
    terms.every(term => place.search.includes(term)));
}

function toggle(items, key) {
  return items.includes(key) ? items.filter(item => item !== key) : [...items, key];
}

function restoreTrip(raw) {
  try {
    const value = JSON.parse(raw);
    return {
      saved: Array.isArray(value?.saved) ? [...new Set(value.saved.filter(id => byId.has(id)))] : [],
      completed: Array.isArray(value?.completed) ? [...new Set(value.completed.filter(id => Object.hasOwn(checklist, id)))] : [],
    };
  } catch {
    return { saved: [], completed: [] };
  }
}

module.exports = { categories, checklist, directory, byId, searchPlaces, toggle, restoreTrip };
