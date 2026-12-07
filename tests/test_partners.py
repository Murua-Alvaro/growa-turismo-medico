from uuid import uuid4
from fastapi.testclient import TestClient
from app.main import app
from app import marketplace_google, marketplace_auth
from app.db import SessionLocal
from app.marketplace_auth import MarketAccount
from sqlalchemy import select

def google(client, monkeypatch):
    monkeypatch.setenv("MARKET_GOOGLE_CLIENT_ID","test.apps.googleusercontent.com")
    with marketplace_auth.attempt_lock:
        marketplace_auth.attempts.clear()
    challenge=client.post("/api/marketplace/google/challenge",json={}).json()
    monkeypatch.setattr(marketplace_google,"verified_claims",lambda *_:{"sub":uuid4().hex,"nonce":challenge["nonce"],"given_name":"Test","email":"test@example.test","email_verified":True})
    assert client.post("/api/marketplace/google/session",json={"credential":"mock"}).status_code==200
    return {"x-csrf-token":client.cookies["growa_market_csrf"]}

def test_partner_application_approval_and_quotes(monkeypatch):
    with TestClient(app) as owner, TestClient(app) as visitor:
        token=google(owner,monkeypatch)
        payload={"name":"Test business","category":"tourism","area":"centro","address":"Test address","contact":"test@example.test","website":"","credentials":"Public reference","description":"Test commercial service"}
        r=owner.put("/api/partners/application",json=payload,headers=token)
        assert r.status_code==200,r.text
        pid=r.json()["id"]
        assert owner.get("/api/partners/dashboard").status_code==403
        assert owner.get("/",follow_redirects=False).headers["location"]=="/partners"
        assert owner.patch("/api/partners/review/"+pid,json={"status":"approved","note":"Test"},headers=token).status_code==403
        # Simulate authorized review in the test database; no production approvals.
        from app.partners import Partner
        with SessionLocal.begin() as db:
            db.get(Partner,pid).status="approved"
        assert owner.get("/api/partners/dashboard").status_code==200
        vt=google(visitor,monkeypatch)
        assert any(x["id"]==pid for x in visitor.get("/api/partners/directory").json())
        assert visitor.get("/api/partners/dashboard").status_code==404
        from datetime import date,timedelta
        q=visitor.post("/api/partners/requests",json={"partner_id":pid,"service":"Tour service","visit_date":str(date.today()+timedelta(days=10)),"guests":2},headers=vt)
        assert q.status_code==200,q.text
        qid=q.json()["id"]
        r=owner.patch("/api/partners/requests/"+qid,json={"state":"quoted","amount_cents":12000,"reply":"Two people, subject to confirmation"},headers=token)
        assert r.status_code==200,r.text
        assert visitor.get("/api/partners/requests/mine").json()[0]["amount_cents"]==12000
