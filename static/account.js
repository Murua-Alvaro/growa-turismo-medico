(function(){
 const $=id=>document.getElementById(id);
 function safeReturn(raw){
  try{const u=new URL(raw||'/',location.origin);if(u.origin!==location.origin||u.username||u.password)return '/';
   const path=u.pathname.replace(/\/$/,'')||'/';
   const allowed=['/','/partners','/partners/review','/services','/marketplace','/static/trip-planner.html','/marketplace/local','/hospitality','/explorar','/planificar','/comunidad','/itinerarios','/aliados','/mazatlan','/odontologia','/static/index.html','/static/explorar.html','/static/mazatlan.html','/static/dental.html','/static/marketplace-local.html'];
   if(path!=='/comunidad/mazatlan'&&path!=='/static/medical-travel/app.html'&&!allowed.includes(path)&&!path.startsWith('/mazatlan/')&&!path.startsWith('/odontologia/'))return '/';
   const inherited=path==='/static/trip-planner.html'&&!u.hash&&/^#(?:home|services(?:-(?:medical|transportation|tourism|accommodation))?|marketplace(?:-services)?|how-it-works|discover-mazatlan|offer-(?:(?:package|clinic|stay|tour)-\d+|airport-pickup)|trip-[a-z-]+)$/.test(location.hash)?location.hash:'';
   return u.pathname+u.search+(u.hash||inherited);
  }catch{return '/'}
 }
 const returnTo=safeReturn(new URLSearchParams(location.search).get('return'));
 const mode=location.pathname.replace(/\/$/,'')==='/register'?'register':'login';
 const partnerMode=returnTo.startsWith('/partners');
 const linkMode=kind=>'/'+kind+'?return='+encodeURIComponent(returnTo);
 const csrf=()=>{const part=document.cookie.match(/(?:^|; )growa_market_csrf=([^;]*)/);return part?decodeURIComponent(part[1]):''};
 async function api(path,method='GET',body){
  const headers={'Accept':'application/json'};
  if(method!=='GET'){headers['x-csrf-token']=csrf();if(body!==undefined)headers['Content-Type']='application/json'}
  const response=await fetch('/api/marketplace'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',cache:'no-store'});
  let data={};try{data=await response.json()}catch{}
  if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Unable to complete this request. Please try again.');
  return data;
 }
 document.querySelectorAll('[data-return]').forEach(a=>a.href=returnTo);
 document.querySelectorAll('[data-mode]').forEach(a=>{a.href=linkMode(a.dataset.mode);if(a.closest('.auth-tabs')&&a.dataset.mode===mode)a.setAttribute('aria-current','page')});
 if(mode==='register'){
  document.title='Create account · Growa';$('auth-heading').textContent='Your journey starts here.';$('auth-description').textContent='Create your Growa account securely with Google. One account to explore our marketplace and join the community.';$('legacy-panel').hidden=true;$('switch-text').textContent='Already have an account?';$('switch-link').textContent='Sign in →';$('switch-link').href=linkMode('login');$('header-account-link').textContent='Sign in ↗';$('header-account-link').href=linkMode('login');
 }
 if(partnerMode){$('auth-heading').textContent='Grow your business with Growa.';$('auth-description').textContent='Continue with Google to register your business or open your private provider workspace.';$('legacy-panel').hidden=true;}
 let library=null,revision=0,busy=false,challengeTimer=null;
 function googleLibrary(){
  if(!library)library=new Promise((resolve,reject)=>{
   if(window.google?.accounts?.id){resolve(window.google.accounts.id);return}
   const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{if(window.google?.accounts?.id)resolve(window.google.accounts.id);else{script.remove();reject(new Error('Google sign-in did not load.'))}};script.onerror=()=>{script.remove();reject(new Error('Google sign-in could not load. Check your connection.'))};document.head.append(script);
  }).catch(error=>{library=null;throw error});
  return library;
 }
 function status(message,retry=false){$('google-status').textContent=message;$('google-retry').hidden=!retry}
 function finish(){clearTimeout(challengeTimer);revision++;location.replace(returnTo)}
 function showMember(account,google){
  $('owner-switch').hidden=!account.owner;
  clearTimeout(challengeTimer);revision++;$('guest-panel').hidden=true;$('member-panel').hidden=false;
  const name=account.name||'Traveler';$('member-name').textContent=name;$('member-greeting').textContent='Welcome, '+name+'. Continue to your Growa workspace.';$('member-avatar').textContent=Array.from(name.trim())[0]?.toUpperCase()||'G';$('member-google').textContent=google.linked?'Google account connected · Identity verified at sign-in':'Growa account · Existing sign-in';
  document.title='Your account · Growa';$('header-account-link').textContent='Back to Growa ↗';$('header-account-link').href=returnTo;
 }
 async function setupGoogle(){
  if(busy)return;
  const current=++revision;clearTimeout(challengeTimer);status('');$('google-button').textContent='Loading secure Google sign-in…';
  try{
   const config=await api('/google/status');if(current!==revision)return;
   if(!config.configured)throw new Error('Google sign-in is not configured yet. Please try again later.');
   const gis=await googleLibrary();if(current!==revision)return;
   const challenge=await api('/google/challenge','POST',{mode:'signin'});if(current!==revision)return;
   gis.initialize({client_id:challenge.client_id,nonce:challenge.nonce,auto_select:false,ux_mode:'popup',callback:async response=>{
    if(busy||current!==revision)return;busy=true;clearTimeout(challengeTimer);status('Verifying your Google account…');
    try{if(!response?.credential)throw new Error('Google did not return a sign-in credential.');await api('/google/session','POST',{credential:response.credential});finish()}
    catch(error){status(error.message,true);$('google-button').replaceChildren()}finally{busy=false}
   }});
   const target=$('google-button');target.replaceChildren();gis.renderButton(target,{theme:'outline',size:'large',text:mode==='register'?'signup_with':'signin_with',shape:'rectangular',width:Math.floor(Math.min(400,target.clientWidth||320)),locale:'en'});
   challengeTimer=setTimeout(()=>{if(current===revision&&!busy){revision++;target.replaceChildren();status('Your secure sign-in session expired. Reload to continue.',true)}},Math.max(1,challenge.expires_in-2)*1000);
  }catch(error){if(current===revision){$('google-button').replaceChildren();status(error.message,true)}}
 }
 $('google-retry').onclick=setupGoogle;
 $('password-toggle').onclick=()=>{const input=$('legacy-form').elements.password;const reveal=input.type==='password';input.type=reveal?'text':'password';$('password-toggle').textContent=reveal?'Hide':'Show';$('password-toggle').setAttribute('aria-label',reveal?'Hide password':'Show password')};
 $('legacy-form').onsubmit=async e=>{e.preventDefault();if(busy||mode==='register'||partnerMode)return;busy=true;const form=e.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;$('legacy-status').textContent='Signing in…';try{await api('/login','POST',Object.fromEntries(new FormData(form)));form.reset();finish()}catch(error){$('legacy-status').textContent=error.message}finally{busy=false;button.disabled=false}};
 $('logout').onclick=async()=>{const b=$('logout');b.disabled=true;$('member-status').textContent='Signing out…';try{await api('/logout','POST');window.google?.accounts?.id?.disableAutoSelect();location.replace(linkMode('login'))}catch(error){$('member-status').textContent=error.message;b.disabled=false}};
 async function init(){try{const result=await api('/session');if(result.account){if(partnerMode){const profile=await api('/google/status');if(!profile.linked){showMember(result.account,profile);return}}if(['/login','/register'].includes(location.pathname.replace(/\/$/,''))){finish();return}const google=await api('/google/status').catch(()=>({linked:false}));showMember(result.account,google);return}}catch{}await setupGoogle()}
 init();
})();
