const GrowaDoctorProfiles = (function(){
 const specialties=[
  {name:'General medicine',short:'Primary care',services:['General consultation','Health assessment','Follow-up visit'],description:'Initial medical evaluation, preventive care and guidance on next steps.'},
  {name:'Dentistry',short:'Dental care',services:['Dental assessment','Oral health evaluation','Treatment planning'],description:'Oral health consultation and a discussion of possible treatment options.'},
  {name:'Ophthalmology',short:'Eye care',services:['Eye examination','Vision assessment','Follow-up consultation'],description:'Evaluation of vision and eye health; further tests depend on clinical assessment.'},
  {name:'Radiology',short:'Diagnostic imaging',services:['Imaging consultation','Referral review','Imaging report review'],description:'Review of referrals and discussion of suitable diagnostic imaging.'},
  {name:'Orthopedics',short:'Bones & joints',services:['Joint assessment','Musculoskeletal consultation','Follow-up evaluation'],description:'Evaluation of bone, joint and mobility concerns.'},
  {name:'Dermatology',short:'Skin care',services:['Skin consultation','Skin lesion assessment','Follow-up visit'],description:'Assessment of skin concerns and discussion of appropriate next steps.'},
  {name:'Cardiology',short:'Heart health',services:['Cardiology consultation','Cardiovascular assessment','Referral review'],description:'Consultation about cardiovascular health and evaluation needs.'},
  {name:'Gastroenterology',short:'Digestive health',services:['Digestive health consultation','Referral review','Follow-up visit'],description:'Consultation for digestive health concerns and appropriate evaluation.'},
  {name:'Physiotherapy',short:'Rehabilitation',services:['Mobility assessment','Rehabilitation consultation','Exercise planning'],description:'Functional assessment and discussion of rehabilitation goals.'},
  {name:'Internal medicine',short:'Adult health',services:['Adult health consultation','Medical history review','Follow-up care'],description:'Comprehensive review of adult health concerns and ongoing care needs.'}
 ];
 const areas=['zona-dorada','centro','reforma','cerritos'];
 const names=[['Elena','Mendoza'],['Daniel','Vega'],['Sofía','Ríos'],['Mateo','Salas'],['Lucía','Herrera'],['Adrián','Cruz'],['Valeria','Luna'],['Gabriel','Reyes'],['Mariana','Torres'],['Nicolás','Silva'],['Camila','Ortega'],['Diego','Mora'],['Isabel','Navarro'],['Andrés','León'],['Paula','Santos'],['Javier','Flores'],['Renata','Castro'],['Emilio','Rojas'],['Clara','Medina'],['Sebastián','Paz']];
 const profiles=names.map(([first,last],i)=>{
  const specialty=specialties[Math.floor(i/2)];
  return {id:'demo-'+String(i+1).padStart(2,'0'),name:'Dr. '+first+' '+last,initials:first[0]+last[0],specialty:specialty.name,short:specialty.short,description:specialty.description,services:specialty.services,area:areas[(i+Math.floor(i/2))%areas.length],languages:i%3===1?['Spanish']:['English','Spanish'],mode:i%2===0?'Initial consultation':'Consultation & follow-up',demo:true};
 });
 const fold=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 function find(filters={}){
  const words=fold(filters.query).split(/\s+/).filter(Boolean);
  let rows=profiles.filter(p=>(!filters.specialty||p.specialty===filters.specialty)&&(!filters.area||p.area===filters.area)&&(!filters.language||p.languages.includes(filters.language))&&words.every(w=>fold([p.name,p.specialty,p.short,...p.services,...p.languages].join(' ')).includes(w)));
  const score=p=>(filters.interest&&p.specialty===filters.interest?8:0)+(filters.preferredLanguage&&p.languages.includes(filters.preferredLanguage)?2:0)+(filters.preferredArea&&p.area===filters.preferredArea?1:0);
  return rows.map(p=>({...p,match:score(p)})).sort((a,b)=>filters.sort==='name'?a.name.localeCompare(b.name):b.match-a.match||a.id.localeCompare(b.id));
 }
 function markup(esc,areas){
  const opts=specialties.map(x=>`<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('');
  return `<section data-mn-panel="doctors" aria-label="Illustrative doctor profiles">
   <div class="mn-section-head"><div><span class="mn-kicker">FIND YOUR SPECIALIST</span><h2>Meet the medical network.</h2><p>Explore 20 fictional profiles illustrating how a future certified provider network will work. Names, languages, locations and services are examples only.</p></div><span class="mn-demo-label">DEMONSTRATION</span></div>
   <div class="mn-specialty-rail" role="group" aria-label="Specialties"><button type="button" data-md-specialty="" aria-pressed="true">All specialties <small>20</small></button>${specialties.map(x=>`<button type="button" data-md-specialty="${esc(x.name)}" aria-pressed="false">${esc(x.short)} <small>2</small></button>`).join('')}</div>
   <div class="mn-preferences"><div><span class="mn-kicker">PERSONALIZE YOUR SEARCH</span><h3>Recommendations for your preferences</h3><p>Matches are based only on your selected specialty, language and area, not clinical quality or patient ratings.</p></div><label>Specialty of interest<select data-md-interest><option value="">Any specialty</option>${opts}</select></label><label>Preferred language<select data-md-pref-lang><option value="">No preference</option><option>English</option><option>Spanish</option></select></label><label>Preferred area<select data-md-pref-area><option value="">Any area</option>${Object.entries(areas).map(([key,label])=>`<option value="${esc(key)}">${esc(label)}</option>`).join('')}</select></label></div>
   <div class="mn-doctor-toolbar"><label>Search professionals<input type="search" data-md-query placeholder="Name, specialty or service" maxlength="100"></label><label>Specialty<select data-md-filter-specialty><option value="">All specialties</option>${opts}</select></label><label>Language<select data-md-language><option value="">All languages</option><option>English</option><option>Spanish</option></select></label><label>Area<select data-md-area><option value="">All areas</option>${Object.entries(areas).map(([key,label])=>`<option value="${esc(key)}">${esc(label)}</option>`).join('')}</select></label><label>Sort by<select data-md-sort><option value="match">Preference match</option><option value="name">Name A–Z</option></select></label><button type="button" class="mn-secondary" data-md-reset>Reset</button></div>
   <div class="mn-results-head"><h3>Medical professionals</h3><span data-md-status role="status" aria-live="polite"></span></div><div class="mn-doctor-grid" data-md-results></div>
   <div class="mn-profile-detail" data-md-detail hidden></div>
   <p class="mn-source">Illustrative profiles only. No real provider affiliations, credentials, reviews, prices or availability have been verified.</p>
  </section>`;
 }
 function mount(dialog,{esc,areas,close,openOffer}){
  const $=q=>dialog.querySelector(q), $$=q=>[...dialog.querySelectorAll(q)];
  const fields={query:'query',specialty:'filter-specialty',language:'language',area:'area',sort:'sort',interest:'interest',preferredLanguage:'pref-lang',preferredArea:'pref-area'};
  const state={sort:'match',query:'',specialty:'',language:'',area:'',interest:'',preferredLanguage:'',preferredArea:''};
  let activeProfile=null;
  function render(){
   const rows=find(state);
   $('[data-md-status]').textContent=rows.length+' of '+profiles.length+' sample profiles';
   $('[data-md-results]').innerHTML=rows.map(p=>`<article class="mn-doctor-card"><div class="mn-doctor-top"><div class="mn-doctor-avatar" aria-hidden="true">${esc(p.initials)}</div><div><span class="mn-demo-label">SAMPLE PROFILE</span><h3>${esc(p.name)}</h3><strong>${esc(p.specialty)}</strong></div></div><p>${esc(p.description)}</p><div class="mn-doctor-meta"><span>${esc(areas[p.area]||p.area)}</span><span>${esc(p.languages.join(' / '))}</span></div><div class="mn-doctor-services">${p.services.slice(0,2).map(x=>`<span>${esc(x)}</span>`).join('')}</div>${p.match>0?`<p class="mn-match">Matches ${[state.interest===p.specialty?'specialty':'',state.preferredLanguage&&p.languages.includes(state.preferredLanguage)?'language':'',state.preferredArea===p.area?'area':''].filter(Boolean).join(', ')} preference</p>`:''}<div class="mn-doctor-bottom"><small>Credentials not verified · Demo</small><button class="mn-primary" type="button" data-md-profile="${esc(p.id)}">View profile →</button></div></article>`).join('')||'<p class="mn-empty">No matching profiles. Try changing your filters.</p>';
   $$('[data-md-specialty]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mdSpecialty===state.specialty)));
  }
  function detail(p){
   activeProfile=p;
   const panel=$('[data-md-detail]');
   panel.innerHTML=`<div class="mn-profile-head"><div class="mn-doctor-avatar">${esc(p.initials)}</div><div><span class="mn-demo-label">FICTIONAL PROFILE</span><h2 tabindex="-1">${esc(p.name)}</h2><p>${esc(p.specialty)} · ${esc(areas[p.area]||p.area)}</p></div><button class="mn-secondary" type="button" data-md-hide-detail>Close profile ×</button></div><div class="mn-profile-columns"><div><h3>Illustrative services</h3><ul>${p.services.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p>${esc(p.description)}</p><h3>Visit information</h3><p>${esc(p.mode)} · ${esc(p.languages.join(' / '))} (example)</p></div><div><h3>Credentialing requirements</h3><ul><li>Professional license and identity verification</li><li>Applicable specialty certification and professional standing</li><li>Written quote, consent and follow-up arrangements</li></ul><p>Not verified for this sample profile. No real appointment can be booked.</p><button type="button" class="mn-primary" data-md-plan>Plan a sample consultation →</button></div></div>`;
   panel.hidden=false;panel.querySelector('h2').focus({preventScroll:true});panel.scrollIntoView({block:'start',behavior:'auto'});
  }
  for(const [key,attr] of Object.entries(fields)){
   const el=$('[data-md-'+attr+']');
   el[key==='query'?'oninput':'onchange']=e=>{state[key]=e.target.value;render();};
  }
  function click(d){
   if('mdSpecialty' in d){state.specialty=d.mdSpecialty;$('[data-md-filter-specialty]').value=state.specialty;render();return true;}
   if('mdReset' in d){for(const [key,attr] of Object.entries(fields)){state[key]=key==='sort'?'match':'';$('[data-md-'+attr+']').value=state[key];}render();$('[data-md-detail]').hidden=true;return true;}
   if(d.mdProfile){const p=profiles.find(x=>x.id===d.mdProfile);if(p)detail(p);return true;}
   if('mdHideDetail' in d){$('[data-md-detail]').hidden=true;if(activeProfile)$('[data-md-profile="'+activeProfile.id+'"]')?.focus();return true;}
   if('mdPlan' in d&&activeProfile){const p=activeProfile;close();openOffer({type:'clinic',key:'DEMO — '+p.name+' · '+p.specialty});return true;}
   return false;
  }
  render();return {click};
 }
 return {profiles,specialties,find,markup,mount};
})();