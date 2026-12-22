(() => {
  'use strict';

  const main = document.querySelector('#local-main');
  const auth = document.querySelector('#market-auth');
  const authForm = auth.querySelector('form');
  const sessionNav = document.querySelector('.session-nav');
  const googleArea = auth.querySelector('.auth-google');
  const googleButton = googleArea.querySelector('.auth-google-button');
  const googleNote = googleArea.querySelector('.auth-google-note');
  const googleMessage = googleArea.querySelector('.auth-google-status');
  const page = '/marketplace/local';
  const directoryLink = '/static/trip-planner.html#marketplace-services';
  const apiBase = '/api/marketplace';
  const params = new URLSearchParams(location.search);
  const businessId = params.get('business') || '';
  const threadId = params.get('thread') || '';
  const view = params.get('view') || (businessId ? 'business' : 'forum');
  const access = params.get('access');
  const offset = /^\d{1,5}$/.test(params.get('offset') || '') ? Number(params.get('offset')) : 0;
  const activation = view === 'editor' && new URLSearchParams(location.hash.slice(1)).get('activate');
  const zones = { 'zona-dorada': 'Zona Dorada', centro: 'Centro', cerritos: 'Cerritos', reforma: 'Reforma' };
  const kinds = { restaurants: 'Restaurante', cafes: 'Café', bars: 'Bar', lodging: 'Hospedaje',
    medical: 'Clínica u hospital', diagnostics: 'Diagnóstico', dental: 'Odontología',
    pharmacies: 'Farmacia', rehab: 'Rehabilitación y suministros' };
  const translations = { pending: 'En revisión', approved: 'Aprobado', declined: 'No aprobado' };
  let account;
  let google = { configured: false, linked: false };
  let googleLibrary;
  let googleChallenge;
  let pendingGoogleChallenge;
  let authRevision = 0;
  let directoryRequest;
  let revision = 0;
  let editorSetup = activation || '';
  if (activation) history.replaceState(null, '', location.pathname + location.search);

  function esc(text) {
    return String(text ?? '').replace(/[&<>"']/g, character =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function link(search = {}) {
    const query = new URLSearchParams(search).toString();
    return page + (query ? '?' + query : '');
  }

  async function api(path, method = 'GET', body) {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      const cookie = document.cookie.split('; ').find(item => item.startsWith('growa_market_csrf='));
      if (cookie) headers['x-csrf-token'] = decodeURIComponent(cookie.split('=')[1]);
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(apiBase + path, {
      method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = result?.detail;
      const message = typeof detail === 'string' ? detail :
        (response.status === 422 ? 'Check the form fields and try again.' : 'This request could not be completed.');
      throw new Error(message);
    }
    return result;
  }

  function day(value) {
    const date = new Date(value.length === 10 ? value + 'T12:00:00Z' : value);
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mazatlan' }).format(date);
  }

  function sideNav() {
    const current = view === 'forum' || view === 'news' || view === 'owner' ? link(view === 'forum' ? {} : { view }) : '';
    document.querySelectorAll('.site-nav a').forEach(anchor => {
      if (anchor.getAttribute('href') === current) anchor.setAttribute('aria-current', 'page');
    });
    sessionNav.innerHTML = account
      ? (account.editor ? '<a class="text-button" href="' + link({ view: 'editor' }) + '">Editor</a>' : '') +
        (google.configured && !google.linked ? '<button type="button" class="outline link-google" data-auth="link">Conectar Google</button>' : '') +
        '<a class="session-name" href="/account">Mi espacio</a><button type="button" class="outline" data-action="logout">Cerrar sesión</button>'
      : '<button type="button" class="outline" data-auth="register">Crear cuenta</button><button type="button" class="primary" data-auth="login">Iniciar sesión</button>';
  }

  async function refreshGoogle() {
    google = await api('/google/status').catch(() => ({ configured: false, linked: false }));
  }

  function loadGoogle() {
    if (!googleLibrary) {
      googleLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.onload = () => {
          const identity = window.google?.accounts?.id;
          if (identity) resolve(identity);
          else {
            googleLibrary = null;
            script.remove();
            reject(new Error('Google sign-in could not load.'));
          }
        };
        script.onerror = () => {
          googleLibrary = null;
          script.remove();
          reject(new Error('Google sign-in could not load.'));
        };
        document.head.append(script);
      });
    }
    return googleLibrary;
  }

  async function receiveGoogle(response) {
    const linking = authForm.dataset.form === 'link';
    googleChallenge = null;
    try {
      account = await api('/google/session', 'POST', { credential: response.credential });
      await refreshGoogle();
      auth.close();
      sideNav();
      await render(linking ? 'Google connected to your Growa account.' : '');
    } catch (error) {
      googleMessage.textContent = error.message;
      googleButton.querySelector('iframe')?.remove();
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'outline';
      retry.textContent = auth.lang === 'es' ? 'Intentar otra vez' : 'Try again';
      retry.addEventListener('click', () => showAuth(authForm.dataset.form));
      googleButton.replaceChildren(retry);
    }
  }

  async function showGoogle(mode, spanish, version) {
    const linking = mode === 'link';
    const linkingNote = spanish ? 'Conecta Google con tu cuenta actual de Growa.' : 'Connect Google to your current Growa account.';
    const signupNote = spanish ? 'Al registrarte con Google, tu nombre de pila aparecerá en tus publicaciones.' :
      'If you join with Google, your first name appears on your public posts.';
    googleArea.hidden = !google.configured;
    googleButton.replaceChildren();
    googleNote.textContent = linking ? linkingNote : signupNote;
    googleMessage.textContent = '';
    if (!google.configured) return;
    try {
      const gis = await loadGoogle();
      if (version !== authRevision || !auth.open) return;
      const kind = linking ? 'link' : 'signin';
      if (!googleChallenge || googleChallenge.kind !== kind || googleChallenge.expires <= Date.now()) {
        if (!pendingGoogleChallenge || pendingGoogleChallenge.kind !== kind) {
          pendingGoogleChallenge = {
            kind, promise: api('/google/challenge', 'POST', { mode: kind })
          };
        }
        const pending = pendingGoogleChallenge;
        const challenge = await pending.promise.finally(() => {
          if (pendingGoogleChallenge === pending) pendingGoogleChallenge = null;
        });
        if (version !== authRevision || !auth.open) return;
        gis.initialize({ client_id: challenge.client_id, nonce: challenge.nonce,
          callback: receiveGoogle, auto_select: false, ux_mode: 'popup' });
        googleChallenge = { kind, expires: Date.now() + (challenge.expires_in - 5) * 1000 };
      }
      gis.renderButton(googleButton, { theme: 'outline', size: 'large', text: 'continue_with',
        shape: 'rectangular', width: Math.min(googleButton.clientWidth || 320, 400),
        locale: spanish ? 'es' : 'en' });
    } catch (error) {
      if (version === authRevision) googleMessage.textContent = error.message;
    }
  }

  function showAuth(mode) {
    const register = mode === 'register';
    const linking = mode === 'link';
    const spanish = document.documentElement.lang.startsWith('es');
    auth.lang = spanish ? 'es' : 'en';
    authForm.reset();
    authForm.dataset.form = mode;
    const title = linking ? (spanish ? 'Conecta Google' : 'Connect Google') :
      register ? (spanish ? 'Crea una cuenta' : 'Create an account') : (spanish ? 'Entra a Growa' : 'Sign in to Growa');
    authForm.querySelector('h2').textContent = title;
    authForm.querySelector('.auth-fields').innerHTML = linking ? '' :
      (register ? '<label>' + (spanish ? 'Nombre público' : 'Public name') +
        '<input name="name" required minlength="2" maxlength="45" autocomplete="nickname"></label>' : '') +
      '<label>' + (register ? (spanish ? 'Usuario' : 'Username') : (spanish ? 'Usuario o correo de editor' : 'Username or editor email')) +
      '<input name="username" required minlength="3" maxlength="' + (register ? '24" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{2,23}' : '180') +
      '" autocapitalize="none" autocomplete="username"></label>' +
      '<label>' + (spanish ? 'Contraseña' : 'Password') + '<input name="password" type="password" required maxlength="200" ' +
      (register ? 'minlength="12" autocomplete="new-password"></label><p class="meta">' +
        (spanish ? 'Usa al menos 12 caracteres.' : 'Use at least 12 characters.') + '</p>' :
        'autocomplete="current-password"></label>');
    authForm.querySelector('.auth-submit').textContent = title;
    authForm.querySelector('.auth-submit').hidden = linking;
    const toggle = authForm.querySelector('.auth-toggle');
    toggle.hidden = linking;
    toggle.dataset.auth = register ? 'login' : 'register';
    toggle.textContent = register ? (spanish ? 'Ya tengo cuenta' : 'I already have an account') :
      (spanish ? 'Crear una cuenta' : 'Create an account');
    setFeedback(authForm, '');
    if (!auth.open) auth.showModal();
    if (!google.configured) authForm.querySelector('input')?.focus();
    void showGoogle(mode, spanish, ++authRevision);
  }

  function loginPrompt(text, spanish = false) {
    return '<p class="copy">' + esc(text) + '</p><div class="actions"><button class="primary" type="button" data-auth="login">' +
      (spanish ? 'Iniciar sesión' : 'Sign in') + '</button><button class="outline" type="button" data-auth="register">' +
      (spanish ? 'Crear una cuenta' : 'Create an account') + '</button></div>';
  }

  function heading(title, description = '') {
    return '<header class="page-head"><h1>' + esc(title) + '</h1>' +
      (description ? '<p class="section-lead">' + esc(description) + '</p>' : '') + '</header>';
  }

  function welcome(title, description) {
    return '<header class="welcome"><div class="welcome-copy"><h1>' + esc(title) +
      '</h1><p>' + esc(description) + '</p></div><img class="welcome-image" src="/static/mazatlan-plazuela-machado.webp" alt="Plazuela Machado en el centro histórico de Mazatlán" width="960" height="640"></header>';
  }

  function notice(text) {
    return '<p class="notice">' + esc(text) + '</p>';
  }

  function setFeedback(container, message, error = false) {
    const element = container.querySelector(':scope > .form-status');
    element.textContent = message;
    element.classList.toggle('error', error);
  }

  function status() {
    return '<p class="form-status" role="status"></p>';
  }

  function input(label, name) {
    return '<label>' + label + '<input name="' + name + '" required minlength="4" maxlength="120"></label>';
  }

  function textarea(label, name = 'body', value = '', max = 2400, optional = false) {
    return '<label>' + label + '<textarea name="' + name + '" maxlength="' + max + '"' +
      (optional ? '' : ' required minlength="4"') + '>' + esc(value) + '</textarea></label>';
  }

  function button(text, cls = 'primary') {
    return '<button type="submit" class="' + cls + '">' + esc(text) + '</button>';
  }

  function composer(form, title, label, submit, hint = '') {
    return '<form class="form panel" data-form="' + form + '"' + (form === 'thread' ? ' id="nueva-conversacion"' : '') + '><h2>' + title + '</h2>' +
      (hint ? '<p class="meta">' + esc(hint) + '</p>' : '') + input('Título', 'title') + textarea(label) +
      button(submit) + status() + '</form>';
  }

  function pager(next, search, label) {
    const previous = offset > 0 ? '<a class="outline" href="' + link({ ...search, offset: Math.max(0, offset - (threadId ? 30 : 20)) }) + '">Página anterior</a>' : '';
    const advance = next !== null ? '<a class="outline" href="' + link({ ...search, offset: next }) + '">' + label + '</a>' : '';
    return previous || advance ? '<nav class="actions" aria-label="Paginación">' + previous + advance + '</nav>' : '';
  }

  function moderation(action, id) {
    return account?.editor ? '<button type="button" class="text-button" data-action="' + action +
      '" data-id="' + esc(id) + '">Ocultar publicación</button>' : '';
  }

  function postCard(post, href, summary = false) {
    const title = href ? '<a href="' + href + '">' + esc(post.title) + '</a>' : esc(post.title);
    const body = summary && post.body.length > 270 ? post.body.slice(0, 270) + '…' : post.body;
    const id = view === 'news' ? ' id="noticia-' + esc(post.id) + '"' : '';
    return '<article class="card"' + id + '>' + (title ? '<h3>' + title + '</h3>' : '') +
      '<p class="meta">' + esc(post.author) + ' · ' + day(post.created_at) + '</p>' +
      '<p class="copy">' + esc(body) + '</p>' + moderation('hide-post', post.id) + '</article>';
  }

  async function feed() {
    const news = view === 'news';
    const { items, next_offset } = await api('/feed?kind=' + (news ? 'news' : 'forum') + '&offset=' + offset);
    const lead = news
      ? welcome('Noticias de Mazatlán', 'Novedades e información de viaje del equipo de Growa.')
      : welcome('Foro de viajeros', 'Comparte experiencias sobre hospedaje, transporte y servicios en Mazatlán.');
    const articles = items.map(item => postCard(item, news ? '' : link({ thread: item.id }), !news)).join('');
    const content = '<section class="stack"><h2>' + (news ? 'Últimas noticias' : 'Conversaciones recientes') + '</h2>' +
      (articles || notice(news ? 'Todavía no hay noticias.' : 'Todavía no hay conversaciones. Inicia la primera.')) +
      pager(next_offset, news ? { view: 'news' } : {}, news ? 'Más noticias' : 'Más conversaciones') + '</section>';
    if (news && !account?.editor) return lead + content;
    const form = news ? composer('news', 'Publicar una noticia', 'Noticia', 'Publicar noticia') :
      account ? composer('thread', 'Iniciar una conversación', 'Mensaje', 'Publicar conversación',
        'Tu comentario será visible en el foro. Mantén tus datos personales y médicos en privado.') :
        '<aside class="panel"><h2>Únete a la conversación</h2>' + loginPrompt('Inicia sesión para abrir una conversación o responder.', true) + '</aside>';
    return lead + '<div class="columns">' + content + form + '</div>';
  }

  async function thread() {
    const result = await api('/threads/' + encodeURIComponent(threadId) + '?offset=' + offset);
    const { thread, replies, next_offset } = result;
    const content = '<section class="stack" aria-label="Conversación"><article class="panel"><h2>' + esc(thread.title) +
      '</h2><p class="meta">' + esc(thread.author) + ' · ' + day(thread.created_at) + '</p><p class="copy">' +
      esc(thread.body) + '</p>' + moderation('hide-post', thread.id) + '</article><h2>Respuestas</h2>' +
      (replies.map(item => postCard(item, '')).join('') || notice('Sé la primera persona en responder.')) +
      pager(next_offset, { thread: threadId }, 'Más respuestas') + '</section>';
    const form = account ? '<form class="form panel" data-form="reply"><h2>Escribe una respuesta</h2>' +
      '<p class="meta">Tu respuesta será visible en el foro.</p>' + textarea('Respuesta') + button('Publicar respuesta') + status() + '</form>' :
      '<aside class="panel"><h2>Únete a la conversación</h2>' + loginPrompt('Inicia sesión para responder.', true) + '</aside>';
    return '<header class="page-head"><a class="back" href="' + page + '">Volver al foro</a><h1>Conversación</h1></header>' +
      '<div class="columns">' + content + form + '</div>';
  }

  function stars(score) {
    return '<span class="stars" aria-hidden="true">☆☆☆☆☆<span style="width:' + (score * 20) +
      '%">★★★★★</span></span>';
  }

  function reviewComposer(mine) {
    const options = Array.from({ length: 6 }, (_, score) =>
      '<label class="star-option' + (score === 0 ? ' zero' : '') + '"><input type="radio" name="score" value="' +
      score + '" aria-label="' + score + (score === 1 ? ' estrella' : ' estrellas') + '" required' +
      (mine?.score === score ? ' checked' : '') + '><span aria-hidden="true">' + (score ? '★' : '0') +
      '</span></label>').join('');
    return '<form class="form panel" data-form="review"><h2>' + (mine ? 'Editar reseña' : 'Escribir reseña') +
      '</h2><fieldset class="rating-field"><legend>Tu calificación (0–5)</legend><div class="rating-options">' +
      options + '</div></fieldset>' + textarea('Tu experiencia (opcional)', 'body', mine?.body, 1400, true) +
      '<p class="meta">Tu nombre y reseña serán visibles en la ficha.</p>' + button(mine ? 'Guardar reseña' : 'Publicar reseña') + status() + '</form>';
  }

  function promotionCard(row, managing = false) {
    return '<article class="card"><h3>' + esc(row.title) + '</h3><p class="copy">' + esc(row.body) +
      '</p><p class="meta">' + day(row.starts_on) + ' – ' + day(row.ends_on) + '</p>' +
      (managing ? '<div class="actions"><button class="outline" type="button" data-action="promotion" data-id="' +
        esc(row.id) + '" data-enabled="' + !row.enabled + '">' + (row.enabled ? 'Pausar' : 'Reactivar') +
        '</button></div>' : '') + '</article>';
  }

  async function localBusiness() {
    const data = await api('/businesses/' + encodeURIComponent(businessId) + '?offset=' + offset);
    const { rating, reviews, my_review, promotions, next_offset } = data;
    const count = rating.count;
    const label = count ? rating.score.toFixed(1) + ' / 5' : 'Aún sin calificaciones';
    const summary = '<div class="score">' + stars(rating.score ?? 0) + '<span>' + label + '</span>' +
      (count ? '<span class="meta">(' + count + (count === 1 ? ' reseña)' : ' reseñas)') + '</span>' : '') + '</div>';
    const hero = '<header class="page-head"><a class="back" href="' + directoryLink +
      '">Volver al directorio</a><span class="business-type">' + esc(kinds[data.category] + ' · ' + zones[data.zone]) +
      '</span><h1>' + esc(data.name) + '</h1><p class="section-lead">' + esc(data.address) + '</p>' + summary +
      '<div class="detail-links"><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&amp;destination=' +
      data.latitude + ',' + data.longitude + '">Cómo llegar</a><a href="https://www.inegi.org.mx/app/mapa/denue/default.aspx?id=' +
      esc(data.id) + '" target="_blank" rel="noopener">Ficha DENUE</a><a href="' + link({ view: 'owner', business: data.id }) +
      '">Reclamar esta ficha</a></div></header>';
    const content = '<section class="stack"><h2>Reseñas</h2>' + (reviews.map(item =>
      '<article class="card"><h3>' + esc(item.author) + '</h3><p class="meta">' + stars(item.score) + ' ' +
      item.score + ' / 5 · ' + day(item.updated_at) + '</p>' + (item.body ? '<p class="copy">' + esc(item.body) + '</p>' : '') +
      moderation('hide-review', item.moderation_id) + '</article>').join('') || notice('Aún no se han publicado reseñas.')) +
      pager(next_offset, { business: data.id }, 'Más reseñas') + '</section>';
    const published = promotions.map(item => promotionCard(item)).join('');
    const deals = '<section class="stack"><h2>Ofertas y promociones</h2>' +
      (published || notice('Este negocio no tiene promociones activas.')) + '</section>';
    const form = account ? reviewComposer(my_review) :
      '<aside class="panel"><h2>Comparte tu experiencia</h2>' + loginPrompt('Inicia sesión para calificar este negocio y escribir una reseña.', true) + '</aside>';
    return hero + '<div class="columns"><div class="stack">' + content + deals + '</div>' + form + '</div>';
  }

  function claimForm(business) {
    return '<form class="form panel" data-form="claim"><h2>' + esc(business.name) + '</h2><p class="meta">' +
      esc(business.address) + '</p><label>Correo o teléfono del negocio<input name="contact" required minlength="5" maxlength="160"></label>' +
      textarea('Cómo podemos comprobar que representas al negocio', 'proof', '', 800) +
      '<p class="meta">Growa revisará esta información antes de activar la ficha. Tus datos de contacto quedan en la solicitud.</p>' +
      button('Enviar solicitud') + status() + '</form>';
  }

  function ownerFind() {
    return '<section class="panel stack"><h2>Reclamar una ficha</h2><label class="search-box">Busca el nombre de tu negocio' +
      '<input type="search" maxlength="100" id="owner-find" placeholder="Nombre del establecimiento" autocomplete="off"></label>' +
      '<p class="form-status" id="owner-search-status" role="status"></p><ul class="search-results" hidden></ul></section>';
  }

  function promotionForm(owned) {
    const options = owned.map(row => '<option value="' + esc(row.id) + '">' + esc(row.name) + '</option>').join('');
    return '<form class="form panel" data-form="promotion"><h2>Publicar una promoción</h2><label>Negocio<select name="business">' +
      options + '</select></label>' + input('Título', 'title') + textarea('Oferta y condiciones') +
      '<div class="dates"><label>Desde<input type="date" name="starts_on" required></label>' +
      '<label>Hasta<input type="date" name="ends_on" required></label></div>' +
      button('Publicar oferta') + status() + '</form>';
  }

  async function ownerPortal() {
    const lead = heading('Portal de negocios', 'Reclama tu ficha del directorio y publica ofertas para los viajeros de Growa.');
    if (!account) return '<div lang="es">' + lead + '<section class="panel"><h2>Entra a tu cuenta</h2>' +
      loginPrompt('Inicia sesión o crea una cuenta para solicitar acceso a tu negocio.', true) + '</section></div>';
    const data = await api('/owner');
    const claim = data.claims.find(item => item.business.id === businessId);
    const claims = data.claims.map(item => '<article class="card"><h3>' + esc(item.business.name) + '</h3><p class="meta">' +
      esc(translations[item.state]) + (item.state === 'declined' ? ' · <a href="' + link({ view: 'owner', business: item.business.id }) +
      '">Enviar una nueva solicitud</a>' : '') + '</p></article>').join('');
    const claimPanel = businessId && (!claim || claim.state === 'declined')
      ? claimForm(await api('/businesses/' + encodeURIComponent(businessId))) : ownerFind();
    const content = claimPanel + '<section class="stack"><h2>Solicitudes</h2>' + (claims || notice('Todavía no tienes solicitudes.')) +
      '</section><section class="stack"><h2>Tus promociones</h2>' +
      (data.promotions.map(row => promotionCard(row, true)).join('') || notice('Todavía no has publicado promociones.')) + '</section>';
    const side = data.businesses.length ? promotionForm(data.businesses) :
      '<aside class="panel tinted"><h2>Publica ofertas</h2><p class="copy">Las promociones estarán disponibles al aprobar una de tus fichas.</p></aside>';
    return '<div lang="es">' + lead + '<div class="columns"><div class="stack">' + content + '</div>' + side + '</div></div>';
  }

  async function editorPortal() {
    const lead = heading('Edición del Marketplace', 'Verifica fichas de negocios y publica noticias de Mazatlán.');
    if (editorSetup && !account?.editor) return '<div lang="es">' + lead +
      '<form class="form panel" data-form="activate"><h2>Activa tu cuenta editorial</h2><label>Tu contraseña nueva' +
      '<input type="password" name="password" minlength="12" maxlength="200" required autocomplete="new-password"></label>' +
      '<p class="meta">Usa al menos 12 caracteres.</p>' + button('Activar cuenta') + status() + '</form></div>';
    if (!account) return '<div lang="es">' + lead + '<section class="panel"><h2>Acceso editorial</h2>' +
      '<button class="primary" type="button" data-auth="login">Iniciar sesión</button></section></div>';
    if (!account.editor) return '<div lang="es">' + lead + notice('El acceso está disponible para la cuenta editorial de Growa.') + '</div>';
    const claims = await api('/editor/claims');
    const requests = claims.map(row => '<article class="card"><h3>' + esc(row.business.name) + '</h3>' +
      '<p class="meta">' + esc(row.business.address) + '</p><p class="meta">' + esc(row.name + ' · ' + row.contact) +
      '</p><p class="copy">' + esc(row.proof) + '</p><div class="actions">' + ['approved', 'declined'].map(state =>
        '<button type="button" data-action="claim-decision" data-business="' + esc(row.business.id) +
        '" data-id="' + esc(row.account_id) + '" data-state="' + state + '" class="' + (state === 'approved' ? 'primary' : 'outline') +
        '">' + (state === 'approved' ? 'Aprobar ficha' : 'Rechazar') + '</button>').join('') + '</div>' + status() + '</article>').join('');
    return '<div lang="es">' + lead + '<div class="columns"><section class="stack"><h2>Solicitudes pendientes</h2>' +
      (requests || notice('No hay solicitudes pendientes.')) + '</section><form class="form panel" data-form="news">' +
      '<h2>Publicar noticia</h2>' + input('Título', 'title') + textarea('Noticia') + button('Publicar noticia') +
      status() + '</form></div></div>';
  }

  async function render(message = '') {
    const version = ++revision;
    main.setAttribute('aria-busy', 'true');
    const screens = { business: localBusiness, owner: ownerPortal, editor: editorPortal,
      news: feed, forum: threadId ? thread : feed };
    try {
      const html = await (screens[view] || feed)();
      if (version !== revision) return;
      main.innerHTML = (message ? '<p class="notice" role="status">' + esc(message) + '</p>' : '') + html;
      const pageTitle = main.querySelector('h1')?.textContent;
      if (pageTitle) document.title = pageTitle + ' · Growa';
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    } catch (error) {
      if (version !== revision) return;
      main.innerHTML = heading('Growa Marketplace') + notice(error.message) +
        '<p class="actions"><a class="outline" href="' + page + '">Volver al foro</a></p>';
    } finally {
      if (version === revision) main.setAttribute('aria-busy', 'false');
    }
  }

  async function submit(event) {
    const form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    const button = event.submitter || form.querySelector('button[type="submit"]');
    button.disabled = true;
    setFeedback(form, '');
    const data = Object.fromEntries(new FormData(form));
    const name = form.dataset.form;
    try {
      switch (name) {
        case 'register':
        case 'login':
          account = await api('/' + name, 'POST', data);
          googleChallenge = null;
          await refreshGoogle();
          auth.close();
          sideNav();
          return await render();
        case 'activate':
          account = await api('/editor/activate', 'POST', { ...data, token: editorSetup });
          editorSetup = '';
          await refreshGoogle();
          sideNav();
          return await render('La cuenta editorial quedó activa.');
        case 'review':
          await api('/businesses/' + encodeURIComponent(businessId) + '/review', 'PUT', { ...data, score: Number(data.score) });
          return await render('Reseña guardada.');
        case 'thread': {
          const post = await api('/threads', 'POST', data);
          location.href = link({ thread: post.id });
          return;
        }
        case 'reply':
          await api('/threads/' + encodeURIComponent(threadId) + '/replies', 'POST', data);
          return await render('Respuesta publicada.');
        case 'news':
          await api('/editor/news', 'POST', data);
          return await render(view === 'editor' ? 'Noticia publicada.' : 'News published.');
        case 'claim':
          await api('/owner/claims/' + encodeURIComponent(businessId), 'PUT', data);
          return await render('Enviamos tu solicitud a Growa.');
        case 'promotion':
          await api('/owner/businesses/' + encodeURIComponent(data.business) + '/promotions', 'POST', data);
          return await render('Promoción publicada.');
      }
    } catch (error) {
      setFeedback(form, error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  async function action(button) {
    button.disabled = true;
    const { action, id, state, business, enabled } = button.dataset;
    const record = encodeURIComponent(id || '');
    try {
      if (action === 'logout') {
        await api('/logout', 'POST');
        account = null;
        googleChallenge = null;
        window.google?.accounts?.id?.disableAutoSelect();
        await refreshGoogle();
        sideNav();
        return await render();
      }
      if ((action === 'hide-post' || action === 'hide-review') &&
          !confirm('Hide this content from public view?')) return;
      if (action === 'hide-post') {
        await api('/editor/posts/' + record, 'PATCH');
        if (id === threadId) {
          location.href = page;
          return;
        }
      } else if (action === 'hide-review') {
        await api('/editor/businesses/' + encodeURIComponent(businessId) + '/reviews/' + record, 'PATCH');
      } else if (action === 'claim-decision') {
        await api('/editor/claims/' + encodeURIComponent(business) + '/' + record, 'PATCH', { state });
      } else if (action === 'promotion') {
        await api('/owner/promotions/' + record, 'PATCH', { enabled: enabled === 'true' });
      }
      await render();
    } catch (error) {
      const card = button.closest('.card, .panel');
      if (card?.querySelector('.form-status')) setFeedback(card, error.message, true);
      else {
        const errorNotice = document.createElement('p');
        errorNotice.className = 'notice';
        errorNotice.role = 'alert';
        errorNotice.textContent = error.message;
        main.prepend(errorNotice);
      }
    } finally {
      button.disabled = false;
    }
  }

  function folded(value) {
    return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  }

  async function findListing(input) {
    const typed = input.value.trim();
    const list = input.closest('section').querySelector('ul');
    const message = document.querySelector('#owner-search-status');
    if (typed.length < 2) {
      list.hidden = true;
      message.textContent = '';
      return;
    }
    try {
      directoryRequest ||= fetch('/static/marketplace-services.json').then(result => {
        if (!result.ok) throw new Error('El directorio no está disponible.');
        return result.json();
      }).catch(error => { directoryRequest = null; throw error; });
      const { places } = await directoryRequest;
      if (!input.isConnected || input.value.trim() !== typed) return;
      const query = folded(typed);
      const results = places.filter(([, name]) => folded(name).includes(query)).slice(0, 8);
      list.innerHTML = results.map(([id, name, zone, , address]) => '<li><a href="' + link({ view: 'owner', business: id }) +
        '">' + esc(name) + '</a> <span class="meta">' + esc(zones[zone] + ' · ' + address) + '</span></li>').join('');
      message.textContent = results.length ? '' : 'No encontramos coincidencias.';
      list.hidden = !results.length;
    } catch (error) {
      if (message.isConnected) message.textContent = error.message;
    }
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest('button');
    if (trigger?.dataset.auth) showAuth(trigger.dataset.auth);
    else if (trigger?.hasAttribute('data-close')) auth.close();
    else if (trigger?.dataset.action) void action(trigger);
  });
  document.addEventListener('submit', submit);
  document.addEventListener('input', event => {
    if (event.target.id === 'owner-find') void findListing(event.target);
  });
  api('/session').then(data => { account = data.account; }).catch(() => { account = null; }).then(refreshGoogle).finally(() => {
    sideNav();
    void render();
    if (!account && (access === 'login' || access === 'register')) showAuth(access);
    else if (auth.open) void showGoogle(authForm.dataset.form, auth.lang === 'es', ++authRevision);
  });
})();
