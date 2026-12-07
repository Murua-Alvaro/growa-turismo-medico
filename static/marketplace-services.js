const GrowaLocalServices = (() => {
  const dataUrl = new URL('marketplace-services.json?v=food-1', document.currentScript.src);
  const sourceUrl = 'https://www.inegi.org.mx/app/mapa/denue/';
  const zones = {
    'zona-dorada': 'Zona Dorada',
    cerritos: 'Cerritos',
    centro: 'Centro',
    reforma: 'Reforma'
  };
  const zoneLabelPositions = {
    'zona-dorada': [-106.4473, 23.2467],
    cerritos: [-106.467, 23.2984],
    centro: [-106.415, 23.2014],
    reforma: [-106.4141, 23.2168]
  };
  const categories = {
    diagnostics: ['Labs & diagnostics', '#386093'],
    medical: ['Clinics & hospitals', '#1e694f'],
    dental: ['Dental care', '#9a4f65'],
    pharmacies: ['Pharmacies', '#965a15'],
    rehab: ['Rehab & orthopedic supplies', '#6e5298'],
    lodging: ['Hotels', '#307980'],
    restaurants: ['Restaurants', '#953c2c'],
    cafes: ['Cafés & dessert', '#6d5835'],
    bars: ['Bars & nightlife', '#534c83']
  };
  const pageSize = 24;
  let dispose = () => {};
  let areaAction;
  let typeAction;
  let resizeAction;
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

  function configureBasemap(style) {
    const palette = {
      background: { 'background-color': '#eeede8' },
      park: { 'fill-color': '#e0e5d8' },
      water: { 'fill-color': '#d2dde4' },
      waterway: { 'line-color': '#b4c5d2' },
      building: { 'fill-color': '#dddcd5' },
      highway_path: { 'line-color': '#c8c9c1' },
      highway_minor: { 'line-color': '#bfc2bc' },
      highway_major_casing: { 'line-color': '#b6b2a9' },
      highway_major_inner: { 'line-color': '#fffcf6' },
      'highway-name-minor': { 'text-color': '#4a4d4b', 'text-halo-color': '#fffcf6' },
      'highway-name-major': { 'text-color': '#383f45', 'text-halo-color': '#fffcf6' }
    };
    style.layers = style.layers.filter(layer => layer['source-layer'] !== 'poi');
    for (const layer of style.layers) {
      if (palette[layer.id]) layer.paint = { ...layer.paint, ...palette[layer.id] };
      if (layer.id === 'highway-name-minor') layer.minzoom = 14.4;
      if (layer.id === 'label_village' || layer.id === 'label_other') layer.minzoom = 11.8;
    }
    return style;
  }

  function mount(section, esc) {
    unmount();
    const areaEntries = [['', 'All areas'], ...Object.entries(zones)];
    const typeEntries = [['', ['All services', '']],
      ...Object.entries(categories).map(([key, [label, color]]) => [
        key, [key === 'rehab' ? 'Rehab & supplies' : label, color]
      ])];
    section.innerHTML = `
      <div class="local-atlas">
        <div class="local-heading">
          <h2 id="local-services-heading" tabindex="-1">Find services in Mazatlán</h2>
          <div class="local-mode" role="group" aria-label="Directory view">
            <button type="button" data-local-mode="map" aria-pressed="true">Map</button>
            <button type="button" data-local-mode="list" aria-pressed="false">List</button>
          </div>
        </div>
        <div class="local-tools">
          <div class="local-search-row">
            <label>Search businesses <input type="search" maxlength="100" class="local-search" placeholder="Name, street or neighborhood" disabled></label>
            <output aria-live="polite">Loading services…</output>
            <button type="button" class="local-reset" hidden>Clear filters</button>
          </div>
          <div class="local-zones" role="group" aria-label="Filter by area">
            ${areaEntries.map(([key, label]) => `
              <button type="button" data-local-zone="${key}" aria-pressed="${!key}" disabled>
                <span>${label}</span><small aria-hidden="true"></small>
              </button>`).join('')}
          </div>
          <div class="local-types" role="group" aria-label="Filter by service">
            ${typeEntries.map(([key, [label, color]]) => `
              <button type="button" data-local-type="${key}" aria-pressed="${!key}" disabled>
                ${color ? dot(color) : ''}<span>${label}</span>
              </button>`).join('')}
          </div>
          <label class="local-mobile-types">Service type <select class="local-type-select" disabled>
            ${typeEntries.map(([key, [label]]) => `<option value="${key}">${label}</option>`).join('')}
          </select></label>
        </div>
        <div class="local-layout" data-view="map">
        <div class="local-map-frame" role="region" aria-label="Map of local services in Mazatlán">
          <div class="local-map-tools">
            <span class="local-map-area">Mazatlán, Sinaloa</span>
            <button type="button" class="local-map-reset" disabled>Recenter map</button>
          </div>
          <div class="local-map-surface">
            <div class="local-map-stage"></div>
            <p class="local-map-state">Loading the map…</p>
          </div>
          <div class="local-map-card" hidden></div>
        </div>
        <div class="local-results">
          <div class="local-results-header"><h3 tabindex="-1">Local businesses</h3><span></span></div>
          <ul class="local-place-list" aria-label="Local business results"></ul>
          <button type="button" class="secondary local-show-more" hidden></button>
        </div>
        </div>
      </div>
      <p class="local-note" hidden></p>`;

    const layout = section.querySelector('.local-layout');
    const mapFrame = section.querySelector('.local-map-frame');
    const mapStage = section.querySelector('.local-map-stage');
    const mapCard = section.querySelector('.local-map-card');
    const mapStatus = section.querySelector('.local-map-state');
    const mapArea = section.querySelector('.local-map-area');
    const fitButton = section.querySelector('.local-map-reset');
    const list = section.querySelector('.local-place-list');
    const results = section.querySelector('.local-results-header');
    const reset = section.querySelector('.local-reset');
    const showMore = section.querySelector('.local-show-more');
    const status = section.querySelector('output');
    const search = section.querySelector('.local-search');
    const typeSelect = section.querySelector('.local-type-select');
    const note = section.querySelector('.local-note');
    const areaButtons = [...section.querySelectorAll('[data-local-zone]')];
    const typeButtons = [...section.querySelectorAll('[data-local-type]')];
    const modeButtons = [...section.querySelectorAll('[data-local-mode]')];
    const noMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let zone = '';
    let type = '';
    let mode = 'map';
    let directoryState = 'loading';
    let places = [];
    let byId = new Map();
    let matched = [];
    let visibleCount = pageSize;
    let selected = null;
    let map;
    let ready = false;
    let active = true;
    let searchTimer;
    const ratings = new Map();
    const pendingRatings = new Set();

    function dot(color) {
      return `<span class="local-dot" style="--local-color:${color}" aria-hidden="true"></span>`;
    }

    function kind(place) {
      const [label, color] = categories[place.type];
      return `<small class="local-place-kind">${dot(color)}${label} · ${zones[place.zone]}</small>`;
    }

    function links(place) {
      const [lng, lat] = place.coord;
      return `<a class="local-reviews" href="/marketplace/local?business=${place.id}" aria-label="Reviews and offers for ${esc(place.name)}">Reviews &amp; offers</a>
        <a class="local-directions" href="https://www.google.com/maps/dir/?api=1&amp;destination=${lat},${lng}" target="_blank" rel="noopener" aria-label="Directions to ${esc(place.name)}">Directions</a>
        <a href="https://www.inegi.org.mx/app/mapa/denue/default.aspx?id=${place.id}" target="_blank" rel="noopener" aria-label="View DENUE record for ${esc(place.name)}">DENUE record</a>`;
    }

    function ratingMarkup(place) {
      return `<p class="local-rating" data-local-rating="${place.id}" hidden></p>`;
    }

    function showRatings() {
      const nodes = [...section.querySelectorAll('[data-local-rating]')];
      for (const node of nodes) {
        const rating = ratings.get(node.dataset.localRating);
        if (!rating?.count) continue;
        node.textContent = '★ ' + rating.score.toFixed(1) + ' / 5 (' + rating.count +
          (rating.count === 1 ? ' review)' : ' reviews)');
        node.hidden = false;
      }
      const keys = [...new Set(nodes.map(node => node.dataset.localRating))]
        .filter(key => !ratings.has(key) && !pendingRatings.has(key));
      for (let index = 0; index < keys.length; index += 40) {
        const batch = keys.slice(index, index + 40);
        batch.forEach(key => pendingRatings.add(key));
        fetch('/api/marketplace/ratings?ids=' + batch.join(',')).then(result => {
          if (!result.ok) throw new Error('Ratings unavailable');
          return result.json();
        }).then(data => {
          batch.forEach(key => ratings.set(key, data[key] ?? null));
          batch.forEach(key => pendingRatings.delete(key));
          if (active) showRatings();
        }).catch(() => batch.forEach(key => pendingRatings.delete(key)));
      }
    }

    function zoomToResults() {
      if (!ready || !matched.length) return;
      if (matched.length === 1) {
        map.jumpTo({ center: matched[0].coord, zoom: 15 });
        return;
      }
      const bounds = new maplibregl.LngLatBounds();
      matched.forEach(place => bounds.extend(place.coord));
      map.fitBounds(bounds, { padding: 47, maxZoom: 15, duration: 0 });
    }

    function setMapData() {
      fitButton.disabled = !ready || !matched.length;
      if (!ready || mode !== 'map') return;
      map.getSource('services').setData(features(matched));
      map.getSource('chosen-service').setData(features(selected ? [selected] : []));
      map.setFilter('local-area-names', zone ? ['==', ['get', 'zone'], zone] : null);
    }

    function renderList() {
      if (directoryState !== 'ready') return;
      const included = matched.slice(0, mode === 'map' ? 3 : visibleCount);
      results.querySelector('span').textContent = included.length < matched.length ?
        'Showing ' + included.length + ' of ' + matched.length : '';
      list.innerHTML = included.length ? included.map(place => `
        <li class="local-place" data-local-result="${place.id}" data-active="${place.id === selected?.id}">
          ${kind(place)}<h4>${esc(place.name)}</h4>
          <p class="local-address">${esc(place.address || 'Address details in DENUE')}</p>
          ${ratingMarkup(place)}
          <div class="local-card-links">
            <button type="button" class="secondary local-show-on-map" data-local-place="${place.id}" aria-label="Show ${esc(place.name)} on the map">Show on map</button>
            ${links(place)}
          </div>
        </li>`).join('') : '<li class="local-empty">No services match these filters.</li>';
      showMore.hidden = included.length >= matched.length;
      showMore.textContent = mode === 'map' ? 'See all ' + matched.length + ' in the list' : 'Show more businesses';
      showRatings();
    }

    function setPressed(items, field, value) {
      items.forEach(button => button.setAttribute('aria-pressed', button.dataset[field] === value));
    }

    function clearSelection() {
      selected = null;
      mapCard.hidden = true;
      mapCard.replaceChildren();
      list.querySelector('[data-active="true"]')?.setAttribute('data-active', 'false');
      setMapData();
    }

    function setMode(next) {
      if (mode === next) return;
      mode = next;
      layout.dataset.view = mode;
      setPressed(modeButtons, 'localMode', mode);
      mapFrame.hidden = mode !== 'map';
      visibleCount = pageSize;
      renderList();
      if (mode === 'map') requestAnimationFrame(() => {
        if (!active || mode !== 'map' || !ready) return;
        map.resize();
        setMapData();
        if (selected) map.jumpTo({ center: selected.coord, zoom: 16 });
        else zoomToResults();
      });
    }

    function applyFilters() {
      clearTimeout(searchTimer);
      const terms = fold(search.value).split(/\s+/).filter(Boolean);
      const matchingType = places.filter(place => (!type || place.type === type) &&
        terms.every(term => place.search.includes(term)));
      const counts = {};
      for (const place of matchingType) counts[place.zone] = (counts[place.zone] || 0) + 1;
      areaButtons.forEach(button => {
        const area = button.dataset.localZone;
        button.querySelector('small').textContent = area ? (counts[area] || 0) : matchingType.length;
      });
      matched = zone ? matchingType.filter(place => place.zone === zone) : matchingType;
      visibleCount = pageSize;
      mapArea.textContent = zones[zone] || 'Mazatlán, Sinaloa';
      reset.hidden = !zone && !type && !search.value;
      status.textContent = matched.length + (matched.length === 1 ? ' service' : ' services');
      clearSelection();
      renderList();
      if (mode === 'map') zoomToResults();
    }

    function changeType(next) {
      type = next;
      typeSelect.value = type;
      setPressed(typeButtons, 'localType', type);
      if(directoryState==='ready')applyFilters();
    }
    typeAction=changeType;

    function changeZone(next) {
      zone = next;
      setPressed(areaButtons, 'localZone', zone);
      if (directoryState === 'ready') applyFilters();
    }
    areaAction = changeZone;
    resizeAction=()=>{if(active&&ready&&mode==='map')map.resize();};

    function selectPlace(place, recenter) {
      selected = place;
      if (mode !== 'map') setMode('map');
      const oldResult = list.querySelector('[data-active="true"]');
      if (oldResult) oldResult.dataset.active = 'false';
      const result = list.querySelector(`[data-local-result="${place.id}"]`);
      if (result) result.dataset.active = 'true';
      mapCard.innerHTML = `
        <div>
          ${kind(place)}
          <h3 tabindex="-1">${esc(place.name)}</h3>
          <p>${esc(place.address || 'Address details in DENUE')}</p>
          ${ratingMarkup(place)}
        </div>
        <div class="local-card-links">
          ${links(place)}
          <button type="button" class="local-map-close" aria-label="Close business details">Close</button>
        </div>`;
      mapCard.hidden = false;
      showRatings();
      if (recenter) {
        mapFrame.scrollIntoView({ block: 'start', behavior: noMotion ? 'instant' : 'smooth' });
        mapCard.querySelector('h3').focus({ preventScroll: true });
      }
      if (!ready) return;
      map.resize();
      map.getSource('chosen-service').setData(features([place]));
      if (recenter) map.easeTo({ center: place.coord, zoom: Math.max(map.getZoom(), 16), duration: noMotion ? 0 : 320 });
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
        map = new lib.Map({
          container: mapStage, center: [-106.445, 23.24], zoom: 11, maxZoom: 19,
          scrollZoom: false, dragRotate: false, touchPitch: false, style: configureBasemap(style)
        });
        map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new lib.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
        map.on('load', () => {
          map.addSource('services', { type: 'geojson', data: features([]), cluster: true,
            clusterMaxZoom: 15, clusterRadius: 28 });
          map.addSource('chosen-service', { type: 'geojson', data: features([]) });
          map.addSource('local-area-labels', { type: 'geojson', data: {
            type: 'FeatureCollection',
            features: Object.entries(zoneLabelPositions).map(([area, coordinates]) => ({
              type: 'Feature', properties: { zone: area, name: zones[area] },
              geometry: { type: 'Point', coordinates }
            }))
          } });
          map.addLayer({ id: 'local-clusters', type: 'circle', source: 'services',
            filter: ['has', 'point_count'], paint: {
              'circle-color': '#354653', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.9,
              'circle-radius': ['step', ['get', 'point_count'], 11, 12, 14, 50, 17]
            } });
          map.addLayer({ id: 'local-points', type: 'circle', source: 'services',
            filter: ['!', ['has', 'point_count']], paint: {
              'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff',
              'circle-stroke-width': 1.8, 'circle-radius': 6.1
            } });
          map.addLayer({ id: 'local-cluster-labels', type: 'symbol', source: 'services',
            filter: ['has', 'point_count'], layout: {
              'text-field': '{point_count_abbreviated}', 'text-font': ['Noto Sans Regular'],
              'text-size': 11, 'text-allow-overlap': true
            }, paint: { 'text-color': '#fff' } });
          map.addLayer({ id: 'local-picked', type: 'circle', source: 'chosen-service', paint: {
            'circle-color': '#a52e5a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.6, 'circle-radius': 10
          } });
          map.addLayer({ id: 'local-area-names', type: 'symbol', source: 'local-area-labels',
            layout: {
              'text-field': '{name}', 'text-font': ['Noto Sans Bold'],
              'text-anchor': 'left', 'text-offset': [1.23, -1.07],
              'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12, 14, 15, 17, 17],
              'text-allow-overlap': true
            },
            paint: { 'text-color': '#222f39', 'text-halo-color': '#fdfcf8', 'text-halo-width': 2.2 }
          });
          map.on('click', 'local-clusters', async event => {
            const id = event.features[0].properties.cluster_id;
            const zoom = await map.getSource('services').getClusterExpansionZoom(id).catch(() => null);
            if (zoom !== null && active) map.easeTo({ center: event.lngLat, zoom, duration: noMotion ? 0 : 320 });
          });
          map.on('click', 'local-points', event => {
            const place = byId.get(event.features[0].properties.id);
            if (place) selectPlace(place, false);
          });
          map.on('click', 'local-area-names', event => {
            const area = event.features[0].properties.zone;
            if (places.length && area !== zone) changeZone(area);
          });
          for (const layer of ['local-clusters', 'local-points', 'local-area-names']) {
            map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
          }
          ready = true;
          mapStatus.hidden = true;
          setMapData();
          if (selected) map.jumpTo({ center: selected.coord, zoom: 16 });
          else if (mode === 'map') zoomToResults();
        });
      } catch {
        if (active) mapStatus.textContent = 'The street map could not load. You can still use the list and open directions.';
      }
    }

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      initializeMap();
    }, { rootMargin: '160px' });
    observer.observe(mapStage);
    dispose = () => {
      active = false;
      clearTimeout(searchTimer);
      observer.disconnect();
      map?.remove();
    };

    areaButtons.forEach(button => { button.onclick = () => changeZone(button.dataset.localZone); });
    typeButtons.forEach(button => {
      button.onclick = () => changeType(button.dataset.localType);
    });
    typeSelect.onchange = () => changeType(typeSelect.value);
    modeButtons.forEach(button => {
      button.onclick = () => setMode(button.dataset.localMode);
    });
    search.oninput = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(applyFilters, 120);
    };
    reset.onclick = () => {
      zone = type = search.value = '';
      typeSelect.value = '';
      setPressed(areaButtons, 'localZone', zone);
      setPressed(typeButtons, 'localType', type);
      applyFilters();
      search.focus();
    };
    fitButton.onclick = () => {
      clearSelection();
      zoomToResults();
    };
    mapCard.onclick = event => {
      if (!event.target.closest('.local-map-close')) return;
      clearSelection();
      (fitButton.disabled ? modeButtons[0] : fitButton).focus();
    };
    list.onclick = event => {
      const id = event.target.closest('[data-local-place]')?.dataset.localPlace;
      if (id) selectPlace(byId.get(id), true);
    };
    showMore.onclick = () => {
      if (mode === 'map') {
        setMode('list');
        results.querySelector('h3').focus();
        return;
      }
      const previous = visibleCount;
      visibleCount += pageSize;
      renderList();
      list.querySelectorAll('.local-show-on-map')[previous]?.focus();
    };

    directory().then(data => {
      if (!active) return;
      directoryState = 'ready';
      places = data.places;
      byId = new Map(places.map(place => [place.id, place]));
      const [year, month] = data.edition.split('-').map(Number);
      const edition = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(year, month - 1)));
      note.innerHTML = `<a href="${sourceUrl}" target="_blank" rel="noopener">INEGI DENUE</a> · ${esc(edition)}.
        Confirm opening hours and services with each business.`;
      note.hidden = false;
      search.disabled = typeSelect.disabled = false;
      [...areaButtons, ...typeButtons].forEach(button => { button.disabled = false; });
      applyFilters();
    }).catch(() => {
      if (!active) return;
      directoryState = 'unavailable';
      status.textContent = 'Directory unavailable';
      list.innerHTML = `<li class="local-empty">Reload to try again or <a href="${sourceUrl}" target="_blank" rel="noopener">open the INEGI directory</a>.</li>`;
    });
  }

  function unmount() {
    dispose();
    dispose = () => {};
    areaAction = null;
    typeAction = null;
    resizeAction = null;
  }

  function zoneTotals() {
    return directory().then(data => {
      const totals = {};
      for (const place of data.places) totals[place.zone] = (totals[place.zone] || 0) + 1;
      return totals;
    });
  }

  function summary(){
    return directory().then(data=>{
      const types={};
      for(const place of data.places)types[place.type]=(types[place.type]||0)+1;
      return {total:data.places.length,edition:data.edition,types};
    });
  }
  function medicalDirectory(){
    const medicalTypes=new Set(['medical','dental','diagnostics','pharmacies','rehab']);
    return directory().then(data=>({edition:data.edition,places:data.places.filter(place=>medicalTypes.has(place.type))}));
  }
  return {
    mount, unmount, zoneTotals, summary, medicalDirectory, mapLibrary, areas: Object.freeze(zones),
    selectArea: area => { if (Object.hasOwn(zones, area)) areaAction?.(area); },
    selectType: type => { if(Object.hasOwn(categories,type))typeAction?.(type); },
    refreshMap:()=>resizeAction?.()
  };
})();
