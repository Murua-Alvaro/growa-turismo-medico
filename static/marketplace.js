const GrowaMarketplace = (() => {
  const assets = new URL('.', document.currentScript.src);
  const groups = ['All offers', 'Medical services', 'Care packages', 'Clinic visits', 'Travel services'];
  const selected = new Set();
  const filters = { group: groups[0], specialty: '', query: '', sort: 'featured' };
  let dispose = () => {};
  let navigate = () => {};
  let openMedicalNetwork=()=>{};
  let lastService;
  const serviceRoutes = {
    medical: ['Medical services', ''],
    transportation: ['Travel services', 'Ground transport'],
    tourism: ['Travel services', 'Local experiences'],
    accommodation: ['Travel services', 'Accommodation']
  };

  function unmount() {
    dispose();
    dispose = () => {};
    navigate = () => {};
    openMedicalNetwork=()=>{};
    GrowaMedicalNetwork.close();
    GrowaServiceDetails.close(true);
  }

  function mountCover(cover, fallback) {
    const images = [...cover.querySelectorAll('.marketplace-slide img')];
    const buttons = [...cover.querySelectorAll('[data-cover-slide]')];
    const pause = cover.querySelector('[data-cover-pause]');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0;
    let visible = false;
    let paused = motion.matches;
    let timer;

    function schedule() {
      clearTimeout(timer);
      cover.dataset.motion = visible && !paused && !document.hidden ? 'playing' : 'paused';
      pause.textContent = paused ? 'Play' : 'Pause';
      pause.setAttribute('aria-label', paused ? 'Play destination slideshow' : 'Pause destination slideshow');
      if (cover.dataset.motion === 'playing') {
        timer = setTimeout(() => select((current + 1) % images.length), 7000);
      }
    }

    function select(index) {
      current = index;
      images.forEach((image, i) => image.parentElement.classList.toggle('is-current', i === index));
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
      schedule();
    }

    images.forEach((image, i) => {
      image.onerror = () => {
        image.onerror = null;
        image.src = fallback;
        buttons[i].textContent = 'Mazatlán coast';
      };
    });
    buttons.forEach((button, i) => { button.onclick = () => select(i); });
    pause.onclick = () => { paused = !paused; schedule(); };
    function preferenceChanged() { paused = motion.matches; schedule(); }
    motion.addEventListener('change', preferenceChanged);
    document.addEventListener('visibilitychange', schedule);
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].intersectionRatio >= .25;
      schedule();
    }, { threshold: .25 });
    observer.observe(cover);
    select(0);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener('change', preferenceChanged);
      document.removeEventListener('visibilitychange', schedule);
    };
  }

  function getOffers({ packages, catalog, hotels, destinations, packagePrice, transferPrice, money }) {
    return [
      ...packages.map((trip, index) => {
        const nightlyRate = hotels.find(hotel => hotel[0] === trip.stay)[1];
        return {
          id: 'package-' + index,
          group: 'Care packages',
          specialty: trip.specialty === 'Dental' ? 'Dental care' : trip.specialty,
          location: index === 0 ? 'Golden Zone' : 'Centro',
          name: trip.title,
          copy: trip.copy,
          image: destinations[trip.photo],
          promo: trip.specialty === 'Radiology' ? {
            src:'https://images.pexels.com/photos/5214994/pexels-photo-5214994.jpeg?auto=compress&cs=tinysrgb&w=1400',
            alt:'Healthcare professionals reviewing an X-ray image during a radiology consultation',
            credit:'Pexels',source:'https://www.pexels.com/photo/doctors-examining-an-x-ray-image-on-a-laptop-5214994/'
          } : trip.specialty === 'Dental' ? {
            src:'https://images.pexels.com/photos/5622234/pexels-photo-5622234.jpeg?auto=compress&cs=tinysrgb&w=1400',
            alt:'Dentist examining a patient in a dental clinic',
            credit:'Gustavo Fring / Pexels',source:'https://www.pexels.com/photo/dentist-and-patient-5622234/'
          } : null,
          tags: [trip.nights + ' nights', trip.visit, 'Airport pickup'],
          price: packagePrice(trip, false),
          quote:{nights:trip.nights,nightly:nightlyRate,consultation:trip.cost,transfer:transferPrice,tour:trip.tourCost,tourName:trip.tour},
          unit: 'USD per traveler',
          includes: trip.stay + ' · ' + trip.nights + ' nights × ' + money(nightlyRate) +
            '. ' + trip.visit + ' · ' + money(trip.cost) + '. Airport pickup · ' + money(transferPrice) + '.',
          extra: trip.limit + ' Optional: ' + trip.tour + ' · ' + money(trip.tourCost) + '.',
          action: 'Configure package',
          type: 'package',
          key: index
        };
      }),
      ...catalog.map(([name, specialty, location], index) => ({
        id: 'clinic-' + index,
        group: 'Clinic visits',
        specialty,
        location,
        name,
        copy: 'Plan an initial ' + specialty.toLowerCase() + ' visit in the ' + location + ' district.',
        tags: ['Initial consultation'],
        price: null,
        includes: 'A consultation to discuss your goals, available services and next steps.',
        extra: 'Ask the provider for a written quote covering the consultation, any tests, treatment and follow-up.',
        action: 'Plan a sample visit',
        type: 'clinic',
        key: name
      })),
      ...hotels.map(([name, price, location, amenities], index) => ({
        id: 'stay-' + index,
        group: 'Travel services',
        specialty: 'Accommodation',
        location,
        name,
        copy: 'Lodging in the ' + location + ' district.',
        tags: amenities.split(' · '),
        price,
        unit: 'USD per night',
        includes: amenities + '. The trip planner estimates lodging using the number of nights in your itinerary.',
        extra: 'Confirm room accessibility, taxes, the cancellation policy and the final rate before booking.',
        action: 'Use this stay in my trip',
        type: 'hotel',
        key: name
      })),
      ...packages.map((trip,index) => ({
        id: 'tour-' + index,
        group: 'Travel services',
        specialty: 'Local experiences',
        location: index === 0 ? 'Olas Altas' : 'Historic Center',
        name: trip.tour,
        copy: 'Explore Mazatlán on an optional guided walk included in the sample trip planner.',
        image: destinations[trip.photo],
        tags: ['Guided walk', 'Optional package activity'],
        price: trip.tourCost,
        unit: 'USD per traveler · estimate',
        includes: 'Optional guided walk offered with ' + trip.title + '.',
        extra: 'This is a sample experience, not a confirmed booking. Open the package to include or skip the walk.',
        action: 'View package with this experience',
        type: 'tour',
        key: index
      })),
      {
        id: 'airport-pickup',
        group: 'Travel services',
        specialty: 'Ground transport',
        location: 'Mazatlán airport',
        name: 'Private airport pickup',
        copy: 'Plan a one-way transfer from the airport to your accommodation.',
        tags: ['Arrival transfer'],
        price: transferPrice,
        unit: 'USD per ride',
        includes: 'One pickup at Mazatlán airport and one drop-off at your lodging.',
        extra: 'Confirm the pickup point, luggage allowance and any mobility requirements with your provider.',
        action: 'Plan this transfer',
        type: 'transfer'
      }
    ];
  }

  function searchText(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }

  function saveBrief(offers, priceText) {
    const lines = ['GROWA | Quote checklist', 'Mazatlán, Mexico',
      'Use this checklist to request a written quote from a provider you choose.',
      'Growa listings and amounts in this preview are examples.', ''];
    for (const offer of offers) {
      lines.push(offer.name, offer.group + ' · ' + offer.specialty + ' · ' + offer.location,
        'Listed amount: ' + priceText(offer), 'Scope: ' + offer.includes, 'To confirm: ' + offer.extra, '');
    }
    lines.push('Ask the provider for:', '• The total price, currency, taxes and itemized charges.',
      '• Available dates and the cancellation and refund terms.',
      '• For care: the provider’s credentials, what follow-up includes and who to contact after the visit.');
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = 'growa-quote-checklist.txt';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const renderHomePackages = function(offers,esc,money,categoryPhotos){
  const packages=offers.filter(offer=>offer.type==='package');
  if(!packages.length)return '';
  return `<section class="home-editorial home-packages" id="home-packages" aria-labelledby="home-packages-title">
    <div class="home-section-heading"><div><span class="home-kicker">CARE PACKAGES</span><h2 id="home-packages-title">Care and travel, together.</h2></div><p>Explore a coordinated stay with an initial medical visit, accommodation and airport pickup. Choose your package and tailor the itinerary to your needs.</p></div>
    <div class="home-package-grid">${packages.map(offer=>`<article class="home-package-card"><figure><img src="${esc(offer.promo?.src||offer.image?.image||categoryPhotos[offer.group])}" alt="${esc(offer.promo?.alt||offer.image?.name||'Mazatlán')}" loading="lazy" onerror="this.onerror=null;this.src='/static/marketplace-clinic.webp';this.alt='Illustrative medical clinic photograph'"><span>${esc(offer.specialty)}</span>${offer.promo?'<figcaption class="home-package-photo-credit">Illustrative image · <a href="'+esc(offer.promo.source)+'" target="_blank" rel="noopener noreferrer">'+esc(offer.promo.credit)+'</a></figcaption>':''}</figure><div class="home-package-copy"><span class="home-kicker">${esc(offer.location)} · Mazatlán</span><h3>${esc(offer.name)}</h3><p>${esc(offer.copy)}</p><ul class="home-package-inclusions">${offer.tags.map(tag=>`<li>${esc(tag)}</li>`).join('')}</ul><div class="home-package-bottom"><div><small>Estimated package total</small><strong>${money(offer.price)}</strong><span>${esc(offer.unit)}</span></div><div class="home-package-actions"><button type="button" class="secondary" data-market-detail="${esc(offer.id)}">View details</button><button type="button" class="action" data-do="package" data-id="${offer.key}">Configure package →</button></div></div></div></article>`).join('')}</div>
    <div class="home-package-note"><p>Sample packages · Estimates in USD. Treatment, final pricing and dates require provider confirmation. Optional activities may cost extra.</p><a class="home-text-link" href="#services-medical" data-public-route="medical">Explore all medical services →</a></div>
  </section>`;
};

  function mount(view, options) {
    unmount();
    const { escape: esc, money, openOffer, destinations, photoFallback, photoCredits } = options;
    const offers = getOffers(options);
    const requested = options.service || '';
    const newRoute = requested !== lastService;
    const preset = Object.hasOwn(serviceRoutes, requested) ? serviceRoutes[requested] : null;
    if (newRoute) {
      lastService = requested;
      filters.group = preset?.[0] || groups[0];
      filters.specialty = preset?.[1] || '';
      filters.query = '';
    }
    const entryCards = [
      ['Care packages', 'Care, lodging and an itinerary', destinations[0].image],
      ['Clinic visits', 'Consultations by specialty', new URL('marketplace-clinic.webp', assets).href],
      ['Travel services', 'Hotels, airport pickup and local experiences', new URL('marketplace-stay.webp', assets).href]
    ];
    const categoryPhotos = Object.fromEntries(entryCards.map(([group, , photo]) => [group, photo]));
    const byId = new Map(offers.map(offer => [offer.id, offer]));
    const dialog = document.getElementById('market-detail');
    let detailTrigger;
    const priceText = offer => offer.price === null ? 'Quote needed' : money(offer.price) + ' ' + offer.unit;

    view.innerHTML = `
      <div class="marketplace">
        <div class="public-view" id="growa-home-view" ${["home","process","discover"].includes(options.initialRoute)?"":"hidden"}>
        <section class="marketplace-cover" aria-labelledby="marketplace-title">
          <div class="marketplace-scenes" aria-hidden="true">
            ${destinations.map((place, i) => `<div class="marketplace-slide${i === 0 ? ' is-current' : ''}">
              <img src="${esc(place.image)}" alt="" ${i === 0 ? 'fetchpriority="high"' : ''}>
            </div>`).join('')}
          </div>
          <div class="marketplace-intro">
            <div class="marketplace-copy">
              <small>Mazatlán, Mexico</small>
              <h1 id="marketplace-title">Find care.<br><em>Plan your stay.</em></h1>
              <p>Compare care packages, clinic visits, hotels and airport transfers for your Mazatlán trip.</p>
              <div class="home-cover-actions"><a class="local-market-link" href="#services" data-public-route="all">Explore services →</a><a class="home-cover-secondary" href="#how-it-works" data-public-route="process">How Growa works ↓</a><a class="home-cover-secondary" href="#marketplace-services" data-public-route="map">Local map ↗</a></div>
            </div>
            <form class="marketplace-search" role="search" aria-label="Search services">
              <h2>Find an offer</h2>
              <label>Search <input name="query" type="search" maxlength="100" placeholder="Dental, Centro…" value="${esc(filters.query)}"></label>
              <label>Specialty or service <select name="specialty"></select></label>
              <button class="action">Search offers</button>
            </form>
          </div>
          <div class="marketplace-cover-controls" role="group" aria-label="Destination slideshow">
            ${destinations.map((place, i) => `<button type="button" data-cover-slide="${i}" aria-pressed="${i === 0}">${esc(place.name)}</button>`).join('')}
            <button type="button" data-cover-pause>Pause</button>
          </div>
        </section>
        ${GrowaContent.home(options.savedTrip,renderHomePackages(offers,esc,money,categoryPhotos))}
        </div>
        <div class="public-view" id="growa-services-view" ${["home","process","discover"].includes(options.initialRoute)?"hidden":""}>
        <section class="marketplace-section services-intro" id="services-section" aria-labelledby="marketplace-browse-title">
          ${GrowaContent.services(offers,Object.keys(GrowaLocalServices.areas).length)}
        </section>
        <section class="service-catalog-section" aria-labelledby="marketplace-list-title">
          <div class="service-context" id="service-context" hidden></div>
          <div class="marketplace-toolbar">
            <div><span class="home-kicker">EXPLORE THE COLLECTION</span><h2 id="marketplace-list-title" tabindex="-1">Find your service.</h2><p>Sample planning offers · Estimates in USD</p></div>
          <label class="marketplace-order">Sort by <select name="market-sort">
              <option value="featured">Featured</option><option value="price">Lowest listed amount</option><option value="name">Name A–Z</option>
            </select></label>
          </div>
          <form class="service-search" role="search" aria-label="Filter service offers"><label>Search offers<input type="search" name="query" maxlength="100" placeholder="Specialty, name or neighborhood"></label><label>Service or specialty<select name="specialty"></select></label><button class="action" type="submit">Search</button><button class="secondary" type="button" data-market-reset>Reset</button></form>
          <div class="marketplace-types" id="medical-subtypes" role="group" aria-label="Medical offer type" hidden>
            ${["Medical services","Care packages","Clinic visits"].map(group => `<button class="secondary marketplace-type" data-market-group="${group}" aria-pressed="${group === filters.group}">${group==="Medical services"?"All medical offers":group}</button>`).join('')}
          </div>
          <div class="marketplace-result-controls">
            <p class="marketplace-results-note" role="status"></p><div class="service-view-toggle" role="group" aria-label="Offer display"><button class="secondary" type="button" data-market-view="carousel" aria-pressed="false">Carousel</button><button class="secondary" type="button" data-market-view="grid" aria-pressed="true">Grid</button></div>
            <div class="marketplace-carousel-buttons" role="group" aria-label="Browse offer cards" hidden>
              <button type="button" class="secondary" data-market-carousel="-1" aria-label="Previous offers">←</button>
              <button type="button" class="secondary" data-market-carousel="1" aria-label="Next offers">→</button>
            </div>
          </div>
          <div class="marketplace-results show-all" id="marketplace-offers" tabindex="0" role="region" aria-label="Offer cards"></div>
          <aside class="marketplace-compare" aria-label="Compare offers" hidden>
            <div><p></p><ul aria-label="Selected offers"></ul></div>
            <div><button class="secondary" data-market-clear>Clear</button>
              <button class="action" data-market-compare>Compare offers</button></div>
          </aside>
        </section>
        <section class="marketplace-section marketplace-districts" aria-labelledby="marketplace-district-title">
          <div class="marketplace-district-intro">
            <h2 id="marketplace-district-title">Explore Mazatlán by area</h2>
            <p>Choose an area to see local services on the map.</p>
          </div>
          <div class="marketplace-district-grid">
            ${Object.entries(GrowaLocalServices.areas).map(([key, label]) => `
              <a href="#marketplace-services" data-market-area="${key}"><strong>${label}</strong><small></small><span aria-hidden="true">↗</span></a>
            `).join('')}
          </div>
        </section>
        <section class="service-directory-intro"><span class="home-kicker">LOCAL BUSINESS DIRECTORY</span><h2>Explore actual establishments by location.</h2><p>Search the INEGI DENUE directory for facilities, pharmacies, hotels and dining establishments in mapped areas. Entries are independent records, not endorsements or verified availability.</p><div class="directory-shortcuts">${[['medical','Clinics & hospitals'],['dental','Dental care'],['diagnostics','Labs & diagnostics'],['pharmacies','Pharmacies'],['lodging','Hotels'],['restaurants','Restaurants'],['cafes','Cafés'],['bars','Bars']].map(([key,label])=>`<button type="button" class="secondary" data-directory-type="${key}">${label} <span data-directory-type-count="${key}">—</span></button>`).join('')}</div></section>
        <section id="marketplace-services" class="marketplace-local" aria-labelledby="local-services-heading"></section>
        <section class="medical-network-entry" aria-labelledby="medical-network-entry-title"><div class="medical-network-entry-copy"><span class="home-kicker">MEDICAL NETWORK</span><h2 id="medical-network-entry-title">Find the care you need.</h2><p>Explore clinics, dental services, diagnostics and other healthcare establishments across Mazatlán. Discover medical offers and plan a visit from one dedicated workspace.</p><div class="medical-network-entry-meta"><span><strong data-medical-network-count>—</strong> healthcare-related directory records</span><span>5 medical categories</span></div><button type="button" class="action" data-open-medical-network>Explore medical network →</button><small>Public directory and sample offers. Confirm credentials and availability directly.</small></div><figure><img src="/static/marketplace-clinic.webp" alt="Illustrative healthcare setting" loading="lazy"><figcaption>Illustrative photo</figcaption></figure></section>
        <section class="saved-estimates-section" id="growa-approved-partners"><div data-partner-market></div></section>
        <section class="saved-estimates-section" aria-labelledby="saved-estimates-title"><div class="home-section-heading"><div><span class="home-kicker">YOUR PLANNING ESTIMATES</span><h2 id="saved-estimates-title">Saved estimates.</h2></div><p>Review or revise estimates created on this device. Nothing has been booked or sent.</p></div><div data-market-quote-list></div></section>
        <section class="marketplace-local-community" aria-labelledby="marketplace-community-title">
          <h2 id="marketplace-community-title">Mazatlán community</h2>
          <div class="marketplace-community-links">
            <a href="/marketplace/local"><strong>Travelers’ forum</strong><small>Ask questions and share tips about Mazatlán.</small><span aria-hidden="true">↗</span></a>
            <a href="/marketplace/local?view=news"><strong>Local news</strong><small>Read updates from Growa.</small><span aria-hidden="true">↗</span></a>
            <a href="/partners"><strong>Business portal</strong><small>Claim your listing and publish promotions.</small><span aria-hidden="true">↗</span></a>
          </div>
        </section>
        <section class="marketplace-guide" aria-labelledby="marketplace-guide-title">
          <h2 id="marketplace-guide-title">Before you book</h2>
          <div class="marketplace-guide-grid">
            <details><summary>How it works</summary><ol>
              <li>Search and compare up to three offers.</li>
              <li>Download the checklist to request a written quote from your chosen provider.</li>
              <li>Add an offer to your itinerary and confirm dates directly with the provider.</li>
            </ol></details>
            <details><summary>Patient safety &amp; reviews</summary><ul>
              <li>Check the provider’s credentials and ask who will carry out the care.</li>
              <li>Ask what the quote covers, who handles follow-up and how to reach them after your trip.</li>
              <li>There are no verified patient reviews for this demo catalog.</li>
            </ul></details>
            <details><summary>For partners</summary><p>Clinics, hotels and transport operators can prepare:</p><ul>
              <li>Business details and relevant licenses or credentials.</li>
              <li>Itemized prices, accessibility details and cancellation terms.</li>
              <li>A designated contact for travelers and, for clinical partners, a follow-up process.</li>
            </ul></details>
          </div>
        </section>
        ${photoCredits}
        <p class="marketplace-image-note">Clinic and lodging category photos are illustrative.</p>
        </div>
      </div>`;

    const form = view.querySelector('.marketplace-search');
    const catalogForm=view.querySelector('.service-search');
    const context=view.querySelector('#service-context');
    GrowaPartnerMarket.mount(view.querySelector('[data-partner-market]'));
    const savedQuotes=view.querySelector('[data-market-quote-list]');
    function renderSavedQuotes(){savedQuotes.innerHTML=GrowaServiceDetails.quoteList(offers,esc,money);}
    renderSavedQuotes();
    openMedicalNetwork=trigger=>GrowaMedicalNetwork.open({offers,esc,money,openOffer,openDetails:offer=>showDetails(offer,trigger),trigger});
    const homeView=view.querySelector("#growa-home-view");
    const servicesView=view.querySelector("#growa-services-view");
    const medicalSubtypes=view.querySelector("#medical-subtypes");
    let currentRoute=options.initialRoute||"home";
    let displayMode='grid';
    const order = view.querySelector('[name="market-sort"]');
    const resultList = view.querySelector('.marketplace-results');
    const status = view.querySelector('.marketplace-results-note');
    const compareBar = view.querySelector('.marketplace-compare');
    const compareButton = compareBar.querySelector('[data-market-compare]');
    const carousel = view.querySelector('.marketplace-carousel-buttons');
    const offerTitle = view.querySelector('#marketplace-list-title');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const stopCover = mountCover(view.querySelector('.marketplace-cover'), photoFallback);
    order.value = filters.sort;
    GrowaLocalServices.mount(view.querySelector('#marketplace-services'), esc);
    GrowaLocalServices.summary().then(data=>{
      if(!context.isConnected)return;
      view.querySelector('[data-directory-total]').textContent=data.total.toLocaleString('en-US');
      const medicalCount=['medical','dental','diagnostics','pharmacies','rehab'].reduce((sum,key)=>sum+(data.types[key]||0),0);
      view.querySelector('[data-medical-network-count]').textContent=medicalCount.toLocaleString('en-US');
      for(const s of GrowaContent.info){
        const el=view.querySelector('[data-directory-category="'+s.route+'"]');
        if(el)el.textContent=s.types.reduce((sum,type)=>sum+(data.types[type]||0),0).toLocaleString('en-US')+' directory records';
      }
      for(const el of view.querySelectorAll('[data-directory-type-count]'))el.textContent=(data.types[el.dataset.directoryTypeCount]||0).toLocaleString('en-US');
    }).catch(()=>{if(context.isConnected)for(const el of view.querySelectorAll('[data-directory-category]'))el.textContent='Directory unavailable';});
    const regionLinks = [...view.querySelectorAll('[data-market-area]')];
    GrowaLocalServices.zoneTotals().then(totals => {
      for (const link of regionLinks) {
        if (link.isConnected) link.querySelector('small').textContent = (totals[link.dataset.marketArea] || 0) + ' services';
      }
    }).catch(() => {});

    function updateCarousel() {
      const maximum = resultList.scrollWidth - resultList.clientWidth;
      carousel.hidden = displayMode==='grid'||maximum <= 4;
      carousel.querySelector('[data-market-carousel="-1"]').disabled = resultList.scrollLeft <= 3;
      carousel.querySelector('[data-market-carousel="1"]').disabled = resultList.scrollLeft >= maximum - 3;
    }

    function scrollToOffers() {
      offerTitle.focus({ preventScroll: true });
      offerTitle.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
    }

    resultList.addEventListener('scroll', updateCarousel, { passive: true });
    const carouselSize = new ResizeObserver(updateCarousel);
    carouselSize.observe(resultList);
    dispose = () => {
      stopCover();
      carouselSize.disconnect();
      resultList.removeEventListener('scroll', updateCarousel);
    };

    const inGroup = offer => filters.group === groups[0] || offer.group === filters.group || (filters.group === 'Medical services' && ['Care packages','Clinic visits'].includes(offer.group));

    function updateSpecialties() {
      const specialties = [...new Set(offers.filter(inGroup).map(offer => offer.specialty))].sort();
      if (!specialties.includes(filters.specialty)) filters.specialty = '';
      const selectOptions=values=>'<option value="">All specialties</option>'+values.map(specialty=>`<option>${esc(specialty)}</option>`).join('');
      form.elements.specialty.innerHTML=selectOptions([...new Set(offers.map(offer=>offer.specialty))].sort());
      form.elements.specialty.value=filters.specialty;
      catalogForm.elements.specialty.innerHTML=selectOptions(specialties);
      catalogForm.elements.specialty.value=filters.specialty;
      catalogForm.elements.query.value=filters.query;
    }

    function updateCompare() {
      compareBar.hidden = selected.size === 0;
      compareButton.disabled = selected.size < 2;
      compareBar.querySelector('p').textContent = selected.size + ' of 3 offers selected.' +
        (selected.size === 1 ? ' Add one more to compare.' : '');
      compareBar.querySelector('ul').innerHTML = [...selected].map(id => {
        const name = esc(byId.get(id).name);
        return `<li><button class="secondary" data-market-remove="${id}" aria-label="Remove ${name} from comparison">${name} <span aria-hidden="true">×</span></button></li>`;
      }).join('');
      for (const button of resultList.querySelectorAll('[data-market-select]')) {
        const active = selected.has(button.dataset.marketSelect);
        button.setAttribute('aria-pressed', active);
        button.textContent = active ? 'Selected' : 'Compare';
      }
    }

    function renderResults() {
      const words = searchText(filters.query).split(/\s+/).filter(Boolean);
      const results = offers.filter(offer => {
        const searchable = searchText([offer.name, offer.specialty, offer.group, offer.location,
          offer.copy, ...offer.tags, 'Mazatlán Mexico'].join(' '));
        return inGroup(offer) && (!filters.specialty || filters.specialty === offer.specialty) &&
          words.every(word => searchable.includes(word));
      });
      if (filters.sort === 'price') results.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.name.localeCompare(b.name));
      if (filters.sort === 'name') results.sort((a, b) => a.name.localeCompare(b.name));
      status.textContent = results.length + (results.length === 1 ? ' offer' : ' offers');
      resultList.dataset.empty = !results.length;
      resultList.innerHTML = results.map(offer => {
        const photo = offer.promo?.src || offer.image?.image || categoryPhotos[offer.group];
        return `
        <article class="marketplace-card" data-offer-kind="${offer.type}">
          <figure class="marketplace-card-image">
            <img src="${esc(photo)}" alt="${offer.promo ? esc(offer.promo.alt) : offer.image ? esc(offer.image.name) + ', Mazatlán' : ''}" loading="lazy">
            ${offer.promo || !offer.image ? '<figcaption>Illustrative photo</figcaption>' : ''}
          </figure>
          <div class="marketplace-card-body">
            <span class="marketplace-card-type">${esc(offer.specialty)}</span>
            <h3>${esc(offer.name)}</h3>
            <p class="marketplace-card-loc">${esc(offer.location)} · ${esc(offer.group)}</p>
            <p>${esc(offer.copy)}</p>
            <ul>${offer.tags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>
            <div class="marketplace-card-price">
              <strong>${offer.price === null ? 'Quote needed' : money(offer.price)}</strong>
              <span>${esc(offer.unit || 'Confirm with provider')}</span>
            </div>
            <div class="marketplace-card-actions">
              <button class="action" data-market-detail="${offer.id}" aria-label="View details for ${esc(offer.name)}">Details &amp; estimate</button>
              <button class="secondary" data-market-select="${offer.id}" aria-label="Compare ${esc(offer.name)}" aria-pressed="false">Compare</button>
            </div>
          </div>
        </article>`;
      }).join('') || `
        <div class="marketplace-empty"><h3>No offers match your search</h3>
        <p>Try a different specialty, service or search term.</p>
        <button class="secondary" data-market-reset>Reset filters</button></div>`;
      for (const photo of resultList.querySelectorAll('img')) photo.onerror = () => {
        if(photo.closest('[data-offer-kind="package"]')){
          photo.onerror=null;photo.src='/static/marketplace-clinic.webp';photo.alt='Illustrative medical clinic photograph';
        }else photo.parentElement.hidden=true;
      };
      resultList.scrollLeft = 0;
      updateCarousel();
      updateCompare();
    }

    function showDialog(title, content, trigger) {
      detailTrigger = trigger;
      dialog.innerHTML = `<div class="marketplace-detail-head"><h2 id="market-detail-title">${esc(title)}</h2>
        <button class="secondary" data-market-close>Close</button></div>${content}`;
      dialog.showModal();
    }

    function showDetails(offer, trigger,initial){
      if(!offer)return;
      GrowaServiceDetails.open(offer,{esc,money,openOffer,trigger,initial,
        photo:offer.promo?.src||offer.image?.image||categoryPhotos[offer.group],
        source:offer.promo?.source,
        onSaved:renderSavedQuotes,
        returnToServices:()=>options.closeOfferRoute(),
        beforePlan:()=>options.closeOfferRoute()
      });
    }

    function showComparison(trigger) {
      const comparison = [...selected].map(id => byId.get(id));
      const rows = [
        ['Type', offer => offer.group],
        ['Area', offer => offer.location],
        ['Listed amount', priceText],
        ['Included', offer => offer.includes],
        ['Confirm separately', offer => offer.extra]
      ];
      showDialog('Compare offers', `
        <p class="marketplace-table-hint sub">Scroll sideways to see more offers.</p>
        <div class="marketplace-table-wrap" tabindex="0" role="region" aria-label="Offer comparison table">
          <table class="compare-table"><thead><tr><th scope="col">Details</th>
            ${comparison.map(offer => `<th scope="col">${esc(offer.name)}</th>`).join('')}</tr></thead>
            <tbody>${rows.map(([label, value]) => `<tr><th scope="row">${label}</th>
              ${comparison.map(offer => `<td>${esc(value(offer))}</td>`).join('')}</tr>`).join('')}
              <tr><th scope="row">Plan your trip</th>${comparison.map(offer =>
                `<td><button class="secondary" data-market-open="${offer.id}" aria-label="${esc(offer.action + ': ' + offer.name)}">Use offer</button></td>`).join('')}</tr>
            </tbody></table>
        </div>
        <p class="sub">Compare each amount using its unit. Confirm availability and final pricing with each provider.</p>
        <div class="marketplace-detail-actions"><button class="action" data-market-download="">Download quote checklist</button></div>`, trigger);
    }

    function selectGroup(group) {
      filters.group = group;
      for (const button of view.querySelectorAll('[data-market-group]')) {
        button.setAttribute('aria-pressed', button.dataset.marketGroup === group);
      }
      updateSpecialties();
      renderResults();
    }

    function renderContext(route){
      context.innerHTML=GrowaContent.guide(route);
      context.hidden=!context.innerHTML;
    }
    function syncSearch(source){
      filters.query=source.elements.query.value.trim();
      filters.specialty=source.elements.specialty.value;
      form.elements.query.value=catalogForm.elements.query.value=filters.query;
      form.elements.specialty.value=catalogForm.elements.specialty.value=filters.specialty;
      renderResults();
    }
    catalogForm.onsubmit=event=>{event.preventDefault();syncSearch(catalogForm);};
    catalogForm.elements.specialty.onchange=()=>syncSearch(catalogForm);
    form.onsubmit = event => {
      event.preventDefault();
      filters.group=groups[0];
      syncSearch(form);
      options.showSearchResults();
    };
    // Home search inputs are applied only on submit, so they do not alter hidden services.
    form.elements.specialty.onchange = null;
    order.onchange = () => {
      filters.sort = order.value;
      renderResults();
    };

    view.querySelector('.marketplace').onclick = event => {
      const area = event.target.closest('[data-market-area]');
      if (area) GrowaLocalServices.selectArea(area.dataset.marketArea);
      const button = event.target.closest('button');
      if (!button) return;
      const data = button.dataset;
      if(data.directoryType){GrowaLocalServices.selectType(data.directoryType);navigate('map');}
      if(data.marketView){
        displayMode=data.marketView==='grid'?'grid':'carousel';
        resultList.classList.toggle('show-all',displayMode==='grid');
        for(const control of view.querySelectorAll('[data-market-view]'))control.setAttribute('aria-pressed',String(control.dataset.marketView===displayMode));
        updateCarousel();
      }
      if(data.marketGroup){filters.specialty='';selectGroup(data.marketGroup);}
      if (data.marketStart) {
        renderContext('');
        filters.query = filters.specialty = '';
        form.elements.query.value = '';
        selectGroup(data.marketStart);
        scrollToOffers();
      }
      if (data.marketCarousel) {
        const first = resultList.querySelector('.marketplace-card');
        if (!first) return;
        const span = first.getBoundingClientRect().width + (parseFloat(getComputedStyle(resultList).columnGap) || 0);
        resultList.scrollBy({ left: span * Number(data.marketCarousel),
          behavior: reduceMotion.matches ? 'instant' : 'smooth' });
      }
      if(data.marketDetail)showDetails(byId.get(data.marketDetail),button);
      if(data.marketSaved){const saved=GrowaServiceDetails.read().find(q=>q.id===data.marketSaved);if(saved)showDetails(byId.get(saved.offerId),button,saved.values);}
      if(data.marketRemoveQuote){GrowaServiceDetails.remove(data.marketRemoveQuote);renderSavedQuotes();}
      if (data.marketSelect) {
        const id = data.marketSelect;
        if (selected.has(id)) selected.delete(id);
        else if (selected.size < 3) selected.add(id);
        else {
          status.textContent = 'Up to three offers can be compared. Remove an offer to add another.';
          return;
        }
        updateCompare();
        status.textContent = selected.size + (selected.size === 1 ? ' offer selected.' : ' offers selected.');
      }
      if (data.marketRemove) {
        selected.delete(data.marketRemove);
        updateCompare();
        status.textContent = 'Offer removed from comparison.';
        const focusTarget = compareBar.querySelector('[data-market-remove]') ||
          view.querySelector('[data-market-select], [data-market-reset]');
        focusTarget.focus();
      }
      if ('marketClear' in data) {
        selected.clear();
        updateCompare();
        status.textContent = 'Comparison cleared.';
        view.querySelector('[data-market-select], [data-market-reset]').focus();
      }
      if ('marketCompare' in data) showComparison(button);
      if ('marketReset' in data) {
        filters.query = '';
        filters.specialty = '';
        form.elements.query.value = '';
        const target=Object.hasOwn(serviceRoutes,currentRoute)?serviceRoutes[currentRoute]:null;
        filters.specialty=target?.[1]||'';
        selectGroup(target?.[0]||groups[0]);
        catalogForm.elements.query.focus();
      }
    };
    dialog.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      const data = button.dataset;
      if ('marketClose' in data) dialog.close();
      if (data.marketOpen) {
        dialog.close();
        openOffer(byId.get(data.marketOpen));
      }
      if ('marketDownload' in data) {
        const ids = data.marketDownload ? [data.marketDownload] : [...selected];
        saveBrief(ids.map(id => byId.get(id)), priceText);
      }
    };
    dialog.onclose = () => {
      if (!document.querySelector('dialog[open]') && detailTrigger?.isConnected) detailTrigger.focus();
    };
    updateSpecialties();
    renderResults();
    renderContext(requested);
    navigate = (route,{preserveFilters=false}={}) => {
      const wasHome=!homeView.hidden;
      const isHome=['home','process','discover'].includes(route);
      const previousRoute=currentRoute;
      if(route.startsWith('offer:')){
        const offer=byId.get(route.slice(6));
        if(offer){homeView.hidden=true;servicesView.hidden=false;showDetails(offer,null);return;}
        options.closeOfferRoute();return;
      }
      GrowaServiceDetails.close(true);
      currentRoute=route;
      homeView.hidden=!isHome;
      servicesView.hidden=isHome;
      if(isHome){
        if(route==='home'){
          window.scrollTo(0,0);
          const heading=homeView.querySelector('h1');
          heading?.setAttribute('tabindex','-1');
          heading?.focus({preventScroll:true});
        }else{
          const section=homeView.querySelector(route==='process'?'#how-it-works':'#discover-mazatlan');
          section?.querySelector('h2')?.focus({preventScroll:true});
          section?.scrollIntoView({block:'start',behavior:reduceMotion.matches?'instant':'smooth'});
        }
        return;
      }
      if(route==='map'){
        if(wasHome){renderContext('');medicalSubtypes.hidden=true;}
        requestAnimationFrame(()=>{
          if(!servicesView.isConnected||servicesView.hidden)return;
          GrowaLocalServices.refreshMap();
          const map=view.querySelector('#marketplace-services');
          map?.querySelector('h2')?.focus({preventScroll:true});
          map?.scrollIntoView({block:'start',behavior:'instant'});
        });
        return;
      }
      const target=Object.hasOwn(serviceRoutes,route)?serviceRoutes[route]:null;
      if(!preserveFilters){
        filters.query='';
        form.elements.query.value='';
        filters.specialty=target?.[1]||'';
        filters.group=target?.[0]||groups[0];
      }
      lastService=target?route:'';
      renderContext(target?route:'');
      offerTitle.textContent=target?({medical:"Medical care",transportation:"Transportation options",tourism:"Experiences in Mazatlán",accommodation:"Places to stay"}[route]||"Find your service."):"Find your service.";
      medicalSubtypes.hidden=route!=='medical';
      for(const link of view.querySelectorAll('[data-service-category]')){
        if(link.dataset.serviceCategory===route)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
      }
      selectGroup(filters.group);
      window.scrollTo(0,0);
      const title=view.querySelector('#marketplace-browse-title');
      title?.focus({preventScroll:true});
      requestAnimationFrame(()=>{
        if(!servicesView.isConnected||servicesView.hidden)return;
        updateCarousel();
        GrowaLocalServices.refreshMap();
        if(preserveFilters)scrollToOffers();
      });
    };
  }

  return { mount, unmount, navigate: (route,options)=>navigate(route,options), openMedicalNetwork: trigger=>openMedicalNetwork(trigger) };
})();
