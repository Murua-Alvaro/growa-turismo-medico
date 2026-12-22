"""Local business reviews, promotions and the public travel community."""
from datetime import date, datetime
from functools import lru_cache
import json
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Text, delete, func, select
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base, ROOT, SessionLocal, now, sqlite, uid
from .marketplace_auth import is_editor, MarketAccount, attempt, csrf, editor, member, optional_member

router = APIRouter(prefix="/api/marketplace", tags=["Local marketplace"])
BusinessId = Annotated[str, Path(pattern=r"^[0-9]{1,20}$")]
RecordId = Annotated[str, Path(pattern=r"^[a-f0-9]{32}$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=120)]
Copy = Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=2400)]


class MarketReview(Base):
    __tablename__ = "market_reviews"
    business_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    author_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), primary_key=True)
    score: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(Text, default="")
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (CheckConstraint("score BETWEEN 0 AND 5", name="market_review_score_range"),)


class MarketPost(Base):
    __tablename__ = "market_posts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    author_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"))
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("market_posts.id"), index=True)
    kind: Mapped[str] = mapped_column(String(12))
    title: Mapped[str] = mapped_column(String(120), default="")
    body: Mapped[str] = mapped_column(Text)
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (Index("market_posts_feed", "kind", "created_at"),)


class MarketPostLike(Base):
    __tablename__ = "market_post_likes"
    post_id: Mapped[str] = mapped_column(ForeignKey("market_posts.id", ondelete="CASCADE"), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id", ondelete="CASCADE"), primary_key=True)


class MarketClaim(Base):
    __tablename__ = "market_claims"
    business_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), primary_key=True)
    contact: Mapped[str] = mapped_column(String(160))
    proof: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(12), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class MarketOwner(Base):
    __tablename__ = "market_owners"
    business_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), index=True)


class MarketPromotion(Base):
    __tablename__ = "market_promotions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    business_id: Mapped[str] = mapped_column(ForeignKey("market_owners.business_id"), index=True)
    author_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    starts_on: Mapped[date] = mapped_column(Date)
    ends_on: Mapped[date] = mapped_column(Date)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (CheckConstraint("starts_on <= ends_on", name="market_promotion_date_order"),)


@lru_cache(maxsize=1)
def directory() -> dict:
    payload = json.loads((ROOT / "static" / "marketplace-services.json").read_text(encoding="utf-8"))
    return {key: {"id": key, "name": name, "zone": zone, "category": category,
                  "address": address, "longitude": lng, "latitude": lat}
            for key, name, zone, category, address, lng, lat in payload["places"]}


def business(business_id: str) -> dict:
    record = directory().get(business_id)
    if record is None:
        raise HTTPException(404, "Business not found in the local directory.")
    return record


def mx_date() -> date:
    return datetime.now(ZoneInfo("America/Mazatlan")).date()


def timestamp(value: datetime) -> str:
    return value.isoformat(timespec="seconds") + "Z"


def score_view(average, count: int) -> dict:
    return {"score": round(float(average), 1) if count else None, "count": count}


def displayed_reviews():
    own_business = select(MarketOwner.business_id).where(MarketOwner.business_id == MarketReview.business_id,
                                                        MarketOwner.account_id == MarketReview.author_id)
    return MarketReview.hidden.is_(False), ~own_business.exists()


def publication(post: MarketPost, author: str) -> dict:
    return {"id": post.id, "title": post.title, "body": post.body,
            "author": author, "created_at": timestamp(post.created_at)}


def promotion_view(row: MarketPromotion) -> dict:
    return {"id": row.id, "business_id": row.business_id, "title": row.title, "body": row.body,
            "starts_on": row.starts_on, "ends_on": row.ends_on, "enabled": row.enabled}


@router.get("/ratings")
def ratings(ids: str = Query(max_length=840, pattern=r"^[0-9,]+$")):
    keys = ids.split(",")
    if len(keys) > 40:
        raise HTTPException(422, "Choose up to 40 businesses.")
    with SessionLocal() as db:
        rows = db.execute(select(MarketReview.business_id, func.avg(MarketReview.score), func.count())
                          .where(MarketReview.business_id.in_(keys), *displayed_reviews())
                          .group_by(MarketReview.business_id))
        return {key: score_view(average, count) for key, average, count in rows}


@router.get("/businesses/{business_id}")
def business_page(business_id: BusinessId, offset: int = Query(0, ge=0, le=10000),
                  account: MarketAccount | None = Depends(optional_member)):
    record = business(business_id)
    day = mx_date()
    with SessionLocal() as db:
        visible = (MarketReview.business_id == business_id, *displayed_reviews())
        average, count = db.execute(select(func.avg(MarketReview.score), func.count()).where(*visible)).one()
        reviews = db.execute(select(MarketReview, MarketAccount.display_name)
                             .join(MarketAccount).where(*visible)
                             .order_by(MarketReview.updated_at.desc(), MarketReview.author_id)
                             .offset(offset).limit(20)).all()
        promotions = db.scalars(select(MarketPromotion).where(
            MarketPromotion.business_id == business_id, MarketPromotion.enabled.is_(True),
            MarketPromotion.starts_on <= day, MarketPromotion.ends_on >= day
        ).order_by(MarketPromotion.ends_on, MarketPromotion.id).limit(20)).all()
        mine = db.get(MarketReview, (business_id, account.id)) if account else None
        return {**record, "rating": score_view(average, count),
                "reviews": [{"author": name, "score": row.score, "body": row.body,
                             "updated_at": timestamp(row.updated_at),
                             **({"moderation_id": row.author_id} if account and is_editor(account) else {})}
                            for row, name in reviews],
                "next_offset": offset + 20 if offset + 20 < count else None,
                "my_review": {"score": mine.score, "body": mine.body} if mine and not mine.hidden else None,
                "promotions": [promotion_view(row) for row in promotions]}


class ReviewInput(BaseModel):
    score: int = Field(strict=True, ge=0, le=5)
    body: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1400)] = ""


@router.put("/businesses/{business_id}/review", dependencies=[Depends(csrf)])
def review_business(business_id: BusinessId, body: ReviewInput, request: Request,
                    account: MarketAccount = Depends(member)):
    attempt(request, f"review-{account.id}", 30)
    business(business_id)
    try:
        with SessionLocal.begin() as db:
            owner = db.get(MarketOwner, business_id)
            if owner and owner.account_id == account.id:
                raise HTTPException(403, "Owners cannot rate their own business.")
            row = db.get(MarketReview, (business_id, account.id))
            if row is None:
                row = MarketReview(business_id=business_id, author_id=account.id)
                db.add(row)
            elif row.hidden:
                raise HTTPException(403, "This review was removed by a Growa editor.")
            row.score, row.body, row.updated_at = body.score, body.body, now()
    except IntegrityError as error:
        raise HTTPException(409, "The review changed. Refresh and try again.") from error
    return {"ok": True}


@router.patch("/editor/businesses/{business_id}/reviews/{account_id}", dependencies=[Depends(csrf)])
def hide_review(business_id: BusinessId, account_id: RecordId, _account: MarketAccount = Depends(editor)):
    with SessionLocal.begin() as db:
        row = db.get(MarketReview, (business_id, account_id))
        if row is None:
            raise HTTPException(404, "Review not found.")
        row.hidden = True
    return {"ok": True}


@router.get("/feed")
def feed(kind: Literal["forum", "news"] = "forum", offset: int = Query(0, ge=0, le=10000)):
    with SessionLocal() as db:
        rows = db.execute(select(MarketPost, MarketAccount.display_name)
                          .join(MarketAccount).where(MarketPost.kind == kind, MarketPost.hidden.is_(False))
                          .order_by(MarketPost.created_at.desc(), MarketPost.id.desc()).offset(offset).limit(21)).all()
        return {"items": [publication(post, author) for post, author in rows[:20]],
                "next_offset": offset + 20 if len(rows) > 20 else None}


def public_thread(db, thread_id: str):
    post = db.get(MarketPost, thread_id)
    if post is None or post.kind != "forum" or post.hidden:
        raise HTTPException(404, "Discussion not found.")
    return post


@router.get("/community/activity")
def community_activity(
    ids: Annotated[str, Query(max_length=659, pattern=r"^[a-f0-9]{32}(,[a-f0-9]{32}){0,19}$")],
    account: MarketAccount | None = Depends(optional_member),
):
    with SessionLocal() as db:
        visible_ids = db.scalars(select(MarketPost.id).where(
            MarketPost.id.in_(ids.split(",")), MarketPost.kind == "forum", MarketPost.hidden.is_(False),
        )).all()
        likes = dict(db.execute(select(MarketPostLike.post_id, func.count()).where(
            MarketPostLike.post_id.in_(visible_ids),
        ).group_by(MarketPostLike.post_id)).all())
        replies = dict(db.execute(select(MarketPost.parent_id, func.count()).where(
            MarketPost.parent_id.in_(visible_ids), MarketPost.kind == "reply", MarketPost.hidden.is_(False),
        ).group_by(MarketPost.parent_id)).all())
        mine = set(db.scalars(select(MarketPostLike.post_id).where(
            MarketPostLike.post_id.in_(visible_ids), MarketPostLike.account_id == account.id,
        ))) if account else set()
        return {key: {"likes": likes.get(key, 0), "replies": replies.get(key, 0), "liked": key in mine}
                for key in visible_ids}


class LikeInput(BaseModel):
    liked: bool


@router.put("/threads/{thread_id}/like", dependencies=[Depends(csrf)])
def like_thread(thread_id: RecordId, body: LikeInput, request: Request, account: MarketAccount = Depends(member)):
    attempt(request, f"like-{account.id}", 90)
    insert = sqlite_insert if sqlite else postgres_insert
    with SessionLocal.begin() as db:
        public_thread(db, thread_id)
        if body.liked:
            db.execute(insert(MarketPostLike).values(post_id=thread_id, account_id=account.id).on_conflict_do_nothing())
        else:
            db.execute(delete(MarketPostLike).where(
                MarketPostLike.post_id == thread_id, MarketPostLike.account_id == account.id,
            ))
        count = db.scalar(select(func.count()).select_from(MarketPostLike).where(MarketPostLike.post_id == thread_id))
        return {"likes": count, "liked": body.liked}


@router.get("/threads/{thread_id}")
def discussion(thread_id: RecordId, offset: int = Query(0, ge=0, le=10000)):
    with SessionLocal() as db:
        post = public_thread(db, thread_id)
        author = db.get(MarketAccount, post.author_id).display_name
        replies = db.execute(select(MarketPost, MarketAccount.display_name)
                             .join(MarketAccount).where(MarketPost.parent_id == thread_id,
                                                        MarketPost.hidden.is_(False))
                             .order_by(MarketPost.created_at, MarketPost.id).offset(offset).limit(31)).all()
        return {"thread": publication(post, author),
                "replies": [publication(row, name) for row, name in replies[:30]],
                "next_offset": offset + 30 if len(replies) > 30 else None}


class PublicationInput(BaseModel):
    title: Title
    body: Copy


class ReplyInput(BaseModel):
    body: Copy


def write_post(account: MarketAccount, kind: str, body: str, title: str = "", parent_id: str | None = None):
    with SessionLocal.begin() as db:
        if parent_id:
            public_thread(db, parent_id)
        item = MarketPost(author_id=account.id, kind=kind, title=title, body=body, parent_id=parent_id)
        db.add(item)
        db.flush()
        return publication(item, account.display_name)


@router.post("/threads", status_code=201, dependencies=[Depends(csrf)])
def create_thread(body: PublicationInput, request: Request, account: MarketAccount = Depends(member)):
    attempt(request, f"thread-{account.id}", 8)
    return write_post(account, "forum", body.body, title=body.title)


@router.post("/threads/{thread_id}/replies", status_code=201, dependencies=[Depends(csrf)])
def reply(thread_id: RecordId, body: ReplyInput, request: Request, account: MarketAccount = Depends(member)):
    attempt(request, f"reply-{account.id}", 24)
    return write_post(account, "reply", body.body, parent_id=thread_id)


@router.post("/editor/news", status_code=201, dependencies=[Depends(csrf)])
def post_news(body: PublicationInput, account: MarketAccount = Depends(editor)):
    return write_post(account, "news", body.body, title=body.title)


@router.patch("/editor/posts/{post_id}", dependencies=[Depends(csrf)])
def hide_post(post_id: RecordId, _account: MarketAccount = Depends(editor)):
    with SessionLocal.begin() as db:
        row = db.get(MarketPost, post_id)
        if row is None:
            raise HTTPException(404, "Publication not found.")
        row.hidden = True
    return {"ok": True}


class ClaimInput(BaseModel):
    contact: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=160)]
    proof: Annotated[str, StringConstraints(strip_whitespace=True, min_length=8, max_length=800)]


@router.put("/owner/claims/{business_id}", dependencies=[Depends(csrf)])
def submit_claim(business_id: BusinessId, body: ClaimInput, request: Request,
                 account: MarketAccount = Depends(member)):
    attempt(request, f"claim-{account.id}", 8)
    business(business_id)
    try:
        with SessionLocal.begin() as db:
            if db.get(MarketOwner, business_id):
                raise HTTPException(409, "This listing already has a verified owner.")
            row = db.get(MarketClaim, (business_id, account.id), with_for_update=True)
            if row is None:
                row = MarketClaim(account_id=account.id, business_id=business_id)
                db.add(row)
            row.contact, row.proof, row.state, row.created_at = body.contact, body.proof, "pending", now()
    except IntegrityError as error:
        raise HTTPException(409, "Your request changed. Refresh and try again.") from error
    return {"state": "pending"}


@router.get("/owner")
def owner_dashboard(account: MarketAccount = Depends(member)):
    catalog = directory()
    with SessionLocal() as db:
        claims = db.scalars(select(MarketClaim).where(MarketClaim.account_id == account.id)
                            .order_by(MarketClaim.created_at.desc()).limit(50)).all()
        owned = db.scalars(select(MarketOwner).where(MarketOwner.account_id == account.id)).all()
        promotions = db.scalars(select(MarketPromotion).where(MarketPromotion.author_id == account.id)
                                .order_by(MarketPromotion.created_at.desc()).limit(50)).all()
        return {
            "claims": [{"business": catalog[row.business_id], "state": row.state} for row in claims
                       if row.business_id in catalog],
            "businesses": [catalog[row.business_id] for row in owned if row.business_id in catalog],
            "promotions": [promotion_view(row) for row in promotions if row.business_id in catalog],
        }


@router.get("/editor/claims")
def pending_claims(_account: MarketAccount = Depends(editor)):
    catalog = directory()
    with SessionLocal() as db:
        rows = db.execute(select(MarketClaim, MarketAccount.display_name).join(MarketAccount)
                          .where(MarketClaim.state == "pending").order_by(MarketClaim.created_at)
                          .limit(50)).all()
        return [{"business": catalog[row.business_id], "account_id": row.account_id, "name": name,
                 "contact": row.contact, "proof": row.proof} for row, name in rows if row.business_id in catalog]


class ClaimDecision(BaseModel):
    state: Literal["approved", "declined"]


@router.patch("/editor/claims/{business_id}/{account_id}", dependencies=[Depends(csrf)])
def decide_claim(business_id: BusinessId, account_id: RecordId, decision: ClaimDecision,
                 _account: MarketAccount = Depends(editor)):
    business(business_id)
    try:
        with SessionLocal.begin() as db:
            row = db.get(MarketClaim, (business_id, account_id), with_for_update=True)
            if row is None or row.state != "pending":
                raise HTTPException(409, "This request has already been decided.")
            row.state = decision.state
            if decision.state == "approved":
                if db.get(MarketOwner, business_id):
                    raise HTTPException(409, "This listing already has a verified owner.")
                db.add(MarketOwner(business_id=business_id, account_id=account_id))
                old_review = db.get(MarketReview, (business_id, account_id))
                if old_review:
                    old_review.hidden = True
    except IntegrityError as error:
        raise HTTPException(409, "This listing already has a verified owner.") from error
    return {"state": decision.state}


class PromotionInput(PublicationInput):
    starts_on: date
    ends_on: date


@router.post("/owner/businesses/{business_id}/promotions", status_code=201, dependencies=[Depends(csrf)])
def create_promotion(business_id: BusinessId, body: PromotionInput, request: Request,
                     account: MarketAccount = Depends(member)):
    attempt(request, f"offer-{account.id}", 12)
    business(business_id)
    if body.starts_on > body.ends_on or body.ends_on < mx_date():
        raise HTTPException(422, "Choose an end date on or after the start date and today.")
    with SessionLocal.begin() as db:
        owner = db.get(MarketOwner, business_id)
        if owner is None or owner.account_id != account.id:
            raise HTTPException(403, "Only the verified owner can publish offers for this business.")
        row = MarketPromotion(business_id=business_id, author_id=account.id, **body.model_dump())
        db.add(row)
        db.flush()
        return promotion_view(row)


class PromotionState(BaseModel):
    enabled: bool


@router.patch("/owner/promotions/{promotion_id}", dependencies=[Depends(csrf)])
def change_promotion(promotion_id: RecordId, body: PromotionState, account: MarketAccount = Depends(member)):
    with SessionLocal.begin() as db:
        row = db.get(MarketPromotion, promotion_id)
        if row is None or row.author_id != account.id:
            raise HTTPException(404, "Promotion not found.")
        owner = db.get(MarketOwner, row.business_id)
        if owner is None or owner.account_id != account.id:
            raise HTTPException(403, "Only the verified owner can change this promotion.")
        row.enabled = body.enabled
        return promotion_view(row)
