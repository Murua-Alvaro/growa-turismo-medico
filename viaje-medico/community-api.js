import { Platform } from 'react-native';

export const PORTAL = 'https://growa-turismo-medico-qoon.onrender.com';
export const WALL = PORTAL + '/comunidad/mazatlan';
const COMMUNITY_APP = '/static/medical-travel/app.html?tab=community';
export const SIGN_IN = PORTAL + '/login?return=' + encodeURIComponent(COMMUNITY_APP);
const MARKET = '/api/marketplace';
const errorText = {
  401: 'Sign in again to continue.',
  403: 'Your session could not be verified. Sign in again and retry.',
  404: 'This post is no longer available.',
  422: 'Check what you entered and try again.',
  429: 'Wait a moment before trying again.',
};

export function hasWebSession() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.location.origin === PORTAL;
}

export function initialTab(params) {
  const location = params ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.search : '');
  return location && new URLSearchParams(location).get('tab') === 'community' ? 'community' : 'home';
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const sameOrigin = hasWebSession();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    if (!sameOrigin) throw new Error('Open Growa Community in your browser to participate.');
    const token = document.cookie.match(/(?:^|;\s*)growa_market_csrf=([^;]*)/);
    if (!token) throw new Error('Sign in again to continue.');
    headers['Content-Type'] = 'application/json';
    headers['x-csrf-token'] = decodeURIComponent(token[1]);
  }
  const response = await fetch((sameOrigin ? '' : PORTAL) + path, {
    method, headers, signal, credentials: sameOrigin ? 'same-origin' : 'omit',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(errorText[response.status] || 'Could not complete the request. Try again.');
  return response.json();
}

export const getSession = async signal => hasWebSession() ? (await request(MARKET + '/session', { signal })).account : null;
export const getMembers = async signal => (await request('/api/community/members?limit=36', { signal })).items;
export const getLocalNews = signal => request('/static/community-news.json', { signal });

export async function getFeed(kind, offset = 0, signal) {
  const page = await request(`${MARKET}/feed?kind=${kind}&offset=${offset}`, { signal });
  const activity = kind === 'forum' && page.items.length
    ? await request(MARKET + '/community/activity?ids=' + page.items.map(item => item.id).join(','), { signal })
      .catch(() => ({}))
    : {};
  return {
    items: page.items.map(item => ({ ...item, kind, activity: activity[item.id] })),
    next: page.next_offset,
  };
}

function threadPath(id) {
  return MARKET + '/threads/' + encodeURIComponent(id);
}

export const getReplies = (id, offset = 0) => request(`${threadPath(id)}?offset=${offset}`);
export const setLike = (id, liked) => request(threadPath(id) + '/like', { method: 'PUT', body: { liked } });
export const publishPost = (title, body) => request(MARKET + '/threads', { method: 'POST', body: { title, body } });
export const publishReply = (id, body) => request(threadPath(id) + '/replies', { method: 'POST', body: { body } });
