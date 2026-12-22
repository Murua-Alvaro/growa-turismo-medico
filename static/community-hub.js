(() => {
  'use strict';

  const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mazatlan' });

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function postCard(post, kind) {
    const date = new Date(post.created_at);
    const title = element('a', post.title, 'post-title');
    const key = encodeURIComponent(post.id);
    title.href = kind === 'news' ? '/marketplace/local?view=news#noticia-' + key : '/marketplace/local?thread=' + key;
    const author = kind === 'news' ? 'Growa' : post.author;
    const meta = Number.isNaN(date.getTime()) ? author : `${author} · ${dateFormat.format(date)}`;
    const summary = post.body.replace(/\s+/g, ' ').trim();
    const article = document.createElement('article');
    article.append(element('p', meta, 'post-meta'), title,
      element('p', summary.length > 155 ? summary.slice(0, 155).trimEnd() + '…' : summary, 'post-summary'));
    return article;
  }

  function memberCard(member) {
    const row = document.createElement('li');
    const initials = member.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es-MX');
    const avatar = element('span', initials, 'initials');
    avatar.setAttribute('aria-hidden', 'true');
    const details = document.createElement('div');
    details.append(element('strong', member.name), element('span', member.role_label));
    if (member.headline) details.append(element('span', member.headline));
    row.append(avatar, details);
    return row;
  }

  async function load(endpoint, section, render, empty, failed) {
    const list = document.getElementById(section + '-list');
    const status = document.getElementById(section + '-status');
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('Feed unavailable');
      const { items } = await response.json();
      list.replaceChildren(...items.slice(0, section === 'members' ? 4 : 3).map(render));
      list.hidden = !items.length;
      status.textContent = items.length ? '' : empty;
    } catch {
      status.textContent = failed;
    }
  }

  void load('/api/marketplace/feed?kind=news', 'news', post => postCard(post, 'news'),
    '', 'Las publicaciones de Growa no están disponibles.');
  void load('/api/marketplace/feed?kind=forum', 'forum', post => postCard(post, 'forum'),
    'Todavía no hay conversaciones. Puedes abrir la primera.', 'No se pudieron cargar las conversaciones.');
  void load('/api/community/members?limit=4', 'members', memberCard,
    'Todavía no hay perfiles públicos.', 'No se pudieron cargar los perfiles.');
})();
