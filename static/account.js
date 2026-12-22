(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const page = location.pathname.replace(/\/$/, '');
  const mode = page === '/register' ? 'register' : 'login';
  const returnTo = safeReturn(new URLSearchParams(location.search).get('return'));
  const partnerMode = returnTo.startsWith('/partners');
  const csrf = () => {
    const part = document.cookie.match(/(?:^|; )growa_market_csrf=([^;]*)/);
    return part ? decodeURIComponent(part[1]) : '';
  };
  const kinds = {
    restaurants: 'Restaurantes', cafes: 'Cafeterías', bars: 'Bares', lodging: 'Hospedaje',
    medical: 'Clínicas y hospitales', diagnostics: 'Diagnóstico y laboratorios', dental: 'Odontología',
    pharmacies: 'Farmacias', rehab: 'Rehabilitación y equipo médico',
  };
  const zones = { 'zona-dorada': 'Zona Dorada', centro: 'Centro', cerritos: 'Cerritos', reforma: 'Reforma' };
  const normalize = value => value.toLocaleLowerCase('es-MX').normalize('NFD').replace(/\p{M}/gu, '');
  const forumDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mazatlan' });
  let googleLibrary;
  let challengeTimer;
  let revision = 0;
  let busy = false;

  function safeReturn(raw) {
    const allowed = new Set([
      '/', '/account', '/partners', '/partners/review', '/services', '/marketplace', '/marketplace/local',
      '/hospitality', '/explorar', '/planificar', '/comunidad', '/comunidad/perfiles', '/itinerarios', '/aliados', '/mazatlan', '/odontologia',
      '/static/index.html', '/static/explorar.html', '/static/mazatlan.html', '/static/dental.html',
      '/static/trip-planner.html', '/static/marketplace-local.html', '/static/community-hub.html',
    ]);
    try {
      const url = new URL(raw || '/', location.origin);
      if (url.origin !== location.origin || url.username || url.password) return '/';
      const path = url.pathname.replace(/\/$/, '') || '/';
      if (!allowed.has(path) && !path.startsWith('/mazatlan/') && !path.startsWith('/odontologia/')) return '/';
      if (path === '/static/trip-planner.html' && !url.hash &&
          /^#(?:home|services(?:-(?:medical|transportation|tourism|accommodation))?|marketplace(?:-services)?|how-it-works|discover-mazatlan|offer-(?:(?:package|clinic|stay|tour)-\d+|airport-pickup)|trip-[a-z-]+)$/.test(location.hash)) {
        url.hash = location.hash;
      }
      return url.pathname + url.search + url.hash;
    } catch {
      return '/';
    }
  }

  const linkMode = kind => '/' + kind + '?return=' + encodeURIComponent(returnTo);

  async function api(path, method = 'GET', body) {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') headers['x-csrf-token'] = csrf();
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/marketplace' + path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const messages = {
        401: path === '/login' ? 'El usuario o la contraseña son incorrectos.' : 'No pudimos verificar tu sesión.',
        403: path === '/login' ? 'Usa tu cuenta de Google para entrar.' : 'Actualiza la página y vuelve a intentarlo.',
        429: 'Hubo varios intentos. Espera un momento y vuelve a intentarlo.',
      };
      throw new Error(messages[response.status] || 'No pudimos completar la solicitud. Inténtalo de nuevo.');
    }
    return response.json();
  }

  function previewItem(href, title, detail) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const name = document.createElement('strong');
    const meta = document.createElement('small');
    link.href = href;
    name.textContent = title;
    meta.textContent = detail;
    link.append(name, meta);
    item.append(link);
    return item;
  }

  async function loadForum() {
    const list = $('forum-preview');
    const status = $('forum-status');
    try {
      const { items } = await api('/feed?kind=forum');
      for (const post of items.slice(0, 3)) {
        const date = new Date(post.created_at);
        const detail = Number.isNaN(date.valueOf()) ? post.author : post.author + ' · ' + forumDate.format(date);
        list.append(previewItem('/marketplace/local?thread=' + encodeURIComponent(post.id), post.title, detail));
      }
      list.hidden = !list.childElementCount;
      status.textContent = list.hidden ? 'El foro está abierto. Inicia la primera conversación.' : '';
    } catch {
      status.textContent = 'No se pudieron cargar las conversaciones. Puedes volver a intentarlo desde el foro.';
    }
  }

  async function loadBusinesses() {
    const search = $('business-search');
    const list = $('business-preview');
    const status = $('business-status');
    try {
      const response = await fetch('/static/marketplace-services.json');
      if (!response.ok) throw new Error();
      const { places } = await response.json();
      const directory = places.map(([id, name, zone, kind, address]) => {
        const detail = [kinds[kind], zones[zone]].filter(Boolean).join(' · ');
        return { id, name, kind, detail, searchable: normalize([name, detail, address].join(' ')) };
      });
      const examples = ['medical', 'lodging', 'pharmacies'].map(kind => directory.find(place => place.kind === kind)).filter(Boolean);
      function render() {
        const query = normalize(search.value).trim();
        const matches = query ? directory.filter(place => place.searchable.includes(query)) : examples;
        list.replaceChildren(...matches.slice(0, query ? 5 : 3).map(place => previewItem(
          '/marketplace/local?business=' + encodeURIComponent(place.id), place.name, place.detail,
        )));
        list.hidden = matches.length === 0;
        status.textContent = query
          ? (matches.length ? `Mostrando ${Math.min(5, matches.length)} de ${matches.length} resultados.` : 'No encontramos negocios con esa búsqueda.')
          : (matches.length ? '' : 'Todavía no hay negocios disponibles.');
      }
      search.disabled = false;
      search.addEventListener('input', render);
      render();
    } catch {
      status.textContent = 'No se pudo cargar el directorio. Puedes volver a intentarlo desde el mapa.';
    }
  }

  function showMember(account) {
    $('session-loading').hidden = true;
    $('member-name').textContent = account.name?.trim() || 'viajero';
    $('owner-switch').hidden = !account.owner;
    $('continue-partner').hidden = !partnerMode;
    $('continue-partner').href = partnerMode ? returnTo : '/partners';
    $('member-panel').hidden = false;
    $('member-nav').hidden = false;
    document.title = 'Mi espacio · Growa';
    void loadForum();
    void loadBusinesses();
    if (['#negocios', '#foro'].includes(location.hash)) $(location.hash.slice(1)).scrollIntoView();
  }

  function finish() {
    clearTimeout(challengeTimer);
    revision++;
    location.replace(returnTo);
  }

  function loadGoogle() {
    if (!googleLibrary) {
      googleLibrary = new Promise((resolve, reject) => {
        if (window.google?.accounts?.id) {
          resolve(window.google.accounts.id);
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        const unavailable = () => {
          script.remove();
          reject(new Error('No se pudo cargar el acceso con Google.'));
        };
        script.onload = () => window.google?.accounts?.id ? resolve(window.google.accounts.id) : unavailable();
        script.onerror = unavailable;
        document.head.append(script);
      }).catch(error => {
        googleLibrary = null;
        throw error;
      });
    }
    return googleLibrary;
  }

  function googleStatus(message, retry = false) {
    $('google-status').textContent = message;
    $('google-retry').hidden = !retry;
  }

  async function setupGoogle() {
    if (busy) return;
    const current = ++revision;
    const target = $('google-button');
    clearTimeout(challengeTimer);
    googleStatus('');
    target.textContent = 'Cargando acceso con Google…';
    try {
      const config = await api('/google/status');
      if (current !== revision) return;
      if (!config.configured) {
        target.replaceChildren();
        googleStatus('El acceso con Google no está disponible en este momento.');
        return;
      }
      const gis = await loadGoogle();
      if (current !== revision) return;
      const challenge = await api('/google/challenge', 'POST', { mode: 'signin' });
      if (current !== revision) return;
      gis.initialize({
        client_id: challenge.client_id, nonce: challenge.nonce, auto_select: false, ux_mode: 'popup',
        callback: async response => {
          if (busy || current !== revision) return;
          busy = true;
          clearTimeout(challengeTimer);
          googleStatus('Verificando tu cuenta…');
          try {
            if (!response?.credential) throw new Error('Google no pudo confirmar tu acceso.');
            await api('/google/session', 'POST', { credential: response.credential });
            finish();
          } catch (error) {
            target.replaceChildren();
            googleStatus(error.message, true);
          } finally {
            busy = false;
          }
        },
      });
      target.replaceChildren();
      gis.renderButton(target, {
        theme: 'outline', size: 'large', text: mode === 'register' ? 'signup_with' : 'signin_with',
        shape: 'rectangular', width: Math.floor(Math.min(400, target.parentElement.clientWidth)), locale: 'es',
      });
      challengeTimer = setTimeout(() => {
        if (current !== revision) return;
        revision++;
        target.replaceChildren();
        googleStatus('El acceso con Google caducó. Vuelve a cargar el botón para continuar.', true);
      }, Math.max(1, challenge.expires_in - 2) * 1000);
    } catch (error) {
      if (current !== revision) return;
      target.replaceChildren();
      googleStatus(error.message, true);
    }
  }

  $('google-retry').addEventListener('click', setupGoogle);
  $('password-toggle').addEventListener('click', event => {
    const input = $('password');
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    event.currentTarget.textContent = reveal ? 'Ocultar' : 'Mostrar';
    event.currentTarget.setAttribute('aria-pressed', String(reveal));
  });
  $('legacy-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || mode === 'register' || partnerMode) return;
    busy = true;
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    $('legacy-status').textContent = 'Iniciando sesión…';
    try {
      await api('/login', 'POST', Object.fromEntries(new FormData(form)));
      form.reset();
      finish();
    } catch (error) {
      $('legacy-status').textContent = error.message;
    } finally {
      busy = false;
      button.disabled = false;
    }
  });
  $('logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    $('member-status').textContent = 'Cerrando sesión…';
    try {
      await api('/logout', 'POST');
      window.google?.accounts?.id?.disableAutoSelect();
      location.replace(linkMode('login'));
    } catch (error) {
      $('member-status').textContent = error.message;
      button.disabled = false;
    }
  });

  async function init() {
    document.querySelectorAll('[data-mode]').forEach(link => {
      link.href = linkMode(link.dataset.mode);
      if (link.dataset.mode === mode) link.setAttribute('aria-current', 'page');
    });
    try {
      const { account } = await api('/session');
      if (account) {
        if (page === '/login' || page === '/register') {
          const google = partnerMode && await api('/google/status').catch(() => ({ linked: false }));
          if (!partnerMode || google.linked) {
            finish();
            return;
          }
        }
        showMember(account);
        return;
      }
    } catch {
      // The forms can still be used if the initial session check fails.
    }
    if (mode === 'register') {
      document.title = 'Crear cuenta · Growa';
      $('auth-heading').textContent = 'Crea tu cuenta';
      $('auth-description').textContent = 'Usa Google para registrarte y entrar a Growa.';
    }
    if (partnerMode) {
      $('auth-heading').textContent = 'Acceso para negocios';
      $('auth-description').textContent = 'Continúa con Google para abrir tu portal o registrar un negocio.';
      $('provider-entry').hidden = true;
    }
    $('legacy-panel').hidden = mode === 'register' || partnerMode;
    $('session-loading').hidden = true;
    $('guest-panel').hidden = false;
    void setupGoogle();
  }

  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  void init();
})();
