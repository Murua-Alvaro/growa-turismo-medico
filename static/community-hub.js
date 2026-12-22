(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const loginURL = '/login?return=%2Fcomunidad%2Fmazatlan';
  const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mazatlan' });
  const viewTitles = { all: 'Publicaciones y noticias', posts: 'Publicaciones de miembros', news: 'Noticias de Mazatlán' };
  const linkedViews = { '#foro': 'posts', '#publicaciones': 'posts', '#noticias': 'news', '#miembros': 'members' };
  const localNews = [
    {
      kind: 'news', author: 'Gobierno de Sinaloa', created_at: '2026-12-03T18:00:00Z',
      title: 'El puerto recibe más de 12 mil cruceristas en tres días',
      body: 'Turismo estatal destaca el beneficio para transportistas, restaurantes y comercios del Centro Histórico y la Zona Dorada.',
      url: 'https://sinaloa.gob.mx/visitan-mazatlan-mas-de-12-mil-cruceristas-en-tres-dias/',
      image: '/static/mazatlan-olas-altas.webp', alt: 'Paseo costero de Olas Altas, Mazatlán',
    },
    {
      kind: 'news', author: 'Gobierno de Sinaloa', created_at: '2026-09-01T18:00:00Z',
      title: 'Camino del Arte abre galerías y talleres del Centro Histórico',
      body: 'La temporada anunciada comenzó en noviembre de 2026 y se extiende hasta el 2 de abril de 2027.',
      url: 'https://sinaloa.gob.mx/presentan-la-temporada-2026-2027-del-camino-del-arte-en-mazatlan/',
      image: '/static/mazatlan-plazuela-machado.webp', alt: 'Fachada iluminada en la Plazuela Machado, Centro Histórico de Mazatlán',
    },
  ];
  let account = null;
  let loaded = false;
  let postsFailed = false;

  function node(tag, text = '', className = '') {
    const item = document.createElement(tag);
    item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function link(label, href) {
    const item = node('a', label, 'text-link');
    item.href = href;
    return item;
  }

  function action(label, glyph) {
    const item = node('button');
    item.type = 'button';
    const icon = node('span', '', 'glyph ' + glyph);
    icon.setAttribute('aria-hidden', 'true');
    item.append(icon, node('span', label));
    return item;
  }

  function initials(name) {
    return name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es-MX');
  }

  function dateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
  }

  async function request(path, method = 'GET', data) {
    const headers = { Accept: 'application/json' };
    if (data !== undefined) {
      const csrf = document.cookie.match(/(?:^|; )growa_market_csrf=([^;]*)/);
      headers['Content-Type'] = 'application/json';
      headers['x-csrf-token'] = csrf ? decodeURIComponent(csrf[1]) : '';
    }
    const response = await fetch(path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    if (!response.ok) {
      const error = new Error({
        401: 'Vuelve a iniciar sesión para continuar.',
        403: 'No se pudo comprobar tu sesión. Actualiza la página e inténtalo de nuevo.',
        404: 'Esta publicación ya no está disponible.',
        422: 'Revisa los campos e inténtalo de nuevo.',
        429: 'Espera un momento antes de volver a intentarlo.',
      }[response.status] || 'No se pudo completar la solicitud. Inténtalo de nuevo.');
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function syncView() {
    const view = $('hub-layout').dataset.view;
    let shown = 0;
    for (const card of $('social-feed').children) {
      card.hidden = view !== 'all' && view !== card.dataset.view;
      if (!card.hidden) shown++;
    }
    $('social-feed').hidden = shown === 0;
    $('feed-title').textContent = viewTitles[view] || viewTitles.all;
    const canPublish = view === 'all' || view === 'posts';
    $('guest-composer').hidden = !canPublish || !!account;
    $('composer').hidden = !canPublish || !account;
    $('feed-status').textContent = shown ? '' : !loaded ? 'Cargando publicaciones…' :
      postsFailed && view === 'posts' ? 'No se pudieron cargar las publicaciones.' : 'Aún no hay publicaciones en esta vista.';
  }

  function selectView(view) {
    $('hub-layout').dataset.view = view;
    $('feed-filters').querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
    syncView();
  }

  function replyCard(comment) {
    const row = node('li');
    const meta = [comment.author, dateLabel(comment.created_at)].filter(Boolean).join(' · ');
    row.append(node('strong', meta), node('p', comment.body));
    return row;
  }

  function replyForm(endpoint, onReply) {
    const form = node('form', '', 'reply-form');
    const label = node('label', 'Escribe un comentario');
    const input = node('textarea');
    input.name = 'body';
    input.required = true;
    input.minLength = 4;
    input.maxLength = 2400;
    input.rows = 2;
    label.append(input);
    const status = node('p', '', 'form-status');
    status.setAttribute('role', 'status');
    const submit = node('button', 'Comentar', 'button primary');
    submit.type = 'submit';
    const actions = node('div', '', 'form-actions');
    actions.append(status, submit);
    form.append(label, actions);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const body = input.value.trim();
      if (body.length < 4) {
        status.textContent = 'Escribe al menos cuatro caracteres.';
        return;
      }
      submit.disabled = true;
      status.textContent = 'Publicando…';
      try {
        const reply = await request(endpoint + '/replies', 'POST', { body });
        onReply(reply);
        form.reset();
        status.textContent = 'Comentario publicado.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
    return form;
  }

  function postActions(post, activity) {
    const endpoint = '/api/marketplace/threads/' + encodeURIComponent(post.id);
    const forum = '/marketplace/local?thread=' + encodeURIComponent(post.id);
    let { likes = 0, liked = false, replies = 0 } = activity;
    const metrics = node('p', '', 'post-metrics');
    const bar = node('div', '', 'post-footer social-actions');
    const like = action('Me gusta', 'like');
    const comments = action('Comentar', 'comment');
    const repliesPanel = node('section', '', 'reply-section');
    repliesPanel.id = 'comentarios-' + post.id;
    repliesPanel.setAttribute('aria-label', 'Comentarios');
    repliesPanel.hidden = true;
    comments.setAttribute('aria-expanded', 'false');
    comments.setAttribute('aria-controls', repliesPanel.id);
    const status = node('p', '', 'form-status');
    status.setAttribute('role', 'status');
    const replyStatus = node('p', '', 'form-status');
    replyStatus.setAttribute('role', 'status');
    const list = node('ul', '', 'reply-list');
    let loadedReplies = false;
    let loadingReplies = false;

    function labels() {
      like.setAttribute('aria-pressed', String(liked));
      metrics.textContent = [likes ? `${likes} Me gusta` : '',
        replies ? `${replies} ${replies === 1 ? 'comentario' : 'comentarios'}` : ''].filter(Boolean).join(' · ');
    }

    like.addEventListener('click', async () => {
      if (!account) { location.assign(loginURL); return; }
      if (like.disabled) return;
      like.disabled = true;
      status.textContent = '';
      try {
        ({ liked, likes } = await request(endpoint + '/like', 'PUT', { liked: !liked }));
        labels();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        like.disabled = false;
      }
    });

    comments.addEventListener('click', async () => {
      repliesPanel.hidden = !repliesPanel.hidden;
      comments.setAttribute('aria-expanded', String(!repliesPanel.hidden));
      if (repliesPanel.hidden || loadedReplies || loadingReplies) return;
      loadingReplies = true;
      replyStatus.textContent = 'Cargando comentarios…';
      try {
        const data = await request(endpoint);
        list.replaceChildren(...data.replies.map(replyCard));
        replyStatus.textContent = data.replies.length ? '' : 'Todavía no hay comentarios.';
        if (data.next_offset === null) { replies = data.replies.length; labels(); }
        await sessionReady;
        const composer = account ? replyForm(endpoint, reply => {
          list.append(replyCard(reply));
          replyStatus.textContent = '';
          replies++;
          labels();
        }) : link('Inicia sesión para comentar', loginURL);
        repliesPanel.append(composer);
        loadedReplies = true;
      } catch (error) {
        replyStatus.textContent = error.message;
      } finally {
        loadingReplies = false;
      }
    });

    labels();
    bar.append(like, comments, link('Ver en el foro', forum));
    repliesPanel.append(list, replyStatus);
    return [metrics, bar, status, repliesPanel];
  }

  function card(post, activity = {}) {
    const news = post.kind === 'news';
    const item = node('article', '', 'post-card');
    item.dataset.view = news ? 'news' : 'posts';
    const head = node('header');
    const avatar = node('span', initials(post.author), news ? 'avatar editorial' : 'avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const heading = node('div');
    const meta = [news ? 'Noticia' : '', dateLabel(post.created_at)].filter(Boolean).join(' · ');
    heading.append(node('strong', post.author), node('span', meta));
    head.append(avatar, heading);
    item.append(head, node('h3', post.title, 'post-title'), node('p', post.body, 'post-body'));
    if (news) {
      if (post.image) {
        const image = node('img', '', 'post-photo');
        image.src = post.image;
        image.alt = post.alt;
        image.loading = 'lazy';
        item.append(image);
      }
      const footer = node('div', '', 'post-footer news-actions');
      footer.append(link(post.url ? 'Leer la nota original' : 'Ver noticias de Growa', post.url || '/marketplace/local?view=news'));
      item.append(footer);
    } else {
      item.append(...postActions(post, activity));
    }
    return item;
  }

  async function loadFeed() {
    const [articles, threads] = await Promise.allSettled([
      request('/api/marketplace/feed?kind=news'), request('/api/marketplace/feed?kind=forum'),
    ]);
    postsFailed = threads.status === 'rejected';
    const posts = postsFailed ? [] : threads.value.items;
    const news = articles.status === 'fulfilled' ? articles.value.items.map(post => ({ ...post, kind: 'news' })) : [];
    const activity = posts.length ? await request('/api/marketplace/community/activity?ids=' + posts.map(post => post.id).join(',')).catch(() => ({})) : {};
    const items = [...localNews, ...news, ...posts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    $('social-feed').replaceChildren(...items.map(post => card(post, activity[post.id])));
    loaded = true;
    syncView();
  }

  async function loadMembers() {
    const status = $('members-status');
    try {
      const { items } = await request('/api/community/members?limit=4');
      const list = $('members-list');
      for (const member of items) {
        const row = node('li');
        const avatar = node('span', initials(member.name), 'avatar');
        avatar.setAttribute('aria-hidden', 'true');
        const detail = node('div');
        detail.append(node('strong', member.name), node('span', member.role_label));
        if (member.headline) detail.append(node('span', member.headline));
        row.append(avatar, detail);
        list.append(row);
      }
      list.hidden = !items.length;
      status.textContent = items.length ? '' : 'Todavía no hay perfiles públicos.';
    } catch {
      status.textContent = 'No se pudieron cargar los perfiles.';
    }
  }

  async function loadSession() {
    try {
      ({ account } = await request('/api/marketplace/session'));
      if (!account) return;
      $('header-account').textContent = 'Mi cuenta';
      $('header-account').href = '/account';
      $('composer-avatar').textContent = initials(account.name);
      syncView();
    } catch {
      $('feed-notice').textContent = 'No se pudo consultar la sesión. Puedes seguir leyendo.';
    }
  }

  $('feed-filters').addEventListener('click', event => {
    const button = event.target.closest('button[data-view]');
    if (button) selectView(button.dataset.view);
  });
  $('post-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const status = form.querySelector('.form-status');
    const { title, body } = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    status.textContent = 'Publicando…';
    try {
      const post = await request('/api/marketplace/threads', 'POST', { title, body });
      await initialFeed;
      $('social-feed').prepend(card(post));
      form.reset();
      $('composer').open = false;
      $('feed-notice').textContent = 'Publicación compartida.';
      selectView('posts');
      $('composer').querySelector('summary').focus();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  selectView(linkedViews[location.hash] || 'all');
  window.addEventListener('hashchange', () => selectView(linkedViews[location.hash] || 'all'));
  const initialFeed = loadFeed();
  const sessionReady = loadSession();
  void loadMembers();
})();
