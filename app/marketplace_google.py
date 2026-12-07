"""Google Identity Services for the public marketplace."""
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta
from functools import partial
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from pydantic import BaseModel
from sqlalchemy import DateTime, ForeignKey, String, delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base, PRODUCTION, SessionLocal, now
from .marketplace_auth import (
    DUMMY_PASSWORD_HASH, MarketAccount, MarketSession, PlatformOwner, owner_email, active, attempt, csrf, optional_member, same_origin, sign_in,
)
from .security import token_digest

router = APIRouter(prefix="/api/marketplace/google", tags=["Marketplace accounts"])
CHALLENGE_COOKIE = "growa_market_google"
CHALLENGE_SECONDS = 300


class MarketGoogleIdentity(Base):
    __tablename__ = "market_google_identities"
    subject: Mapped[str] = mapped_column(String(255), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("market_accounts.id"), unique=True)


class MarketGoogleChallenge(Base):
    __tablename__ = "market_google_challenges"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str | None] = mapped_column(ForeignKey("market_accounts.id"), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)


def client_id() -> str:
    return os.getenv("MARKET_GOOGLE_CLIENT_ID", "").strip()


@router.get("/status")
def google_status(account: MarketAccount | None = Depends(optional_member)):
    configured = bool(client_id())
    linked = False
    if configured and account:
        with SessionLocal() as db:
            linked = bool(db.scalar(select(MarketGoogleIdentity.subject)
                                    .where(MarketGoogleIdentity.account_id == account.id)))
    return {"configured": configured, "linked": linked}


class ChallengeInput(BaseModel):
    mode: Literal["signin", "link"] = "signin"


@router.post("/challenge", dependencies=[Depends(same_origin)])
def issue_challenge(body: ChallengeInput, request: Request, response: Response,
                    account: MarketAccount | None = Depends(optional_member)):
    configured_id = client_id()
    if not configured_id:
        raise HTTPException(503, "Google sign-in is temporarily unavailable.")
    attempt(request, "google-challenge", 30, CHALLENGE_SECONDS)
    account_id = None
    if body.mode == "link":
        if account is None:
            raise HTTPException(401, "Sign in to your Growa account first.")
        csrf(request)
        account_id = account.id
    raw = secrets.token_urlsafe(32)
    secure = PRODUCTION or os.getenv("PUBLIC_BASE_URL", "").startswith("https://")
    previous = request.cookies.get(CHALLENGE_COOKIE)
    with SessionLocal.begin() as db:
        db.execute(delete(MarketGoogleChallenge).where(MarketGoogleChallenge.expires_at <= now()))
        if previous:
            db.execute(delete(MarketGoogleChallenge).where(MarketGoogleChallenge.digest == token_digest(previous)))
        db.add(MarketGoogleChallenge(digest=token_digest(raw), account_id=account_id,
                                    expires_at=now() + timedelta(seconds=CHALLENGE_SECONDS)))
    response.set_cookie(CHALLENGE_COOKIE, raw, max_age=CHALLENGE_SECONDS, httponly=True, secure=secure,
                        samesite="lax", path="/api/marketplace/google")
    return {"client_id": configured_id, "nonce": raw, "expires_in": CHALLENGE_SECONDS}


def verified_claims(credential: str, configured_id: str) -> dict:
    try:
        return id_token.verify_oauth2_token(credential, partial(GoogleRequest(), timeout=8), configured_id)
    except TransportError as error:
        raise HTTPException(503, "Google could not be reached. Try again in a moment.") from error
    except (ValueError, GoogleAuthError) as error:
        raise HTTPException(401, "Google could not verify this sign-in.") from error


def google_display_name(claims: dict) -> str:
    candidate = " ".join(str(claims.get("given_name", "")).split())[:45]
    if not candidate or candidate.casefold() in {"growa", "growa team", "equipo growa"}:
        return "Traveler"
    return candidate


class CredentialInput(BaseModel):
    credential: str


@router.post("/session", dependencies=[Depends(same_origin)])
def google_session(body: CredentialInput, request: Request, response: Response,
                   signed_in: MarketAccount | None = Depends(optional_member)):
    configured_id = client_id()
    if not configured_id:
        raise HTTPException(503, "Google sign-in is temporarily unavailable.")
    attempt(request, "google-signin", 20, CHALLENGE_SECONDS)
    raw = request.cookies.get(CHALLENGE_COOKIE, "")
    if not raw or not 1 <= len(body.credential) <= 12000:
        raise HTTPException(401, "Open Google sign-in again to continue.")
    digest = token_digest(raw)
    with SessionLocal() as db:
        pending = db.get(MarketGoogleChallenge, digest)
        if pending is None or pending.expires_at <= now():
            raise HTTPException(401, "Your Google sign-in expired. Open it again.")
        linked_account = pending.account_id
    if linked_account:
        if signed_in is None or signed_in.id != linked_account:
            raise HTTPException(403, "Sign in to the original Growa account first.")
        csrf(request)

    claims = verified_claims(body.credential, configured_id)
    nonce, subject, email = claims.get("nonce"), claims.get("sub"), claims.get("email")
    if (not isinstance(nonce, str) or not hmac.compare_digest(nonce.encode(), raw.encode())
            or not isinstance(subject, str) or not re.fullmatch(r"[\x21-\x7E]{1,255}", subject)
            or not isinstance(email, str) or claims.get("email_verified") is not True):
        raise HTTPException(401, "Google did not verify the identity for this request.")
    try:
        with SessionLocal.begin() as db:
            consumed = db.execute(delete(MarketGoogleChallenge).where(
                MarketGoogleChallenge.digest == digest, MarketGoogleChallenge.expires_at > now()
            )).rowcount
            if not consumed:
                raise HTTPException(401, "This Google sign-in has already been used.")
            identity = db.get(MarketGoogleIdentity, subject)
            if linked_account:
                account = db.get(MarketAccount, linked_account)
                if account.editor and account.username.casefold() != email.casefold():
                    raise HTTPException(403, "Use the Google account for your Growa editor email.")
                if identity and identity.account_id != linked_account:
                    raise HTTPException(409, "This Google account is already connected to another Growa account.")
                if identity is None:
                    db.add(MarketGoogleIdentity(subject=subject, account_id=linked_account))
            elif identity:
                account = db.get(MarketAccount, identity.account_id)
            else:
                account = MarketAccount(username="google:" + token_digest(subject), display_name=google_display_name(claims),
                                        password_hash=DUMMY_PASSWORD_HASH)
                db.add(account)
                db.flush()
                db.add(MarketGoogleIdentity(subject=subject, account_id=account.id))
            if account is None or not active(account):
                raise HTTPException(403, "This Growa account is no longer active.")
            # Grant the specifically authorized owner only after Google's signature,
            # audience, nonce and verified email have all been validated.
            if owner_email() and email.strip().casefold() == owner_email() and email.lower().endswith("@gmail.com"):
                from .partners import provision_owner_workspace
                grant = db.get(PlatformOwner, account.id)
                if grant is None:
                    grant = PlatformOwner(account_id=account.id, verified_email=owner_email())
                    db.add(grant)
                    # Existing password sessions must not inherit elevated permissions.
                    db.execute(delete(MarketSession).where(MarketSession.account_id == account.id))
                grant.verified_email = owner_email()
                provision_owner_workspace(db, account, grant)
                db.flush()
            response.delete_cookie(CHALLENGE_COOKIE, path="/api/marketplace/google")
            return sign_in(db, request, response, account)
    except IntegrityError as error:
        raise HTTPException(409, "This Growa account already has a Google account connected. Open sign-in again.") from error
