"""Only verified, single-use Google grants can create or connect a marketplace account."""
from uuid import uuid4

from fastapi.testclient import TestClient

from app import marketplace_google
from app.main import app

import pytest
from app import marketplace_auth

@pytest.fixture(autouse=True)
def reset_test_rate_limits():
    # Keep the synthetic requests from independent tests from sharing a rate bucket.
    with marketplace_auth.attempt_lock:
        marketplace_auth.attempts.clear()
    yield
    with marketplace_auth.attempt_lock:
        marketplace_auth.attempts.clear()


CLIENT = "market.example.apps.googleusercontent.com"
API = "/api/marketplace"


def test_google_signin_uses_subject_not_email_and_consumes_challenge(monkeypatch):
    monkeypatch.setenv("MARKET_GOOGLE_CLIENT_ID", CLIENT)
    subject = uuid4().hex
    with TestClient(app) as client:
        initial = client.post(API + "/google/challenge", json={})
        assert initial.status_code == 200, initial.text
        assert initial.json()["client_id"] == CLIENT
        claims = {"sub": subject, "nonce": "wrong", "given_name": "Alex",
                  "email": "editor@example.test", "email_verified": True}
        monkeypatch.setattr(marketplace_google, "verified_claims", lambda *_: claims)
        assert client.post(API + "/google/session", json={"credential": "mock"}).status_code == 401
        claims["nonce"] = initial.json()["nonce"]
        result = client.post(API + "/google/session", json={"credential": "mock"})
        assert result.status_code == 200, result.text
        assert result.json() == {"name": "Alex", "editor": False, "owner": False}
        assert client.post(API + "/google/session", json={"credential": "mock"}).status_code == 401
        assert client.get(API + "/google/status").json() == {"configured": True, "linked": True}
        second = client.post(API + "/google/challenge", json={})
        claims.update(nonce=second.json()["nonce"], given_name="Changed", email="different@example.test")
        assert client.post(API + "/google/session", json={"credential": "mock"}).json()["name"] == "Alex"


def test_google_link_preserves_existing_account(monkeypatch):
    monkeypatch.setenv("MARKET_GOOGLE_CLIENT_ID", CLIENT)
    subject = uuid4().hex
    with TestClient(app) as client:
        assert client.post(API + "/google/challenge", json={"mode": "link"}).status_code == 401
        password = "Marketplace-Test-Passphrase"
        account = client.post(API + "/register", json={
            "username": "owner-" + uuid4().hex[:12], "name": "Business owner", "password": password,
        })
        assert account.status_code == 201, account.text
        csrf = {"x-csrf-token": client.cookies["growa_market_csrf"]}
        draft = client.post(API + "/google/challenge", json={"mode": "link"}, headers=csrf)
        assert draft.status_code == 200, draft.text
        claims = {"sub": subject, "nonce": draft.json()["nonce"], "given_name": "Other",
                  "email": "business@example.test", "email_verified": True}
        monkeypatch.setattr(marketplace_google, "verified_claims", lambda *_: claims)
        result = client.post(API + "/google/session", json={"credential": "mock"}, headers=csrf)
        assert result.status_code == 200, result.text
        assert result.json()["name"] == "Business owner"
        assert client.get(API + "/google/status").json()["linked"] is True


def test_standalone_account_pages_and_google_integration():
    with TestClient(app) as client:
        for path in ("/login", "/register", "/account"):
            response = client.get(path)
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-store"
            assert response.headers["cross-origin-opener-policy"] == "same-origin-allow-popups"
            assert 'id="google-button"' in response.text
            assert "/static/account.js?" in response.text
        source = client.get("/static/account.js").text
        assert "https://accounts.google.com/gsi/client" in source
        assert "'/google/challenge'" in source
        assert "'/google/session'" in source
        assert "safeReturn" in source
        assert client.get("/static/trip-planner.html", follow_redirects=False).status_code == 303
        assert client.post(API + "/register", json={"username": "test-" + uuid4().hex[:16], "name": "Test visitor", "password": "Test-Only-Strong-Passphrase"}).status_code == 201
        shell = client.get("/static/trip-planner.html").text
        assert 'class="market-account" href="/login"' in shell
        assert "/static/account-nav.js?" in shell


def test_required_login_on_home_services_and_direct_links(monkeypatch):
    from urllib.parse import urlsplit, parse_qs
    monkeypatch.setenv("MARKET_GOOGLE_CLIENT_ID", CLIENT)
    with TestClient(app) as client:
        for path in ("/", "/services", "/services?service=medical", "/static/trip-planner.html", "/marketplace/local", "/mazatlan", "/odontologia", "/comunidad", "/comunidad/perfiles", "/static/community-hub.html"):
            denied = client.get(path, follow_redirects=False)
            assert denied.status_code == 303, path
            assert denied.headers["cache-control"] == "private, no-store"
            destination = urlsplit(denied.headers["location"])
            assert destination.path == "/login"
            assert parse_qs(destination.query)["return"] == [path]
        assert client.get("/login").status_code == 200
        assert client.get("/register").status_code == 200
        assert client.get("/marketplace/privacy").status_code == 200
        assert client.get("/static/account.css").status_code == 200
        # Invalid cookie is not a session.
        client.cookies.set("growa_market_session", "invalid-session")
        assert client.get("/", follow_redirects=False).status_code == 303
        client.cookies.clear()
        challenge = client.post(API + "/google/challenge", json={}).json()
        claims = {"sub": uuid4().hex, "nonce": challenge["nonce"], "given_name": "Traveler",
                  "email": "visitor@example.test", "email_verified": True}
        monkeypatch.setattr(marketplace_google, "verified_claims", lambda *_: claims)
        assert client.post(API + "/google/session", json={"credential": "mock"}).status_code == 200
        result = client.get("/", follow_redirects=False)
        assert result.status_code == 307
        assert result.headers["location"] == "/account"
        account_page = client.get("/account")
        assert 'id="forum-preview"' in account_page.text
        assert 'id="business-preview"' in account_page.text
        hub = client.get("/comunidad")
        assert hub.status_code == 200
        for section in ("noticias", "foro", "miembros"):
            assert f'id="{section}"' in hub.text
        assert 'id="community-directory"' in client.get("/comunidad/perfiles").text
        assert client.get("/static/trip-planner.html").status_code == 200
        assert client.get("/services", follow_redirects=False).status_code == 307
        csrf = {"x-csrf-token": client.cookies["growa_market_csrf"]}
        assert client.post(API + "/logout", headers=csrf).status_code == 200
        assert client.get("/", follow_redirects=False).status_code == 303
