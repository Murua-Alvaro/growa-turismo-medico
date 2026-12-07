"""Provider onboarding, verified workspace and commercial requests. No clinical records."""
from datetime import datetime, date, timedelta
from collections import Counter
from typing import Literal
import base64
import io
import re
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import String, Text, DateTime, Date, ForeignKey, Integer, select
from sqlalchemy.orm import Mapped, mapped_column
from PIL import Image
from .db import Base, SessionLocal, now, uid
from .marketplace_auth import MarketAccount, PlatformOwner, is_owner, is_editor, member, editor, csrf, attempt
from .marketplace_google import MarketGoogleIdentity
from .marketplace_local import directory, mx_date

router = APIRouter(prefix="/api/partners", tags=["Growa partners"])
REVIEW_DAYS = 5
CATEGORIES = {"medical":"Healthcare", "tourism":"Tourism", "restaurant":"Restaurant", "hotel":"Accommodation", "transport":"Transportation"}
AREAS = {"centro":"Centro", "zona-dorada":"Golden Zone", "reforma":"Reforma", "cerritos":"Cerritos", "other":"Other area"}

class Partner(Base):
    __tablename__ = "growa_partners"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(20))
    area: Mapped[str] = mapped_column(String(30))
    address: Mapped[str] = mapped_column(String(200))
    contact: Mapped[str] = mapped_column(String(180))
    website: Mapped[str] = mapped_column(String(250), default="")
    credentials: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    photo: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    review_note: Mapped[str] = mapped_column(Text, default="")
    submitted: Mapped[datetime] = mapped_column(DateTime, default=now)
    reviewed: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reviewer_id: Mapped[str | None] = mapped_column(ForeignKey("market_accounts.id"), nullable=True)

class PartnerOffer(Base):
    __tablename__ = "growa_partner_offers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    partner_id: Mapped[str] = mapped_column(ForeignKey("growa_partners.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text)
    price_cents: Mapped[int] = mapped_column(Integer)
    starts: Mapped[date] = mapped_column(Date)
    ends: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="scheduled")

class PartnerQuote(Base):
    __tablename__ = "growa_partner_quotes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    partner_id: Mapped[str] = mapped_column(ForeignKey("growa_partners.id"), index=True)
    visitor_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), index=True)
    offer_id: Mapped[str | None] = mapped_column(ForeignKey("growa_partner_offers.id"), nullable=True)
    service: Mapped[str] = mapped_column(String(120))
    visit_date: Mapped[date] = mapped_column(Date)
    guests: Mapped[int] = mapped_column(Integer)
    state: Mapped[str] = mapped_column(String(20), default="pending")
    amount_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reply: Mapped[str] = mapped_column(Text, default="")
    created: Mapped[datetime] = mapped_column(DateTime, default=now)

class PartnerReport(Base):
    __tablename__ = "growa_partner_reports"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    title: Mapped[str] = mapped_column(String(140))
    period: Mapped[str] = mapped_column(String(80))
    source: Mapped[str] = mapped_column(String(250))
    body: Mapped[str] = mapped_column(Text)
    created: Mapped[datetime] = mapped_column(DateTime, default=now)

def provision_owner_workspace(db, account, grant):
    if grant.sandbox_partner_id:
        return
    row = db.scalar(select(Partner).where(Partner.account_id == account.id))
    if row and row.status == "approved":
        return  # Preserve any existing, genuinely approved business.
    if row is None:
        row = Partner(account_id=account.id, name="Growa · Espacio de pruebas", category="tourism",
                      area="centro", address="Mazatlán · Entorno privado", contact="Owner workspace",
                      description="Espacio privado para probar y editar la experiencia de proveedores.",
                      credentials="Private owner sandbox; no public certification claimed.")
        db.add(row)
    row.status="approved"
    row.review_note="Private owner testing only; not a public provider approval."
    row.reviewed=now()
    row.reviewer_id=account.id
    db.flush()
    grant.sandbox_partner_id=row.id


def sandbox_ids(db):
    return set(db.scalars(select(PlatformOwner.sandbox_partner_id).where(PlatformOwner.sandbox_partner_id.is_not(None))).all())


def partner_for(account_id):
    with SessionLocal() as db:
        return db.scalar(select(Partner).where(Partner.account_id == account_id))

def google_linked(db, account):
    return db.scalar(select(MarketGoogleIdentity.subject).where(MarketGoogleIdentity.account_id == account.id)) is not None

def own(db, account, approved=False):
    row = db.scalar(select(Partner).where(Partner.account_id == account.id))
    if not row: raise HTTPException(404, "Register your business first.")
    if approved and row.status != "approved": raise HTTPException(403, "Your business must be approved by Growa.")
    return row

def view(p, private=False):
    result = {k:getattr(p,k) for k in ("id","name","category","area","address","website","description","status")}
    result["photo"] = "/api/partners/photo/"+p.id if p.photo else ""
    if private:
        result.update(contact=p.contact, credentials=p.credentials, review_note=p.review_note,
                      submitted=p.submitted.isoformat()+"Z", review_target=(p.submitted+timedelta(days=REVIEW_DAYS)).isoformat()+"Z")
    return result

def offer_view(o):
    state = "paused" if o.status=="paused" else ("upcoming" if o.starts>mx_date() else "expired" if o.ends<mx_date() else "active")
    return dict(id=o.id,title=o.title,description=o.description,price_cents=o.price_cents,starts=str(o.starts),ends=str(o.ends),status=state)

def quote_view(q):
    return dict(id=q.id,partner_id=q.partner_id,service=q.service,visit_date=str(q.visit_date),guests=q.guests,state=q.state,amount_cents=q.amount_cents,reply=q.reply,created=q.created.isoformat()+"Z")

class Application(BaseModel):
    name: str = Field(min_length=2,max_length=120)
    category: Literal["medical","tourism","restaurant","hotel","transport"]
    area: Literal["centro","zona-dorada","reforma","cerritos","other"]
    address: str = Field(min_length=5,max_length=200)
    contact: str = Field(min_length=5,max_length=180)
    website: str = Field(default="",max_length=250)
    credentials: str = Field(min_length=5,max_length=1500)
    description: str = Field(min_length=10,max_length=1200)

def clean_site(site):
    if site and not re.fullmatch(r"https://[^\s<>]+",site): raise HTTPException(422,"Use an HTTPS website address.")
    return site

@router.get("/me")
def me(account: MarketAccount=Depends(member)):
    with SessionLocal() as db:
        p=db.scalar(select(Partner).where(Partner.account_id==account.id))
        return {"account":account.display_name,"editor":is_editor(account,db),"owner":is_owner(account,db),"sandbox":bool(p and p.id in sandbox_ids(db)),"google":google_linked(db,account),"business":view(p,True) if p else None,"review_days":REVIEW_DAYS}

@router.put("/application", dependencies=[Depends(csrf)])
def apply(data:Application, request:Request, account:MarketAccount=Depends(member)):
    attempt(request,"partner-application",10)
    with SessionLocal.begin() as db:
        if not google_linked(db,account): raise HTTPException(403,"Connect a verified Google account first.")
        p=db.scalar(select(Partner).where(Partner.account_id==account.id))
        if p and p.status=="approved": raise HTTPException(409,"Your approved business is managed in your workspace.")
        if p and p.status=="pending": raise HTTPException(409,"Your application is already under review.")
        values=data.model_dump()
        values["website"]=clean_site(data.website)
        if p is None:
            p=Partner(account_id=account.id,**values)
            db.add(p)
        else:
            for k,v in values.items(): setattr(p,k,v)
        p.status="pending";p.submitted=now();p.review_note="";p.reviewed=None;p.reviewer_id=None
        db.flush()
        return view(p,True)

@router.get("/review")
def review(account:MarketAccount=Depends(editor)):
    with SessionLocal() as db:
        private = sandbox_ids(db)
        return [view(p,True) for p in db.scalars(select(Partner).order_by(Partner.submitted.desc())).all() if p.id not in private]

class Decision(BaseModel):
    status: Literal["approved","changes","rejected","suspended"]
    note: str = Field(min_length=3,max_length=1000)

@router.patch("/review/{pid}", dependencies=[Depends(csrf)])
def decide(pid:str,data:Decision,account:MarketAccount=Depends(editor)):
    with SessionLocal.begin() as db:
        p=db.get(Partner,pid)
        if not p: raise HTTPException(404,"Business not found.")
        p.status=data.status;p.review_note=data.note;p.reviewed=now();p.reviewer_id=account.id
        return view(p,True)

class ProfileInput(BaseModel):
    description: str=Field(min_length=10,max_length=1200)
    website: str=Field(default="",max_length=250)
    photo: str | None=Field(default=None,max_length=1400000)
    name: str | None=Field(default=None,min_length=2,max_length=120)
    category: Literal["medical","tourism","restaurant","hotel","transport"] | None=None
    area: Literal["centro","zona-dorada","reforma","cerritos","other"] | None=None

@router.patch("/profile", dependencies=[Depends(csrf)])
def profile(data:ProfileInput, account:MarketAccount=Depends(member)):
    with SessionLocal.begin() as db:
        p=own(db,account,True)
        p.description=data.description;p.website=clean_site(data.website)
        if any(v is not None for v in (data.name,data.category,data.area)):
            if p.id not in sandbox_ids(db) or not is_owner(account,db):
                raise HTTPException(403,"Identity changes require review.")
            for key in ("name","category","area"):
                if getattr(data,key) is not None: setattr(p,key,getattr(data,key))
        if data.photo is not None:
            if not data.photo: p.photo=""
            else:
                try:
                    raw=base64.b64decode(data.photo,validate=True)
                    if len(raw)>1000000: raise ValueError()
                    im=Image.open(io.BytesIO(raw))
                    if im.format not in {"JPEG","PNG","WEBP"} or im.width*im.height>12000000: raise ValueError()
                    im.thumbnail((1400,1000));out=io.BytesIO();im.convert("RGB").save(out,format="JPEG",quality=83)
                    p.photo=base64.b64encode(out.getvalue()).decode()
                except Exception as e: raise HTTPException(422,"Use a valid JPG, PNG or WEBP image under 1 MB.") from e
        return view(p,True)

@router.get("/photo/{pid}")
def photo(pid:str, account:MarketAccount=Depends(member)):
    with SessionLocal() as db:
        p=db.get(Partner,pid)
        if not p or not p.photo or (p.status!="approved" and p.account_id!=account.id and not is_editor(account,db)): raise HTTPException(404)
        if p.id in sandbox_ids(db) and p.account_id != account.id: raise HTTPException(404)
        return Response(base64.b64decode(p.photo),media_type="image/jpeg",headers={"Cache-Control":"private, no-store"})

class OfferInput(BaseModel):
    title: str=Field(min_length=3,max_length=120)
    description: str=Field(min_length=10,max_length=1500)
    price_cents:int=Field(ge=0,le=100000000)
    starts:date
    ends:date

@router.post("/offers", dependencies=[Depends(csrf)])
def create_offer(data:OfferInput,account:MarketAccount=Depends(member)):
    if data.ends<data.starts or data.ends<mx_date(): raise HTTPException(422,"Choose a valid date range.")
    with SessionLocal.begin() as db:
        p=own(db,account,True);o=PartnerOffer(partner_id=p.id,**data.model_dump());db.add(o);db.flush();return offer_view(o)

@router.put("/offers/{oid}", dependencies=[Depends(csrf)])
def edit_offer(oid:str,data:OfferInput,account:MarketAccount=Depends(member)):
    if data.ends<data.starts or data.ends<mx_date(): raise HTTPException(422,"Choose a valid date range.")
    with SessionLocal.begin() as db:
        p=own(db,account,True);o=db.get(PartnerOffer,oid)
        if not o or o.partner_id!=p.id: raise HTTPException(404)
        for key,value in data.model_dump().items(): setattr(o,key,value)
        return offer_view(o)

class OfferState(BaseModel):
    paused:bool

@router.patch("/offers/{oid}", dependencies=[Depends(csrf)])
def pause_offer(oid:str,data:OfferState,account:MarketAccount=Depends(member)):
    with SessionLocal.begin() as db:
        p=own(db,account,True);o=db.get(PartnerOffer,oid)
        if not o or o.partner_id!=p.id: raise HTTPException(404)
        o.status="paused" if data.paused else "scheduled";return offer_view(o)

@router.get("/directory")
def public_directory(account:MarketAccount=Depends(member)):
    with SessionLocal() as db:
        rows=db.scalars(select(Partner).where(Partner.status=="approved").order_by(Partner.name)).all()
        offers=db.scalars(select(PartnerOffer).where(PartnerOffer.status!="paused",PartnerOffer.starts<=mx_date(),PartnerOffer.ends>=mx_date())).all()
        private = sandbox_ids(db)
        return [{**view(p),"sandbox":p.id in private,"offers":[offer_view(o) for o in offers if o.partner_id==p.id]}
                for p in rows if p.id not in private or p.account_id==account.id]

class QuoteInput(BaseModel):
    partner_id:str=Field(min_length=32,max_length=32)
    offer_id:str|None=None
    visit_date:date
    guests:int=Field(ge=1,le=20)
    service:str=Field(min_length=3,max_length=120)

@router.post("/requests", dependencies=[Depends(csrf)])
def request_quote(data:QuoteInput,request:Request,account:MarketAccount=Depends(member)):
    attempt(request,"partner-quote",20)
    if data.visit_date<mx_date(): raise HTTPException(422,"Choose a future visit date.")
    with SessionLocal.begin() as db:
        p=db.get(Partner,data.partner_id)
        private = bool(p and p.id in sandbox_ids(db))
        test_self = bool(private and p.account_id==account.id and is_owner(account,db))
        if not p or p.status!="approved" or (private and not test_self) or (p.account_id==account.id and not test_self):
            raise HTTPException(404,"Provider unavailable.")
        if data.offer_id:
            o=db.get(PartnerOffer,data.offer_id)
            if not o or o.partner_id!=p.id or offer_view(o)["status"]!="active": raise HTTPException(422,"Offer unavailable.")
            service=o.title
        else: service=data.service
        q=PartnerQuote(partner_id=p.id,visitor_id=account.id,offer_id=data.offer_id,service=service,visit_date=data.visit_date,guests=data.guests)
        db.add(q);db.flush();return quote_view(q)

@router.get("/requests/mine")
def my_requests(account:MarketAccount=Depends(member)):
    with SessionLocal() as db:
        return [{**quote_view(q),"business":db.get(Partner,q.partner_id).name} for q in db.scalars(select(PartnerQuote).where(PartnerQuote.visitor_id==account.id).order_by(PartnerQuote.created.desc())).all()]

class Answer(BaseModel):
    state:Literal["quoted","declined"]
    amount_cents:int|None=Field(default=None,ge=0,le=100000000)
    reply:str=Field(min_length=3,max_length=1500)

@router.patch("/requests/{qid}", dependencies=[Depends(csrf)])
def answer(qid:str,data:Answer,account:MarketAccount=Depends(member)):
    if data.state=="quoted" and data.amount_cents is None: raise HTTPException(422,"Enter a total quote.")
    with SessionLocal.begin() as db:
        p=own(db,account,True);q=db.get(PartnerQuote,qid)
        if not q or q.partner_id!=p.id: raise HTTPException(404)
        q.state=data.state;q.amount_cents=data.amount_cents if data.state=="quoted" else None;q.reply=data.reply
        return quote_view(q)

class ReportInput(BaseModel):
    title:str=Field(min_length=3,max_length=140)
    period:str=Field(min_length=3,max_length=80)
    source:str=Field(min_length=5,max_length=250)
    body:str=Field(min_length=10,max_length=12000)

@router.post("/reports", dependencies=[Depends(csrf)])
def publish_report(data:ReportInput,account:MarketAccount=Depends(editor)):
    with SessionLocal.begin() as db:
        r=PartnerReport(**data.model_dump());db.add(r);db.flush();return {"id":r.id}

@router.get("/dashboard")
def dashboard(account:MarketAccount=Depends(member)):
    with SessionLocal() as db:
        p=own(db,account,True)
        quotes=db.scalars(select(PartnerQuote).where(PartnerQuote.partner_id==p.id).order_by(PartnerQuote.created.desc())).all()
        offers=db.scalars(select(PartnerOffer).where(PartnerOffer.partner_id==p.id).order_by(PartnerOffer.starts.desc())).all()
        months=Counter(str(q.visit_date)[:7] for q in quotes)
        sectors={"medical":{"medical","dental","diagnostics","pharmacies","rehab"},"tourism":{"restaurants","cafes","bars","lodging"},"restaurant":{"restaurants","cafes","bars"},"hotel":{"lodging"},"transport":set()}
        counts=Counter(x["zone"] for x in directory().values() if x["category"] in sectors[p.category])
        reports=db.scalars(select(PartnerReport).order_by(PartnerReport.created.desc()).limit(30)).all()
        return {"today":str(mx_date()),"business":view(p,True),"offers":[offer_view(o) for o in offers],"requests":[quote_view(q) for q in quotes],"metrics":{"requests":len(quotes),"pending":sum(q.state=="pending" for q in quotes),"quoted":sum(q.state=="quoted" for q in quotes),"quoted_cents":sum(q.amount_cents or 0 for q in quotes if q.state=="quoted"),"visit_months":dict(sorted(months.items())),"supply":dict(counts),"tourist_arrivals":None},"reports":[{"id":r.id,"title":r.title,"period":r.period,"source":r.source,"body":r.body} for r in reports]}
