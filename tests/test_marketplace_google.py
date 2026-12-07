"""Only verified, single-use Google grants can create or connect a marketplace account."""
from uuid import uuid4

from fastapi.testclient import TestClient

from app import marketplace_google
from app.main import app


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
        assert result.json() == {"name": "Alex", "editor": False}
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
            assert "/static/account.js?v=1" in response.text
        source = client.get("/static/account.js").text
        assert "https://accounts.google.com/gsi/client" in source
        assert "'/google/challenge'" in source
        assert "'/google/session'" in source
        assert "safeReturn" in source
        shell = client.get("/static/trip-planner.html").text
        assert 'class="market-account" href="/login"' in shell
        assert "/static/account-nav.js?v=1" in shell
