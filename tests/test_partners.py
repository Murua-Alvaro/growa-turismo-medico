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
        from datetime import date,timedelta
        data={"title":"Test offer","description":"Test commercial description","price_cents":10000,"starts":str(date.today()),"ends":str(date.today()+timedelta(days=10))}
        offer=owner.post("/api/partners/offers",json=data,headers=token)
        assert offer.status_code==200,offer.text
        oid=offer.json()["id"]
        data["price_cents"]=15000
        assert owner.put("/api/partners/offers/"+oid,json=data,headers=token).json()["price_cents"]==15000
        assert owner.patch("/api/partners/profile",json={"description":"Test commercial service","name":"Unauthorized rename"},headers=token).status_code==403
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


def test_verified_owner_dual_workspace(monkeypatch):
    monkeypatch.setenv("GROWA_OWNER_EMAIL","owner@example.test")
    monkeypatch.setenv("MARKET_GOOGLE_CLIENT_ID","test.apps.googleusercontent.com")
    # The owner email must be a Gmail account, and verified by Google.
    monkeypatch.setenv("GROWA_OWNER_EMAIL","owner.test@gmail.com")
    with TestClient(app) as owner, TestClient(app) as visitor:
        with marketplace_auth.attempt_lock:
            marketplace_auth.attempts.clear()
        challenge=owner.post("/api/marketplace/google/challenge",json={}).json()
        subject=uuid4().hex
        monkeypatch.setattr(marketplace_google,"verified_claims",lambda *_:{"sub":subject,"nonce":challenge["nonce"],"given_name":"Owner","email":"owner.test@gmail.com","email_verified":True})
        result=owner.post("/api/marketplace/google/session",json={"credential":"mock"})
        assert result.status_code==200,result.text
        assert result.json()["owner"] is True
        state=owner.get("/api/partners/me").json()
        assert state["sandbox"] and state["business"]["status"]=="approved"
        pid=state["business"]["id"]
        assert owner.get("/",follow_redirects=False).status_code==307
        assert owner.get("/api/partners/dashboard").status_code==200
        assert owner.get("/api/partners/review").status_code==200
        google(visitor,monkeypatch)
        assert all(x["id"]!=pid for x in visitor.get("/api/partners/directory").json())
        assert visitor.get("/api/partners/review").status_code==403
