"""Exercise the public marketplace through its normal HTTP entry points."""
from datetime import timedelta
from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app
from app.marketplace_local import directory, mx_date
from app.security import token_digest

API = "/api/marketplace"
PASSWORD = "Local-Test-Only-Passphrase"


def account(client, name):
    username = "test-" + uuid4().hex[:12]
    response = client.post(API + "/register", json={
        "username": username, "name": name, "password": PASSWORD,
    })
    assert response.status_code == 201, response.text
    assert response.json() == {"name": name, "editor": False, "owner": False}
    return username


def headers(client):
    return {"x-csrf-token": client.cookies["growa_market_csrf"]}


def test_ratings_forum_and_separate_sessions():
    business = next(row for row in directory().values() if row["category"] == "bars")
    path = API + "/businesses/" + business["id"]
    with TestClient(app) as traveler:
        second = TestClient(app)
        assert traveler.get("/marketplace/local").status_code == 200
        assert traveler.get(path).json()["rating"] == {"score": None, "count": 0}
        first_username = account(traveler, "Traveler A")
        account(second, "Traveler B")
        assert traveler.get("/api/me").status_code == 401
        assert traveler.put(path + "/review", json={"score": 0}).status_code == 403
        assert traveler.put(path + "/review", headers={**headers(traveler), "Origin": "https://example.test"},
                            json={"score": 0}).status_code == 403
        assert traveler.put(path + "/review", headers=headers(traveler),
                            json={"score": 0, "body": "My experience"}).status_code == 200
        assert traveler.get(path).json()["rating"] == {"score": 0.0, "count": 1}
        assert second.put(path + "/review", headers=headers(second), json={"score": 6}).status_code == 422
        assert second.put(path + "/review", headers=headers(second), json={"score": 5}).status_code == 200
        assert second.get(API + "/ratings", params={"ids": business["id"]}).json()[business["id"]] == {
            "score": 2.5, "count": 2
        }
        assert traveler.put(path + "/review", headers=headers(traveler), json={"score": 1}).status_code == 200
        assert second.get(path).json()["rating"] == {"score": 3.0, "count": 2}
        publication = {"title": "A walk around Centro", "body": "Does anyone have walking tips?"}
        assert second.post(API + "/editor/news", headers=headers(second), json=publication).status_code == 403
        response = traveler.post(API + "/threads", json=publication, headers=headers(traveler))
        assert response.status_code == 201, response.text
        thread = API + "/threads/" + response.json()["id"]
        response = second.post(thread + "/replies", json={"body": "Try Olas Altas at sunset."}, headers=headers(second))
        assert response.status_code == 201, response.text
        assert traveler.get(thread).json()["replies"][0]["author"] == "Traveler B"
        assert first_username not in traveler.get(thread).text
        assert traveler.post(API + "/logout", headers=headers(traveler)).status_code == 200
        assert traveler.get(API + "/session").json() == {"account": None}
        assert traveler.post(API + "/login", json={"username": first_username, "password": PASSWORD}).status_code == 200


def test_editor_approval_and_public_promotions(monkeypatch):
    restaurant, other = [row for row in directory().values() if row["category"] == "restaurants"][:2]
    listing_id = restaurant["id"]
    editor_email, token = f"editor-{uuid4().hex}@example.test", uuid4().hex * 2
    monkeypatch.setenv("MARKET_EDITOR_EMAIL", editor_email)
    monkeypatch.setenv("MARKET_EDITOR_SETUP_DIGEST", token_digest(token))
    with TestClient(app) as owner:
        edit, visitor = TestClient(app), TestClient(app)
        account(owner, "Restaurant manager")
        dates = {"starts_on": str(mx_date()), "ends_on": str(mx_date() + timedelta(days=3))}
        offer = {"title": "Lunch offer", "body": "Available during weekday lunch.", **dates}
        route = API + f"/owner/businesses/{listing_id}/promotions"
        assert owner.post(route, json=offer, headers=headers(owner)).status_code == 403
        claim = owner.put(API + f"/owner/claims/{listing_id}", headers=headers(owner),
                          json={"contact": "owner@example.test", "proof": "Reach us via the public restaurant phone."})
        assert claim.status_code == 200, claim.text
        assert visitor.get(API + "/editor/claims").status_code == 401
        assert "owner@example.test" not in visitor.get(API + f"/businesses/{listing_id}").text
        access = edit.post(API + "/editor/activate", json={"token": token, "password": PASSWORD})
        assert access.status_code == 201, access.text
        assert edit.post(API + "/editor/activate", json={"token": token, "password": PASSWORD}).status_code == 409
        pending = edit.get(API + "/editor/claims").json()
        current = next(row for row in pending if row["business"]["id"] == listing_id)
        approved = edit.patch(API + f"/editor/claims/{listing_id}/{current['account_id']}",
                              headers=headers(edit), json={"state": "approved"})
        assert approved.status_code == 200, approved.text
        assert owner.put(API + f"/businesses/{listing_id}/review", json={"score": 5},
                         headers=headers(owner)).status_code == 403
        assert owner.post(API + f"/owner/businesses/{other['id']}/promotions", json=offer,
                          headers=headers(owner)).status_code == 403
        created = owner.post(route, json=offer, headers=headers(owner))
        assert created.status_code == 201, created.text
        public_path = API + f"/businesses/{listing_id}"
        assert visitor.get(public_path).json()["promotions"][0]["title"] == offer["title"]
        pause = owner.patch(API + f"/owner/promotions/{created.json()['id']}",
                            headers=headers(owner), json={"enabled": False})
        assert pause.status_code == 200
        assert visitor.get(public_path).json()["promotions"] == []
        posted = edit.post(API + "/editor/news", headers=headers(edit),
                           json={"title": "Mazatlán travel update", "body": "Local transport information."})
        assert posted.status_code == 201, posted.text
        assert visitor.get(API + "/feed?kind=news").json()["items"][0]["id"] == posted.json()["id"]
        monkeypatch.setenv("MARKET_EDITOR_EMAIL", "next-editor@example.test")
        assert edit.get(API + "/editor/claims").status_code == 401
