const GrowaServiceDetails = (function(){
 const storageKey='growa-service-quotes-v1';
 const definitions={
  package:{title:'A complete care and travel itinerary',intro:'Coordinate a medical consultation, lodging and airport pickup. Customize the number of travelers, rooms, nights and rides before requesting confirmation.',steps:['Choose travel dates and number of travelers.','Review consultation scope and lodging requirements.','Confirm each provider’s quote before booking.'],faq:[['Is treatment included?','Only the stated consultation or assessment is included in this example. Procedures, diagnostic studies and follow-up may need separate quotes.'],['Can I change the length of stay?','Yes. The estimate recalculates lodging nights; confirm actual room availability.'],['Is transportation shared?','The estimate uses the number of rides you select. Confirm vehicle capacity and accessibility.']]},
  clinic:{title:'Plan an initial medical consultation',intro:'Prepare for a discussion with a healthcare professional about your needs and appropriate next steps. The final fee depends on the provider and the services agreed.',steps:['Choose a preferred date.','Obtain an itemized consultation quote and verify professional credentials.','Confirm what is included, language support and follow-up.'],faq:[['Is this a confirmed appointment?','No. This listing is an example and the itinerary is a planning tool only.'],['How is the fee determined?','The provider must supply the consultation fee; tests or treatment may cost extra.'],['Should I share medical records here?','No. Discuss sensitive health information only with your chosen healthcare provider through an appropriate secure channel.']]},
  hotel:{title:'Make your stay work around your visit',intro:'Estimate accommodation for your planned dates. Choose nights and rooms, and confirm accessibility, taxes and other requirements with the property.',steps:['Choose arrival date, rooms and nights.','Review location and access requirements.','Confirm the final rate and cancellation policy.'],faq:[['Is the price per room?','The estimator treats the sample nightly rate as a room rate. Confirm occupancy and taxes with the property.'],['Can I stay with a companion?','Confirm room capacity and companion arrangements directly.'],['Is the room guaranteed?','No, the estimate does not confirm availability.']]},
  transfer:{title:'Plan a straightforward airport transfer',intro:'Estimate one-way private airport pickups between the airport and lodging. The listed rate is per ride; confirm capacity and any additional stops.',steps:['Specify the pickup date and number of rides.','Confirm pickup location, passenger and luggage capacity.','Arrange the final fare and meeting instructions with the operator.'],faq:[['Does the price include a return trip?','No. Select additional rides to estimate a return journey, then confirm the actual routes and fare.'],['What about mobility needs?','Ask the operator about vehicle access and assistance.'],['Can I book right now?','This is a planning estimate, not a dispatch or confirmed reservation.']]},
  tour:{title:'Discover Mazatlán at your own pace',intro:'Add an optional guided experience to your visit. Review the activity, number of travelers and preferred date before arranging the details.',steps:['Choose a date and number of participants.','Confirm duration, accessibility and meeting location.','Check conditions and coordinate the experience around your appointments.'],faq:[['Is the tour part of the package price?','The optional walk is priced separately in the base package estimate.'],['What is the activity duration?','Confirm the actual duration and itinerary with the operator.'],['Is it suitable after treatment?','Ask your medical provider whether the activity is appropriate for you.']]}
 };
 const specific={
  'package-0':{description:'A two-night sample itinerary centered on an initial radiology consultation, a coastal stay and airport pickup. Diagnostic imaging and contrast are not included in the base amount.',highlights:['Initial radiology consultation','Pacific Terrace lodging','Airport-to-hotel pickup','Optional Olas Altas waterfront walk']},
  'package-1':{description:'A three-night sample itinerary centered on an initial dental assessment, a historic-center stay and airport pickup. Dental procedures and follow-up are quoted separately.',highlights:['Initial dental assessment','Centro Courtyard lodging','Airport-to-hotel pickup','Optional Plazuela Machado heritage walk']},
  'clinic-0':{description:'Discuss oral health, assessment options and a written treatment plan. The initial visit is distinct from any subsequent dental procedure.',highlights:['Dental assessment','Discussion of oral health goals','Written treatment quote']},
  'clinic-1':{description:'Discuss vision and eye health with a suitable professional. Ask which examinations are included in the initial fee.',highlights:['Initial eye care visit','Vision and eye health discussion','Referral or follow-up as appropriate']},
  'clinic-2':{description:'An initial consultation for mobility, bone and joint concerns. Ask about examination scope and any separate diagnostic or rehabilitation charges.',highlights:['Initial musculoskeletal consultation','Discussion of mobility concerns','Evaluation and follow-up planning']},
  'stay-0':{description:'A sample Marina-area lodging option with an elevator and kitchenette. Confirm whether specific rooms suit your mobility needs.',highlights:['Marina district','Elevator','Kitchenette']},
  'stay-1':{description:'A sample stay in Centro featuring a courtyard and ground-floor rooms. Request room-level accessibility information before confirming.',highlights:['Historic center','Courtyard','Ground-floor rooms']},
  'stay-2':{description:'A sample coastal lodging option in the Golden Zone, with a terrace and step-free entrance listed in the example.',highlights:['Golden Zone','Terrace','Step-free entrance']},
  'tour-0':{description:'Explore the historic Olas Altas waterfront. Confirm walking distance, meeting point and weather conditions with the guide.',highlights:['Waterfront walk','Historic coast','Optional guided activity']},
  'tour-1':{description:'Explore the area around Plazuela Machado and the historic center. Confirm the route and accessibility with the guide.',highlights:['Historic square','Local architecture','Optional guided activity']},
  'airport-pickup':{description:'A one-way sample transfer from Mazatlán airport to your accommodation. Arrange the actual vehicle and meeting point with an independent operator.',highlights:['Private pickup','One-way ride','Airport to accommodation']}
 };
 function integer(value,min,max,fallback){const n=Number(value);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.trunc(n))):fallback}
 function defaults(offer){
  return {date:'',travelers:1,rooms:1,nights:offer.quote?.nights||1,rides:1,tour:false,providerFee:''};
 }
 function estimate(offer,raw={}){
  const v={...defaults(offer),...raw};
  const travelers=integer(v.travelers,1,20,1),rooms=integer(v.rooms,1,10,1),nights=integer(v.nights,1,30,1),rides=integer(v.rides,1,20,1);
  const items=[];
  const add=(label,quantity,rate)=>items.push({label,quantity,rate,amount:rate===null?null:Math.round(quantity*rate*100)/100});
  if(offer.type==='package'&&offer.quote){
   const q=offer.quote;
   add('Initial consultation',travelers,q.consultation);
   add('Lodging · '+rooms+' room(s) × '+nights+' night(s)',rooms*nights,q.nightly);
   add('Airport transfer',rides,q.transfer);
   if(v.tour)add(q.tourName,travelers,q.tour);
  }else if(offer.type==='hotel')add('Accommodation · '+rooms+' room(s) × '+nights+' night(s)',rooms*nights,offer.price);
  else if(offer.type==='transfer')add('Private transfer',rides,offer.price);
  else if(offer.type==='tour')add('Guided experience',travelers,offer.price);
  else if(offer.type==='clinic'){
   const rate=String(v.providerFee).trim()!==''&&Number.isFinite(Number(v.providerFee))&&Number(v.providerFee)>=0&&Number(v.providerFee)<=100000?Number(v.providerFee):null;
   add('Consultation · provider-supplied estimate',travelers,rate);
  }else add('Listed service',1,offer.price);
  const complete=items.every(i=>i.amount!==null);
  return {items,total:complete?Math.round(items.reduce((sum,i)=>sum+i.amount,0)*100)/100:null,values:{date:/^\d{4}-\d{2}-\d{2}$/.test(v.date)?v.date:'',travelers,rooms,nights,rides,tour:Boolean(v.tour),providerFee:offer.type==='clinic'?v.providerFee:''}};
 }
 function read(){try{const a=JSON.parse(localStorage.getItem(storageKey)||'[]');return Array.isArray(a)?a.filter(x=>x&&typeof x.id==='string'&&typeof x.offerId==='string').slice(0,50):[]}catch{return []}}
 function write(records){try{localStorage.setItem(storageKey,JSON.stringify(records.slice(0,50)));return true}catch{return false}}
 function save(offer,result){const entry={id:'Q-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),offerId:offer.id,name:offer.name,created:new Date().toISOString(),...result};return write([entry,...read()])?entry:null}
 function remove(id){return write(read().filter(x=>x.id!==id))}
 function download(offer,result,money){
  const lines=['GROWA | SERVICE ESTIMATE',offer.name,offer.specialty+' · '+offer.location+', Mazatlán','Planning estimate only — not a reservation or provider-confirmed quote.','Preferred date: '+(result.values.date||'Not selected'),''];
  for(const item of result.items)lines.push(item.label+' | '+item.quantity+' × '+(item.rate===null?'Pending quote':money(item.rate))+' | '+(item.amount===null?'Pending quote':money(item.amount)));
  lines.push('','Estimated total: '+(result.total===null?'Pending provider quote':money(result.total)+' USD'),'','Included: '+offer.includes,'Confirm separately: '+offer.extra,'','Confirm credentials where applicable, final scope, price, taxes, availability and cancellation terms directly with the provider. No payment or reservation has been made.');
  const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='growa-'+offer.id+'-estimate.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 let dialog,trigger,onClose=()=>{},closeSuppress=false;
 function close(suppress=false){if(dialog?.open){closeSuppress=suppress;dialog.close();}}
 function create(){
  if(dialog)return;
  dialog=document.createElement('dialog');dialog.id='service-detail-page';dialog.setAttribute('aria-labelledby','service-detail-title');document.body.append(dialog);
  dialog.addEventListener('close',()=>{const suppress=closeSuppress;closeSuppress=false;if(!suppress)onClose();if(trigger?.isConnected&&!document.querySelector('dialog[open]'))trigger.focus({preventScroll:true});});
 }
 function open(offer,options){
  if(!offer)return;
  create();if(dialog.open)close(true);
  const {esc,money,openOffer,photo,source,returnToServices,onSaved=()=>{},initial}=options;
  trigger=options.trigger||document.activeElement;onClose=returnToServices||(()=>{});
  const info=definitions[offer.type]||definitions.clinic, detail=specific[offer.id]||{description:offer.copy,highlights:offer.tags||[]};
  const localPhoto=photo||'/static/marketplace-clinic.webp';
  const value={...defaults(offer),...(initial||{})};
  const numeric=(key,label,min,max)=>'<label>'+label+'<input type="number" name="'+key+'" min="'+min+'" max="'+max+'" step="1" value="'+esc(value[key])+'" required></label>';
  dialog.innerHTML=`
  <div class="sd-top"><div class="sd-brand">growa<span>.</span></div><div class="sd-top-right"><span>SERVICES / ${esc(offer.specialty)}</span><a href="/static/trip-planner.html#offer-${esc(offer.id)}" target="_blank" rel="noopener">Open in new tab ↗</a><button type="button" class="sd-secondary" data-sd-close autofocus>Back ×</button></div></div>
  <main class="sd-page">
   <div class="sd-breadcrumb">Services <span> / </span> ${esc(offer.group)} <span> / </span> ${esc(offer.name)}</div>
   <section class="sd-hero"><div class="sd-hero-copy"><span class="sd-kicker">${esc(offer.location)} · MAZATLÁN, MEXICO</span><span class="sd-sample">SAMPLE SERVICE</span><h1 id="service-detail-title">${esc(offer.name)}</h1><p>${esc(detail.description)}</p><div class="sd-tags">${detail.highlights.map(x=>`<span>${esc(x)}</span>`).join('')}</div><div class="sd-hero-price"><span>Listed planning rate</span><strong>${offer.price===null?'Quote required':esc(money(offer.price))}</strong><small>${esc(offer.unit||'Confirm with provider')}</small></div></div><figure><img src="${esc(localPhoto)}" alt="${esc(offer.promo?.alt||'Illustrative service photograph')}" onerror="this.onerror=null;this.src='/static/marketplace-clinic.webp'"><figcaption>Illustrative photograph${source?' · <a href="'+esc(source)+'" target="_blank" rel="noopener">Image source</a>':''}</figcaption></figure></section>
   <nav class="sd-nav" aria-label="Service details"><button type="button" data-sd-jump="sd-overview">Overview</button><button type="button" data-sd-jump="sd-included">What is included</button><button type="button" data-sd-jump="sd-quote">Get an estimate</button><button type="button" data-sd-jump="sd-faq">FAQ</button></nav>
   <div class="sd-layout"><div class="sd-content">
    <section id="sd-overview"><span class="sd-kicker">SERVICE OVERVIEW</span><h2>${esc(info.title)}.</h2><p>${esc(info.intro)}</p><div class="sd-highlights">${detail.highlights.map((x,i)=>`<div><span>${String(i+1).padStart(2,'0')}</span><strong>${esc(x)}</strong></div>`).join('')}</div></section>
    <section id="sd-included"><span class="sd-kicker">TRANSPARENT SCOPE</span><h2>Know what you are paying for.</h2><div class="sd-scope"><div><h3>Included in the example</h3><p>${esc(offer.includes)}</p></div><div><h3>Confirm separately</h3><p>${esc(offer.extra)}</p></div></div></section>
    <section><span class="sd-kicker">HOW IT WORKS</span><h2>Plan in three steps.</h2><div class="sd-steps">${info.steps.map((x,i)=>`<div><span>0${i+1}</span><p>${esc(x)}</p></div>`).join('')}</div></section>
    <section id="sd-faq"><span class="sd-kicker">GOOD TO KNOW</span><h2>Frequently asked questions.</h2>${info.faq.map(([q,a])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>
   </div><aside class="sd-quote" id="sd-quote"><span class="sd-kicker">PERSONALIZE YOUR SERVICE</span><h2>Get an estimate.</h2><p>Adjust the details to calculate an indicative cost in USD.</p><form data-sd-form><label>Preferred date (optional)<input type="date" name="date" value="${esc(value.date)}"></label><div class="sd-input-grid">${['package','tour','clinic'].includes(offer.type)?numeric('travelers',offer.type==='clinic'?'Consultations':'Travelers',1,20):''}${['package','hotel'].includes(offer.type)?numeric('rooms','Rooms',1,10)+numeric('nights','Nights',1,30):''}${['package','transfer'].includes(offer.type)?numeric('rides','One-way rides',1,20):''}</div>${offer.type==='package'&&offer.quote?`<label class="sd-check"><input type="checkbox" name="tour" ${value.tour?'checked':''}>Include ${esc(offer.quote.tourName)} (${esc(money(offer.quote.tour))} per traveler)</label>`:''}${offer.type==='clinic'?`<label>Provider's quoted fee (USD, optional)<input name="providerFee" type="number" min="0" max="100000" step=".01" placeholder="Awaiting provider quote" value="${esc(value.providerFee)}"></label><p class="sd-fine">No medical fee has been verified. Enter an amount only if your provider has supplied it.</p>`:''}</form><div class="sd-breakdown" data-sd-breakdown></div><div class="sd-total"><span>Estimated total</span><strong data-sd-total>—</strong></div><p class="sd-fine">Not a confirmed quote. Taxes, additional treatment, service availability and other charges must be confirmed.</p><button type="button" class="sd-primary" data-sd-save>Save estimate</button><button type="button" class="sd-secondary" data-sd-download>Download estimate ↓</button><button type="button" class="sd-secondary" data-sd-plan>${esc(offer.action)} →</button><p class="sd-feedback" data-sd-status role="status" aria-live="polite"></p><p class="sd-fine">Estimates are stored only on this device. No payment, booking or request is sent to a provider. The planner opens separately with its existing workflow.</p></aside></div>
   <footer class="sd-footer"><span>growa. · Travel & care in Mazatlán</span><span>Sample planning service · Confirm directly with providers.</span></footer>
  </main>`;
  const $=q=>dialog.querySelector(q),form=$('[data-sd-form]');
  let result;
  function update(){
   const raw=Object.fromEntries(new FormData(form));raw.tour=form.elements.tour?.checked||false;
   result=estimate(offer,raw);
   $('[data-sd-breakdown]').innerHTML=result.items.map(i=>`<div><span>${esc(i.label)}<small>${i.quantity} × ${i.rate===null?'Pending':esc(money(i.rate))}</small></span><strong>${i.amount===null?'Quote needed':esc(money(i.amount))}</strong></div>`).join('');
   $('[data-sd-total]').textContent=result.total===null?'Quote needed':money(result.total);
   $('[data-sd-status]').textContent='';
  }
  form.oninput=update;form.onchange=update;form.onsubmit=e=>{e.preventDefault();update();};
  dialog.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;const d=b.dataset;
   if('sdClose' in d){close();return;}
   if(d.sdJump){$('#'+d.sdJump)?.scrollIntoView({block:'start',behavior:'auto'});return;}
   if('sdPlan' in d){close(true);if(options.beforePlan)options.beforePlan();openOffer(offer);return;}
   if('sdSave' in d||'sdDownload' in d){
    if(!form.reportValidity())return;
    update();
    if('sdSave' in d){const saved=save(offer,result);$('[data-sd-status]').textContent=saved?'Estimate '+saved.id+' saved on this device.':'Unable to save on this device. You can still download the estimate.';if(saved)onSaved();}
    else{download(offer,result,money);$('[data-sd-status]').textContent='Estimate downloaded. No request was sent.';}
   }
  };
  update();dialog.showModal();dialog.scrollTop=0;
 }
 function quoteList(offers,esc,money){
  const byId=new Map(offers.map(o=>[o.id,o]));
  return read().filter(q=>byId.has(q.offerId)).map(q=>`<article class="saved-estimate"><div><strong>${esc(q.name||byId.get(q.offerId).name)}</strong><small>${esc(q.id)} · ${esc((q.created||'').slice(0,10))}</small></div><strong>${q.total===null?'Quote needed':esc(money(q.total))}</strong><div><button type="button" class="secondary" data-market-saved="${esc(q.id)}">Open</button><button type="button" class="secondary" data-market-remove-quote="${esc(q.id)}">Remove</button></div></article>`).join('')||'<p class="saved-estimate-empty">No saved estimates yet. Open a service and select Save estimate.</p>';
 }
 return {open,close,estimate,defaults,read,remove,quoteList};
})();