const directory = require('./data/directory.json');

const categories = {
  medical: { label: 'Clinics', detail: 'Clinic or hospital', icon: 'medical', keywords: 'clínica hospital atención médica health care' },
  dental: { label: 'Dental', detail: 'Dental care', icon: 'medical', keywords: 'dentista odontología dentist' },
  diagnostics: { label: 'Diagnostics', detail: 'Diagnostics and labs', icon: 'medical', keywords: 'diagnóstico laboratorio lab imaging' },
  lodging: { label: 'Stays', detail: 'Accommodation', icon: 'hotel', keywords: 'hospedaje hotel lodging' },
  pharmacies: { label: 'Pharmacies', detail: 'Pharmacy', icon: 'medical', keywords: 'farmacia farmacias' },
  rehab: { label: 'Rehabilitation', detail: 'Rehabilitation', icon: 'medical', keywords: 'rehabilitación terapia therapy' },
};
const districts = { centro: ['Centro', 'Downtown'], 'zona-dorada': ['Zona Dorada', 'Golden Zone'], cerritos: ['Cerritos'], reforma: ['Reforma'] };
const checklist = {
  confirm: 'Confirm your appointment with the provider',
  stay: 'Check your accommodation dates',
  transport: 'Arrange your arrival transfer',
};

function normalize(value) {
  return value.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const places = directory.places.map(([id, name, area, category, address, longitude, latitude]) => {
  const areaNames = districts[area] || [area];
  const district = areaNames[0];
  const { label, detail, keywords } = categories[category];
  const search = normalize([name, ...areaNames, address, label, detail, keywords].join(' '));
  return { id, name, district, category, address, longitude, latitude, search };
});
const byId = new Map(places.map(place => [place.id, place]));
const careCategories = new Set(['medical', 'dental', 'diagnostics', 'rehab']);

function searchPlaces(query, category, district = '') {
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return places.filter(place => (!district || place.district === district) &&
    (category === 'all' || place.category === category ||
    (category === 'care' && careCategories.has(place.category))) &&
    terms.every(term => place.search.includes(term)));
}

const acronyms = new Set(['IMSS', 'ISSSTE', 'DIF', 'UMF', 'UNEME', 'INEGI', 'CV', 'SA', 'AC']);

function displayName(value) {
  if (value !== value.toLocaleUpperCase('es-MX')) return value;
  return value.replace(/[\p{L}]+/gu, (word, index) => {
    if (acronyms.has(word)) return word;
    const lower = word.toLocaleLowerCase('es-MX');
    return index > 0 && ['de', 'del', 'la', 'las', 'y'].includes(lower) ? lower :
      lower[0].toLocaleUpperCase('es-MX') + lower.slice(1);
  });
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

module.exports = { categories, checklist, directory, byId, searchPlaces, displayName, toggle, restoreTrip };
