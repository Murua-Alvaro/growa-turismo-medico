const GrowaLocalServices = (() => {
  const dataUrl = new URL('marketplace-services.json', document.currentScript.src);
  const sourceUrl = 'https://www.inegi.org.mx/app/mapa/denue/';
  const zones = {
    'zona-dorada': 'Zona Dorada',
    cerritos: 'Cerritos',
    centro: 'Centro',
    reforma: 'Reforma'
  };
  const categories = {
    diagnostics: ['Labs & diagnostics', '#386093'],
    medical: ['Clinics & hospitals', '#1e694f'],
    dental: ['Dental care', '#9a4f65'],
    pharmacies: ['Pharmacies', '#965a15'],
    rehab: ['Rehab & orthopedic supplies', '#6e5298'],
    lodging: ['Hotels', '#307980']
  };
  const pageSize = 24;
  let dispose = () => {};
  let directoryRequest;
  let mapLibraryRequest;

  function directory() {
    if (!directoryRequest) {
      directoryRequest = fetch(dataUrl).then(response => {
        if (!response.ok) throw new Error('Directory unavailable');
        return response.json();
      }).then(data => ({
        edition: data.edition,
        places: data.places.map(([id, name, zone, type, address, longitude, latitude]) => ({
          id, name, zone, type, address, coord: [longitude, latitude],
          search: fold([name, zones[zone], categories[type][0], address].join(' '))
        })).sort((a, b) => a.name.localeCompare(b.name, 'es-MX'))
      })).catch(error => { directoryRequest = null; throw error; });
    }
    return directoryRequest;
  }

  function fold(value) {
    return String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }

  function mapLibrary() {
    if (!mapLibraryRequest) {
      const base = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl';
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      const script = document.createElement('script');
      mapLibraryRequest = Promise.all([[style, 'href', '.css'], [script, 'src', '.js']].map(([item, attr, suffix]) =>
        new Promise((resolve, reject) => {
          item.onload = resolve;
          item.onerror = reject;
          item[attr] = base + suffix;
          document.head.append(item);
        }))).then(() => window.maplibregl).catch(error => {
          style.remove();
          script.remove();
          mapLibraryRequest = null;
          throw error;
        });
    }
    return mapLibraryRequest;
  }

  function features(places) {
    return { type: 'FeatureCollection', features: places.map(place => ({
      type: 'Feature',
      properties: { id: place.id, color: categories[place.type][1] },
      geometry: { type: 'Point', coordinates: place.coord }
    })) };
  }

  function mount(section, esc) {
    dispose();
    section.innerHTML = `
      <div class="local-heading">
        <div><h2 id="local-services-heading" tabindex="-1">Services near your stay</h2>
          <p>Find medical services, pharmacies and places to stay in four areas of Mazatlán.</p></div>
        <a class="local-source" href="${sourceUrl}" target="_blank" rel="noopener">INEGI · DENUE</a>
      </div>
      <div class="local-zones" role="group" aria-label="Filter by area">
        ${[['', 'All areas'], ...Object.entries(zones)].map(([key, label]) =>
          `<button type="button" class="secondary" data-local-zone="${key}" aria-pressed="${!key}">${label}</button>`).join('')}
      </div>
      <div class="local-filters">
        <label>Search local businesses <input type="search" maxlength="100" class="local-search" placeholder="Name, street or area" disabled></label>
        <label>Service type <select class="local-category" disabled>
          <option value="">All services</option>
          ${Object.entries(categories).map(([value, [label]]) => `<option value="${value}">${label}</option>`).join('')}
        </select></label>
      </div>
      <div class="local-grid">
        <div class="local-map" aria-label="Map of local services in Mazatlán">
          <div class="local-map-stage"></div><span class="local-map-label">Mazatlán, Sinaloa</span>
          <p class="local-map-state">Loading the map…</p>
        </div>
        <div class="local-places">
          <div class="local-results-title"><h3>Local directory</h3><output aria-live="polite">Loading services…</output></div>
          <div class="local-selection" hidden></div>
          <div class="local-place-list" tabindex="0" role="region" aria-label="Local business results"></div>
        </div>
      </div>
      <p class="local-note" hidden></p>`;

    const panel = section.querySelector('.local-place-list');
    const detail = section.querySelector('.local-selection');
    const status = section.querySelector('output');
    const search = section.querySelector('.local-search');
    const category = section.querySelector('.local-category');
    const mapStage = section.querySelector('.local-map-stage');
    const mapStatus = section.querySelector('.local-map-state');
    const note = section.querySelector('.local-note');
    const areaButtons = [...section.querySelectorAll('[data-local-zone]')];
    let zone = '';
    let places = [];
    let byId = new Map();
    let matched = [];
    let visibleCount = pageSize;
    let selected = null;
    let map;
    let popup;
    let ready = false;
    let active = true;
    const noMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    dispose = () => {
      active = false;
      observer.disconnect();
      map?.remove();
    };

    function updateMap() {
      if (!ready) return;
      map.getSource('services').setData(features(matched));
      if (!matched.length) return;
      if (matched.length === 1) {
        map.jumpTo({ center: matched[0].coord, zoom: 15 });
        return;
      }
      const bounds = new maplibregl.LngLatBounds();
      matched.forEach(place => bounds.extend(place.coord));
      map.fitBounds(bounds, { padding: 52, maxZoom: 15, duration: 0 });
    }

    function renderList() {
      const shown = matched.slice(0, visibleCount);
      panel.innerHTML = shown.length ? `<ul>${shown.map(place => {
        const [label, color] = categories[place.type];
        return `<li><button type="button" class="local-place-button" data-local-place="${place.id}" aria-pressed="${place.id === selected?.id}">
          <span class="local-dot" style="--local-color:${color}" aria-hidden="true"></span>
          <span><strong>${esc(place.name)}</strong><small>${label} · ${zones[place.zone]}</small></span>
        </button></li>`;
      }).join('')}</ul>` : '<p class="local-empty">No services match. Try another area, category or name.</p>';
      if (shown.length < matched.length) {
        panel.insertAdjacentHTML('beforeend',
          `<button type="button" class="secondary local-more">Show more · ${matched.length - shown.length} remaining</button>`);
      }
    }

    function applyFilters() {
      const terms = fold(search.value).split(/\s+/).filter(Boolean);
      matched = places.filter(place => (!zone || place.zone === zone) &&
        (!category.value || place.type === category.value) && terms.every(term => place.search.includes(term)));
      visibleCount = pageSize;
      selected = null;
      detail.hidden = true;
      detail.replaceChildren();
      popup?.remove();
      status.textContent = matched.length + (matched.length === 1 ? ' service' : ' services');
      panel.scrollTop = 0;
      renderList();
      updateMap();
    }

    function selectPlace(place, recenter) {
      selected = place;
      const [label] = categories[place.type];
      const [lng, lat] = place.coord;
      detail.innerHTML = `<small>${label} · ${zones[place.zone]}</small><h4>${esc(place.name)}</h4>
        <p>${esc(place.address || 'Address details in DENUE')}</p>
        <div class="local-selection-links">
          <a href="https://www.google.com/maps/dir/?api=1&amp;destination=${lat},${lng}" target="_blank" rel="noopener">Directions</a>
          <a href="https://www.inegi.org.mx/app/mapa/denue/default.aspx?id=${place.id}" target="_blank" rel="noopener">View DENUE record</a>
        </div>`;
      detail.hidden = false;
      panel.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      panel.querySelector(`[data-local-place="${place.id}"]`)?.setAttribute('aria-pressed', 'true');
      if (!ready) return;
      popup?.remove();
      const content = document.createElement('div');
      content.className = 'local-map-popup';
      const name = document.createElement('strong');
      name.textContent = place.name;
      content.append(name, document.createTextNode(label + ' · ' + zones[place.zone]));
      popup = new maplibregl.Popup({ offset: 15, closeOnMove: false, focusAfterOpen: false })
        .setLngLat(place.coord).setDOMContent(content).addTo(map);
      if (recenter) map.easeTo({ center: place.coord, zoom: Math.max(map.getZoom(), 15), duration: noMotion ? 0 : 350 });
    }

    async function initializeMap() {
      try {
        const [lib, style] = await Promise.all([
          mapLibrary(),
          fetch('https://tiles.openfreemap.org/styles/positron').then(response => {
            if (!response.ok) throw new Error('Basemap unavailable');
            return response.json();
          })
        ]);
        if (!active) return;
        style.layers = style.layers.filter(layer => layer['source-layer'] !== 'poi');
        const water = style.layers.find(layer => layer.id === 'water');
        if (water?.paint) water.paint['fill-color'] = '#cadfe1';
        map = new lib.Map({
          container: mapStage, center: [-106.445, 23.24], zoom: 11, maxZoom: 19,
          scrollZoom: false, dragRotate: false, touchPitch: false, style
        });
        map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        map.on('load', () => {
          map.addSource('services', { type: 'geojson', data: features([]), cluster: true,
            clusterMaxZoom: 15, clusterRadius: 41 });
          map.addLayer({ id: 'local-clusters', type: 'circle', source: 'services',
            filter: ['has', 'point_count'], paint: {
              'circle-color': '#244b42', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
              'circle-radius': ['step', ['get', 'point_count'], 11, 12, 14, 35, 17]
            } });
          map.addLayer({ id: 'local-points', type: 'circle', source: 'services',
            filter: ['!', ['has', 'point_count']], paint: {
              'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff',
              'circle-stroke-width': 1.7, 'circle-radius': 6
            } });
          map.addLayer({ id: 'local-cluster-labels', type: 'symbol', source: 'services',
            filter: ['has', 'point_count'], layout: {
              'text-field': '{point_count_abbreviated}', 'text-font': ['Noto Sans Regular'],
              'text-size': 11, 'text-allow-overlap': true
            }, paint: { 'text-color': '#fff' } });
          map.on('click', 'local-clusters', async event => {
            const id = event.features[0].properties.cluster_id;
            const zoom = await map.getSource('services').getClusterExpansionZoom(id).catch(() => null);
            if (zoom !== null && active) map.easeTo({ center: event.lngLat, zoom, duration: noMotion ? 0 : 320 });
          });
          map.on('click', 'local-points', event => {
            const place = byId.get(event.features[0].properties.id);
            if (place) selectPlace(place, false);
          });
          for (const layer of ['local-clusters', 'local-points']) {
            map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
          }
          ready = true;
          mapStatus.hidden = true;
          updateMap();
          if (selected) selectPlace(selected, true);
        });
      } catch {
        if (active) mapStatus.textContent = 'The map could not load. You can still browse services and open directions from the list.';
      }
    }

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      initializeMap();
    }, { rootMargin: '160px' });
    observer.observe(mapStage);

    areaButtons.forEach(button => {
      button.disabled = true;
      button.onclick = () => {
        zone = button.dataset.localZone;
        areaButtons.forEach(item => item.setAttribute('aria-pressed', item === button));
        applyFilters();
      };
    });
    search.oninput = category.onchange = applyFilters;
    panel.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.localPlace) selectPlace(byId.get(button.dataset.localPlace), true);
      if (button.classList.contains('local-more')) {
        const previousCount = visibleCount;
        visibleCount += pageSize;
        renderList();
        panel.querySelectorAll('.local-place-button')[previousCount]?.focus();
      }
    };

    directory().then(data => {
      if (!active) return;
      places = data.places;
      byId = new Map(places.map(place => [place.id, place]));
      const [year, month] = data.edition.split('-').map(Number);
      const edition = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(year, month - 1)));
      note.textContent = 'INEGI DENUE · ' + edition +
        '. Confirm opening hours and services directly with the business. Directory listings are separate from Growa offers.';
      note.hidden = false;
      search.disabled = category.disabled = false;
      areaButtons.forEach(button => { button.disabled = false; });
      applyFilters();
    }).catch(() => {
      if (!active) return;
      status.textContent = 'Directory unavailable';
      panel.innerHTML = `<p class="local-empty">Reload to try again or <a href="${sourceUrl}" target="_blank" rel="noopener">open the INEGI directory</a>.</p>`;
    });
  }

  function unmount() {
    dispose();
    dispose = () => {};
  }

  return { mount, unmount };
})();
