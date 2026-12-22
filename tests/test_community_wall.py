from uuid import uuid4

from fastapi.testclient import TestClient

from app.db import SessionLocal
from app.main import app
from app.marketplace_local import MarketPost


API = '/api/marketplace'


def register(client, name):
    response = client.post(API + '/register', json={
        'username': 'wall-' + uuid4().hex[:12], 'name': name,
        'password': 'Test-Only-Community-Wall-2026',
    })
    assert response.status_code == 201
    return {'x-csrf-token': client.cookies['growa_market_csrf']}


def test_wall_uses_forum_and_keeps_reactions_per_account():
    with TestClient(app) as first, TestClient(app) as second, TestClient(app) as guest:
        first_csrf = register(first, 'Growa prueba A')
        second_csrf = register(second, 'Growa prueba B')
        page = guest.get('/comunidad/mazatlan')
        assert page.status_code == 200
        assert 'id="social-feed"' in page.text
        assert '/login?return=%2Fcomunidad%2Fmazatlan' in page.text
        assert guest.get('/', follow_redirects=False).headers['location'] == '/login?return=%2F'
        assert first.get('/', follow_redirects=False).headers['location'] == '/static/trip-planner.html#home'

        response = first.post(API + '/threads', json={
            'title': 'Un paseo por el Centro', 'body': '¿Qué zona recomiendan para caminar por la tarde?',
        }, headers=first_csrf)
        assert response.status_code == 201
        pid = response.json()['id']
        thread = API + '/threads/' + pid
        like = thread + '/like'
        activity = API + '/community/activity?ids=' + pid
        assert any(item['id'] == pid for item in guest.get(API + '/feed?kind=forum').json()['items'])

        assert guest.put(like, json={'liked': True}).status_code in (401, 403)
        assert first.put(like, json={'liked': True}).status_code == 403
        for _ in range(2):
            response = first.put(like, json={'liked': True}, headers=first_csrf)
            assert response.json() == {'liked': True, 'likes': 1}
        assert second.put(like, json={'liked': True}, headers=second_csrf).json()['likes'] == 2
        assert first.put(like, json={'liked': False}, headers=first_csrf).json()['likes'] == 1
        assert first.get(activity).json()[pid] == {'likes': 1, 'replies': 0, 'liked': False}
        assert second.get(activity).json()[pid]['liked'] is True
        assert guest.get(activity).json()[pid]['liked'] is False

        reply = second.post(thread + '/replies', json={'body': 'Puedes recorrer la Plazuela Machado.'}, headers=second_csrf)
        assert reply.status_code == 201
        assert guest.get(thread).json()['replies'][0]['id'] == reply.json()['id']
        assert guest.get(activity).json()[pid]['replies'] == 1
        with SessionLocal.begin() as db:
            db.get(MarketPost, reply.json()['id']).hidden = True
        assert guest.get(activity).json()[pid]['replies'] == 0

        with SessionLocal.begin() as db:
            db.get(MarketPost, pid).hidden = True
        assert guest.get(activity).json() == {}
        assert first.put(like, json={'liked': True}, headers=first_csrf).status_code == 404
