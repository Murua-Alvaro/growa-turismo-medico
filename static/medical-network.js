const GrowaMedicalNetwork = (function(){
  const categoryNames={medical:'Clinics & hospitals',dental:'Dental care',diagnostics:'Labs & diagnostics',pharmacies:'Pharmacies',rehab:'Rehab & orthopedic supplies'};
  const fold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  let dialog,token=0,returnFocus=null;
  function close(){
    token++;
    if(dialog?.open)dialog.close();
  }
  function open({offers,esc,money,openOffer,openDetails,trigger}){
    close();
    const version=++token;
    returnFocus=trigger?.isConnected?trigger:document.activeElement;
    if(!dialog){
      dialog=document.createElement('dialog');
      dialog.id='medical-network-dialog';
      dialog.setAttribute('aria-labelledby','medical-network-title');
      document.body.append(dialog);
      dialog.addEventListener('close',()=>{
        if(!document.querySelector('dialog[open]')&&returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
      });
    }
    const medicalOffers=offers.filter(o=>['clinic','package'].includes(o.type));
    const state={view:'doctors',type:'',area:'',query:'',limit:18,data:null,error:false,offerType:'all'};
    const areas=GrowaLocalServices.areas;
    const types=Object.entries(categoryNames);
    dialog.innerHTML=`
      <div class="mn-shell">
       <div class="mn-top"><div class="mn-wordmark">growa<span>.</span></div><span class="mn-top-label">SERVICES / MEDICAL NETWORK</span><button class="mn-close" type="button" data-mn-close autofocus>Back to Services <span aria-hidden="true">×</span></button></div>
       <div class="mn-body">
        <section class="mn-hero"><div><span class="mn-kicker">MAZATLÁN, MEXICO</span><h1 id="medical-network-title">Care you can trust.<br><em>Find your specialist.</em></h1><p>Our network is designed for care delivered by qualified, licensed healthcare professionals, with applicable specialty certifications verified before admission.</p><p class="mn-hero-note">This is a demonstration: the 20 professional profiles are fictional. No provider certification or affiliation has been verified for these profiles or the independent directory records.</p></div><figure><img src="/static/marketplace-clinic.webp" alt="Illustrative healthcare setting"><figcaption>Illustrative photo</figcaption></figure></section>
        <div class="mn-standards"><div><strong>Professional license</strong><span>Required for network admission</span></div><div><strong>Specialty certification</strong><span>Verified where applicable before admission</span></div><div><strong>Transparent care</strong><span>Written quotes and follow-up expectations</span></div></div><div class="mn-metrics"><div><strong>${GrowaDoctorProfiles.profiles.length}</strong><span>Illustrative professional profiles</span></div><div><strong>${GrowaDoctorProfiles.specialties.length}</strong><span>Specialties</span></div><div><strong data-mn-total>—</strong><span>Independent healthcare directory records</span></div><div><strong>${medicalOffers.length}</strong><span>Sample care offers</span></div></div>
        <div class="mn-tabs" role="group" aria-label="Medical network views"><button type="button" data-mn-view="doctors" aria-pressed="true">Find a specialist</button><button type="button" data-mn-view="directory" aria-pressed="false">Healthcare directory</button><button type="button" data-mn-view="offers" aria-pressed="false">Care offers & packages</button></div>
        ${GrowaDoctorProfiles.markup(esc,areas)}
        <section data-mn-panel="directory" hidden aria-label="Healthcare directory">
         <div class="mn-section-head"><div><span class="mn-kicker">INDEPENDENT ESTABLISHMENTS</span><h2>Explore healthcare in Mazatlán.</h2><p>Search public business records from INEGI DENUE. Locations and categories reflect the directory edition, not current appointment availability.</p></div><a class="mn-link" href="https://www.inegi.org.mx/app/mapa/denue/" target="_blank" rel="noopener noreferrer">INEGI DENUE ↗</a></div>
         <div class="mn-filters"><label>Search by name or address<input data-mn-query type="search" maxlength="120" placeholder="Clinic, dental, street…"></label><label>Type of service<select data-mn-type><option value="">All medical categories</option>${types.map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label><label>Area<select data-mn-area><option value="">All mapped areas</option>${Object.entries(areas).map(([key,label])=>`<option value="${esc(key)}">${esc(label)}</option>`).join('')}</select></label><button type="button" class="mn-secondary" data-mn-reset>Reset filters</button></div>
         <div class="mn-category-list" aria-label="Quick filters">${types.map(([key,label])=>`<button type="button" data-mn-category="${key}" aria-pressed="false"><span>${label}</span><strong data-mn-count="${key}">—</strong></button>`).join('')}</div>
         <div class="mn-results-head"><h3>Directory results</h3><span data-mn-status role="status" aria-live="polite">Loading directory…</span></div>
         <div data-mn-results class="mn-provider-grid"></div>
         <div class="mn-more"><button type="button" class="mn-secondary" data-mn-more hidden>Show more</button></div>
         <p class="mn-source" data-mn-source>Source: INEGI DENUE. Not a credentialing or booking registry.</p>
        </section>
        <section data-mn-panel="offers" hidden aria-label="Sample care offers">
         <div class="mn-section-head"><div><span class="mn-kicker">PLAN YOUR VISIT</span><h2>Care offers & packages.</h2><p>These are the existing sample planning offers, not confirmed providers or reservable services. Use them to organize an itinerary and request written quotes.</p></div></div>
         <div class="mn-offer-filters" role="group" aria-label="Offer types"><button type="button" data-mn-offer-type="all" aria-pressed="true">All offers</button><button type="button" data-mn-offer-type="clinic" aria-pressed="false">Consultations</button><button type="button" data-mn-offer-type="package" aria-pressed="false">Care packages</button></div>
         <div data-mn-offers class="mn-offer-grid"></div>
        </section>
        <section class="mn-footer-guide"><div><span class="mn-kicker">BEFORE YOUR VISIT</span><h2>What to confirm.</h2><p>Ask the provider about professional credentials, scope of care, language support, itemized costs, dates and follow-up. Growa does not confirm medical suitability or appointments.</p></div><a class="mn-secondary" href="/red-medica">Professional schedules (demo) ↗</a></section>
       </div>
      </div>`;
    const $=s=>dialog.querySelector(s);
    function renderOffers(){
      $('[data-mn-offers]').innerHTML=medicalOffers.filter(o=>state.offerType==='all'||o.type===state.offerType).map(o=>`
        <article class="mn-offer-card"><figure><img src="${esc(o.promo?.src||'/static/marketplace-clinic.webp')}" alt="${esc(o.promo?.alt||'Illustrative clinic photograph')}" loading="lazy" onerror="this.onerror=null;this.src='/static/marketplace-clinic.webp'"><figcaption>Illustrative photo</figcaption></figure><div class="mn-offer-body"><span class="mn-kicker">${esc(o.specialty)} · ${esc(o.location)}</span><h3>${esc(o.name)}</h3><p>${esc(o.copy)}</p><div class="mn-price"><strong>${o.price===null?'Quote needed':esc(money(o.price))}</strong><small>${esc(o.unit||'Confirm with provider')}</small></div><details><summary>What is included?</summary><p>${esc(o.includes)}</p><p><strong>Confirm separately:</strong> ${esc(o.extra)}</p></details><button class="mn-primary" type="button" data-mn-offer="${esc(o.id)}">Details &amp; estimate →</button></div></article>`).join('');
    }
    function renderDirectory(){
      if(!state.data){
        $('[data-mn-status]').textContent=state.error?'Directory unavailable':'Loading directory…';
        $('[data-mn-results]').innerHTML=state.error?'<p class="mn-empty">The directory could not load. <button type="button" class="mn-secondary" data-mn-retry>Retry</button> or use INEGI directly.</p>':'<p class="mn-empty">Loading public healthcare records…</p>';
        $('[data-mn-more]').hidden=true;return;
      }
      const terms=fold(state.query).split(/\s+/).filter(Boolean);
      const results=state.data.places.filter(p=>(!state.type||state.type===p.type)&&(!state.area||state.area===p.zone)&&terms.every(term=>fold([p.name,p.address,categoryNames[p.type],areas[p.zone]].join(' ')).includes(term)));
      const shown=results.slice(0,state.limit);
      $('[data-mn-status]').textContent=shown.length+' of '+results.length+' matching records';
      $('[data-mn-results]').innerHTML=shown.map(p=>{
        const valid=Array.isArray(p.coord)&&p.coord.length===2&&p.coord.every(Number.isFinite);
        const directions=valid?'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(p.coord[1]+','+p.coord[0]):'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.name+' '+p.address+' Mazatlán');
        return `<article class="mn-provider"><div class="mn-provider-mark" aria-hidden="true">+</div><div class="mn-provider-body"><span class="mn-kicker">${esc(categoryNames[p.type])}</span><h3>${esc(p.name)}</h3><p>${esc(p.address||'Address in directory')}</p><small>${esc(areas[p.zone]||p.zone)} · DENUE ID ${esc(p.id)}</small><div class="mn-provider-actions"><a class="mn-link" href="${esc(directions)}" target="_blank" rel="noopener noreferrer">Directions ↗</a></div></div></article>`;
      }).join('')||'<p class="mn-empty">No matching records. Try another category, area or search term.</p>';
      $('[data-mn-more]').hidden=shown.length>=results.length;
    }
    function syncFilters(){
      $('[data-mn-type]').value=state.type;
      $('[data-mn-area]').value=state.area;
      for(const b of dialog.querySelectorAll('[data-mn-category]'))b.setAttribute('aria-pressed',String(b.dataset.mnCategory===state.type));
      state.limit=18;renderDirectory();
    }
    function setView(next){
      state.view=next;
      for(const panel of dialog.querySelectorAll('[data-mn-panel]'))panel.hidden=panel.dataset.mnPanel!==next;
      for(const b of dialog.querySelectorAll('[data-mn-view]'))b.setAttribute('aria-pressed',String(b.dataset.mnView===next));
    }
    async function load(){
      state.error=false;renderDirectory();
      try{
        const data=await GrowaLocalServices.medicalDirectory();
        if(token!==version||!dialog.open)return;
        state.data=data;
        $('[data-mn-total]').textContent=data.places.length.toLocaleString('en-US');
        for(const [key] of types)$('[data-mn-count="'+key+'"]').textContent=data.places.filter(p=>p.type===key).length.toLocaleString('en-US');
        $('[data-mn-source]').textContent='Source: INEGI DENUE · '+data.edition+'. Records from the four mapped areas. Confirm services and hours directly.';
        renderDirectory();
      }catch{
        if(token!==version||!dialog.open)return;
        state.error=true;renderDirectory();
      }
    }
    const doctorUI=GrowaDoctorProfiles.mount(dialog,{esc,areas,close,openOffer});
    dialog.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;const d=b.dataset;
      if('mnClose' in d){close();return;}
      if(doctorUI.click(d))return;
      if(d.mnView)setView(d.mnView);
      if(d.mnCategory){state.type=state.type===d.mnCategory?'':d.mnCategory;syncFilters();}
      if('mnReset' in d){state.type=state.area=state.query='';$('[data-mn-query]').value='';syncFilters();}
      if('mnMore' in d){state.limit+=18;renderDirectory();}
      if('mnRetry' in d)load();
      if(d.mnOfferType){state.offerType=d.mnOfferType;for(const x of dialog.querySelectorAll('[data-mn-offer-type]'))x.setAttribute('aria-pressed',String(x.dataset.mnOfferType===state.offerType));renderOffers();}
      if(d.mnOffer){const offer=medicalOffers.find(o=>o.id===d.mnOffer);if(offer){close();if(openDetails)openDetails(offer);else openOffer(offer);}}
    };
    $('[data-mn-query]').oninput=e=>{state.query=e.target.value;syncFilters();};
    $('[data-mn-type]').onchange=e=>{state.type=e.target.value;syncFilters();};
    $('[data-mn-area]').onchange=e=>{state.area=e.target.value;syncFilters();};
    renderOffers();
    setView('doctors');
    dialog.showModal();
    dialog.scrollTop=0;
    load();
  }
  return {open,close};
})();