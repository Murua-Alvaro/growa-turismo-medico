"""Sessions for the public marketplace, isolated from medical and booking accounts."""
import hmac
import os
import re
import secrets
from collections import defaultdict, deque
from datetime import datetime, timedelta
from threading import Lock
from time import monotonic

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, mapped_column
from typing import Annotated

from .db import Base, PRODUCTION, SessionLocal, now, uid
from .security import hash_password, token_digest, verify_password

router = APIRouter(prefix="/api/marketplace", tags=["Marketplace accounts"])
SESSION = "growa_market_session"
CSRF = "growa_market_csrf"
SESSION_DAYS = 14
WINDOW = 3600
attempts = defaultdict(deque)
attempt_lock = Lock()
next_cleanup = 0
DUMMY_PASSWORD_HASH = hash_password(secrets.token_urlsafe(32))


class MarketAccount(Base):
    __tablename__ = "market_accounts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    username: Mapped[str] = mapped_column(String(180), unique=True)
    display_name: Mapped[str] = mapped_column(String(45))
    password_hash: Mapped[str] = mapped_column(Text)
    editor: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class MarketSession(Base):
    __tablename__ = "market_sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)


class PlatformOwner(Base):
    __tablename__ = "growa_platform_owners"
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), primary_key=True)
    verified_email: Mapped[str] = mapped_column(String(180))
    sandbox_partner_id: Mapped[str | None] = mapped_column(String(32), nullable=True, unique=True)


def owner_email():
    return os.getenv("GROWA_OWNER_EMAIL", "").strip().casefold()


def is_owner(account, db=None):
    if not account or not owner_email():
        return False
    if db is None:
        with SessionLocal() as session:
            return is_owner(account, session)
    grant = db.get(PlatformOwner, account.id)
    return bool(grant and grant.verified_email == owner_email())


def is_editor(account, db=None):
    return bool(account and (account.editor or is_owner(account, db)))


def attempt(request: Request, key: str, limit: int, seconds: int = WINDOW) -> None:
    global next_cleanup
    key = (request.client.host if request.client else "unknown", key)
    current = monotonic()
    with attempt_lock:
        if current >= next_cleanup:
            for old_key, values in list(attempts.items()):
                if values[-1] <= current - WINDOW:
                    del attempts[old_key]
            next_cleanup = current + 300
        recent = attempts[key]
        while recent and recent[0] <= current - seconds:
            recent.popleft()
        if len(recent) >= limit:
            raise HTTPException(429, "Too many attempts. Please try again later.")
        recent.append(current)


def same_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    expected = os.getenv("PUBLIC_BASE_URL", str(request.base_url)).rstrip("/")
    if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin != expected):
        raise HTTPException(403, "This request must come from Growa.")


def csrf(request: Request) -> None:
    same_origin(request)
    cookie = request.cookies.get(CSRF, "")
    header = request.headers.get("x-csrf-token", "")
    if not cookie or not header or not hmac.compare_digest(cookie.encode(), header.encode()):
        raise HTTPException(403, "Refresh your session and try again.")


def editor_email() -> str:
    return os.getenv("MARKET_EDITOR_EMAIL", "").strip().lower()


def active(account: MarketAccount) -> bool:
    return not account.editor or account.username == editor_email()


def optional_member(request: Request) -> MarketAccount | None:
    raw = request.cookies.get(SESSION)
    if not raw:
        return None
    with SessionLocal() as db:
        account = db.scalar(
            select(MarketAccount).join(MarketSession)
            .where(MarketSession.digest == token_digest(raw), MarketSession.expires_at > now())
        )
        return account if account and active(account) else None


def member(account: MarketAccount | None = Depends(optional_member)) -> MarketAccount:
    if account is None:
        raise HTTPException(401, "Sign in to continue.")
    return account


def editor(account: MarketAccount = Depends(member)) -> MarketAccount:
    if not is_editor(account):
        raise HTTPException(403, "This action requires a Growa editor.")
    return account


def profile(account: MarketAccount, db=None) -> dict:
    owner = is_owner(account, db)
    return {"name": account.display_name, "editor": bool(account.editor or owner), "owner": owner}


def sign_in(db, request: Request, response: Response, account: MarketAccount) -> dict:
    previous = request.cookies.get(SESSION)
    if previous:
        prior_session = db.get(MarketSession, token_digest(previous))
        if prior_session:
            db.delete(prior_session)
    raw = secrets.token_urlsafe(40)
    expires_at = now() + timedelta(days=SESSION_DAYS)
    db.add(MarketSession(digest=token_digest(raw), account_id=account.id, expires_at=expires_at))
    secure = PRODUCTION or os.getenv("PUBLIC_BASE_URL", "").startswith("https://")
    options = dict(max_age=SESSION_DAYS * 86400, secure=secure, samesite="lax", path="/")
    response.set_cookie(SESSION, raw, httponly=True, **options)
    response.set_cookie(CSRF, secrets.token_urlsafe(30), **options)
    return profile(account, db)


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=45)]
NewPassword = Annotated[str, StringConstraints(min_length=12, max_length=200)]


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=1, max_length=200)


class Registration(BaseModel):
    username: str = Field(min_length=3, max_length=24)
    name: Name
    password: NewPassword


class EditorSetup(BaseModel):
    token: str = Field(min_length=40, max_length=160)
    password: NewPassword


@router.get("/session")
def session_state(account: MarketAccount | None = Depends(optional_member)):
    return {"account": profile(account) if account else None}


@router.post("/register", status_code=201, dependencies=[Depends(same_origin)])
def register(body: Registration, request: Request, response: Response):
    attempt(request, "register", 6)
    username = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,23}", username):
        raise HTTPException(422, "Use 3–24 letters, numbers, hyphens or underscores.")
    if body.name.casefold() in {"growa", "growa team", "equipo growa"}:
        raise HTTPException(422, "Choose a different public name.")
    account = MarketAccount(username=username, display_name=body.name, password_hash=hash_password(body.password))
    try:
        with SessionLocal.begin() as db:
            db.add(account)
            db.flush()
            return sign_in(db, request, response, account)
    except IntegrityError as error:
        raise HTTPException(409, "That username is already in use.") from error


@router.post("/login", dependencies=[Depends(same_origin)])
def login(body: Credentials, request: Request, response: Response):
    attempt(request, "login", 15, 300)
    with SessionLocal.begin() as db:
        account = db.scalar(select(MarketAccount).where(MarketAccount.username == body.username.strip().lower()))
        valid = verify_password(account.password_hash if account else DUMMY_PASSWORD_HASH, body.password)
        if not account or not valid or not active(account):
            raise HTTPException(401, "The username or password is incorrect.")
        if is_owner(account, db):
            raise HTTPException(403, "Use verified Google sign-in for the owner account.")
        return sign_in(db, request, response, account)


@router.post("/editor/activate", status_code=201, dependencies=[Depends(same_origin)])
def activate_editor(body: EditorSetup, request: Request, response: Response):
    attempt(request, "editor-activation", 8)
    email = editor_email()
    digest = os.getenv("MARKET_EDITOR_SETUP_DIGEST", "")
    if not email or not digest or not hmac.compare_digest(digest, token_digest(body.token)):
        raise HTTPException(404, "This editor invitation is unavailable.")
    try:
        with SessionLocal.begin() as db:
            if db.scalar(select(MarketAccount.id).where(MarketAccount.username == email)):
                raise HTTPException(409, "This editor account is already active. Sign in to continue.")
            account = MarketAccount(username=email, display_name="Growa Team", editor=True,
                                    password_hash=hash_password(body.password))
            db.add(account)
            db.flush()
            return sign_in(db, request, response, account)
    except IntegrityError as error:
        raise HTTPException(409, "This editor account is already active.") from error


@router.post("/logout", dependencies=[Depends(csrf)])
def logout(request: Request, response: Response):
    with SessionLocal.begin() as db:
        record = db.get(MarketSession, token_digest(request.cookies.get(SESSION, "")))
        if record:
            db.delete(record)
    response.delete_cookie(SESSION, path="/")
    response.delete_cookie(CSRF, path="/")
    return {"ok": True}
