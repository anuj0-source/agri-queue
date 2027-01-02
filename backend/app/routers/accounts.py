"""Account activation, credential rotation and authenticator enrolment."""
import hashlib
import secrets
import time
import pyotp
from fastapi import BackgroundTasks, APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update, delete, func, String, cast, case, or_
from sqlalchemy.exc import IntegrityError
from app.core.config import get_settings
from app.models.audit import AuditEvent
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.rate_limit import rate_limit
from app.core.security import hash_password, verify_password
from app.core.responses import ok_response
from app.core.vault import seal, reveal
from app.models.student import StudentIdentity, Enrolment
from app.models.workflows import Access, ActivationMail, MailReset, EmailChange
from app.models.user import User
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/accounts", tags=["Account security"])


def digest(value):
    return hashlib.sha256(value.strip().encode()).hexdigest()


def provision(db, identity):
    if not db.scalar(select(User.id).where(User.student_identity_id == identity.id)):
        user = User(student_identity_id=identity.id, role="STUDENT", is_active=False,
                    email=f"pending-{identity.id}@activation.invalid", full_name=identity.full_name,
                    password_hash="!pending")
        db.add(user)
        db.flush()
        return user


def backfill(db):
    missing = select(StudentIdentity).where(~select(User.id).where(
        User.student_identity_id == StudentIdentity.id).exists())
    for identity in db.scalars(missing):
        provision(db, identity)
    db.commit()


def account(db, user):
    row = db.get(Access, user.id)
    if not row:
        row = Access(user_id=user.id)
        db.add(row)
        db.flush()
    return row


def audit(db, actor, target, action):
    record_audit_event(db, actor_user_id=actor.id, actor_role=actor.role, entity_type="ACCOUNT",
                       entity_id=target.id, action=action, reason="Account security")


def verify_factor(db, access, code, setup=False):
    secret = access.pending if setup else access.secret
    if not secret and not setup:
        return
    step = int(time.time()) // 30
    if not secret or not code.isascii() or not pyotp.TOTP(reveal(secret)).verify(code):
        raise HTTPException(401, "Enter the current six-digit authenticator code.")
    changed = db.execute(update(Access).where(Access.user_id == access.user_id, Access.last_step < step)
                         .values(last_step=step))
    if not changed.rowcount:
        raise HTTPException(401, "Code already used. Wait for the next code.")


class Issue(BaseModel):
    enrolment_id: int | None = None
    email: EmailStr | None = None


@router.post("/issue")
def issue(data: Issue, actor: User = Depends(require_roles("INSTITUTION_ADMIN", "AICTE_ADMIN")),
          db: Session = Depends(get_db)):
    if actor.role == "INSTITUTION_ADMIN":
        e = db.get(Enrolment, data.enrolment_id) if data.enrolment_id else None
        if not e or e.institution_id != actor.institution_id or e.enrolment_status not in ("ACTIVE", "COMPLETED"):
            raise HTTPException(403, "Select an active or completed admission at your institution.")
        first = db.scalar(select(Enrolment).where(Enrolment.student_identity_id == e.student_identity_id,
                          Enrolment.enrolment_status.in_(["ACTIVE", "COMPLETED"])).order_by(Enrolment.id))
        if first.institution_id != actor.institution_id:
            raise HTTPException(403, "Only the original admitting institution can issue activation codes.")
        user = db.scalar(select(User).where(User.student_identity_id == e.student_identity_id, User.role == "STUDENT"))
        if not user or user.password_hash != "!pending":
            raise HTTPException(409, "Account already set up. Use recovery or contact AICTE for a reset.")
    else:
        user = db.scalar(select(User).where(User.email == str(data.email).lower(), User.is_active.is_(True),
                                            User.role.in_(["STUDENT", "INSTITUTION_ADMIN"])))
        if not user:
            raise HTTPException(404, "No active student or institution account found.")
    queued = db.get(ActivationMail, user.id, with_for_update=True)
    if queued:
        db.delete(queued)
    access = account(db, user)
    code = secrets.token_urlsafe(24)
    access.token = digest(code)
    access.expires = int(time.time()) + 1800
    audit(db, actor, user, "RESET_ISSUED" if user.is_active else "ACTIVATION_ISSUED")
    db.commit()
    return ok_response(code)


class Credentials(BaseModel):
    password: str
    otp: str = ""
    next_password: str = ""


class Redeem(BaseModel):
    email: EmailStr
    code: str = Field(min_length=16, max_length=128)
    next_password: str


def password(value):
    if len(value) < 10 or len(value.encode()) > 72:
        raise HTTPException(422, "Choose at least 10 characters and no more than 72 bytes.")
    return hash_password(value)


def rotate(db, user, access, action):
    db.execute(delete(EmailChange).where(EmailChange.user_id == user.id))
    db.execute(delete(MailReset).where(MailReset.user_id == user.id))
    recovery = secrets.token_urlsafe(24)
    access.recovery = digest(recovery)
    access.version += 1
    access.token = access.pending = None
    audit(db, user, user, action)
    db.commit()
    return ok_response(recovery)


@router.post("/redeem", dependencies=[Depends(rate_limit(12, 60, "redeem"))])
def redeem(data: Redeem, db: Session = Depends(get_db)):
    email = data.email.lower()
    token = digest(data.code)
    access = db.scalar(select(Access).where((Access.token == token) | (Access.recovery == token)).with_for_update())
    invalid = HTTPException(400, "Invalid or expired code or incorrect account.")
    if not access:
        raise invalid
    user = db.get(User, access.user_id)
    activation = user.password_hash == "!pending"
    if activation and user.role == "INSTITUTION_ADMIN":
        if user.email != email or not user.institution or user.institution.approval_status != "APPROVED":
            raise invalid
    if activation and not user.email.endswith("@activation.invalid") and user.email != email:
        raise invalid
    if not activation and (not user.is_active or user.email != email):
        raise invalid
    is_recovery = access.recovery == token
    if not is_recovery and access.expires <= time.time():
        raise invalid
    if activation and db.scalar(select(User.id).where(User.email == email, User.id != user.id)):
        raise HTTPException(409, "Email already registered.")
    hashed = password(data.next_password)
    consumed = db.execute(update(Access).where(Access.user_id == user.id,
                          (Access.recovery if is_recovery else Access.token) == token)
                          .values(recovery=None, token=None))
    if not consumed.rowcount:
        raise invalid
    user.password_hash, user.email, user.is_active = hashed, email, True
    access.secret = None
    return rotate(db, user, access, "ACCOUNT_ACTIVATED" if activation else "PASSWORD_RESET")


@router.get("/security")
def security(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(Access, user.id)
    return ok_response({"mfa": bool(row and row.secret), "recovery": bool(row and row.recovery)})


@router.post("/security/{action}", dependencies=[Depends(rate_limit(12, 60, "account_security"))])
def configure(action: str, data: Credentials, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(400, "Incorrect current password.")
    access = account(db, user)
    if action=="setup" and not access.secret:
        key = pyotp.random_base32()
        access.pending = seal(key)
        db.commit()
        return ok_response(key)
    if action == "enable" and not access.secret:
        verify_factor(db, access, data.otp, setup=True)
        access.secret = access.pending
    else:
        verify_factor(db, access, data.otp)
        if action == "disable":
            access.secret = None
        elif action == "password":
            user.password_hash = password(data.next_password)
        elif action != "recovery":
            raise HTTPException(400, "Invalid action.")
    return rotate(db, user, access, "SECURITY_" + action.upper())


class Address(BaseModel):
    email: EmailStr


@router.post("/forgot", dependencies=[Depends(rate_limit(5, 300, "forgot"))])
def forgot(data: Address, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    from app.services.activation_mail import send_reset
    if not get_settings().mail_ready:
        raise HTTPException(503, "Outgoing email is unavailable. Use a recovery code.")
    user = db.scalar(select(User).where(User.email == data.email.lower(), User.is_active.is_(True)).with_for_update())
    if user:
        now = int(time.time())
        row = db.get(MailReset, user.id)
        if not row or row.expires <= now + 840:
            code = secrets.token_urlsafe(24)
            db.merge(MailReset(user_id=user.id, token=digest(code), expires=now+900))
            tasks.add_task(send_reset, user.email, code)
            db.commit()
    return ok_response(True)


class EmailReset(Redeem):
    otp: str = ""


@router.post("/reset-by-email", dependencies=[Depends(rate_limit(10, 300, "reset-mail"))])
def reset_by_email(data: EmailReset, db: Session = Depends(get_db)):
    invalid = HTTPException(400, "Invalid or expired reset code.")
    user = db.scalar(select(User).where(User.email == data.email.lower(), User.is_active.is_(True)).with_for_update())
    if not user:
        raise invalid
    token = digest(data.code)
    valid = (MailReset.user_id == user.id, MailReset.token == token, MailReset.expires > time.time())
    if not db.scalar(select(MailReset.user_id).where(*valid)):
        raise invalid
    access = account(db, user)
    verify_factor(db, access, data.otp)
    hashed = password(data.next_password)
    if not db.execute(delete(MailReset).where(*valid)).rowcount:
        raise invalid
    user.password_hash = hashed
    return rotate(db, user, access, "PASSWORD_RESET_BY_EMAIL")


def eligible():
    return select(func.min(Enrolment.id)).where(Enrolment.enrolment_status.in_(["ACTIVE","COMPLETED"])).group_by(
        Enrolment.student_identity_id)


@router.get("/invitations")
def invitations(search: str = "", state: str = "", page: int = 1,
                actor=Depends(require_roles("INSTITUTION_ADMIN")), db: Session = Depends(get_db)):
    latest = select(AuditEvent.entity_id, func.max(AuditEvent.id).label("last")).where(
        AuditEvent.entity_type == "ACCOUNT", AuditEvent.action.in_(
            ["ACTIVATION_EMAIL_SENT","ACTIVATION_EMAIL_FAILED","ACTIVATION_ISSUED"])
        ).group_by(AuditEvent.entity_id).subquery()
    status = case((User.password_hash != "!pending", "Activated"),
                  (ActivationMail.user_id.is_not(None), "Queued"),
                  (AuditEvent.action == "ACTIVATION_EMAIL_FAILED", "Failed"),
                  (Access.expires <= time.time(), "Expired"),
                  (AuditEvent.action == "ACTIVATION_EMAIL_SENT", "Sent"),
                  (AuditEvent.action == "ACTIVATION_ISSUED", "Manual"), else_="Unsent")
    query = select(Enrolment.id, Enrolment.institution_student_id.label("roll"), User.full_name.label("name"),
                   User.email, status.label("status")).join(User, User.student_identity_id == Enrolment.student_identity_id
                   ).outerjoin(ActivationMail, ActivationMail.user_id == User.id).outerjoin(Access, Access.user_id == User.id
                   ).outerjoin(latest, latest.c.entity_id == cast(User.id,String)).outerjoin(AuditEvent, AuditEvent.id == latest.c.last
                   ).where(Enrolment.institution_id == actor.institution_id, Enrolment.id.in_(eligible()), User.role == "STUDENT")
    if search.strip():
        term = f"%{search.strip()}%"
        query = query.where(or_(User.full_name.ilike(term), Enrolment.institution_student_id.ilike(term)))
    q = query.subquery()
    counts = dict(db.execute(select(q.c.status,func.count()).group_by(q.c.status)).all())
    rows = db.execute(select(q).where(q.c.status == state if state else True)
                      .order_by(q.c.id.desc()).offset(max(0,page-1)*15).limit(15)).mappings()
    return ok_response([{**r, "email": "" if r.status == "Activated" or r.email.endswith("@activation.invalid")
                         else r.email} for r in rows], {"counts":counts,"configured":get_settings().mail_ready})


class OptionalAddress(BaseModel):
    email: EmailStr | None = None


def _invitation_snapshot(db: Session, e: Enrolment, actor_institution_id: int) -> dict:
    first = db.scalar(
        select(Enrolment)
        .where(
            Enrolment.student_identity_id == e.student_identity_id,
            Enrolment.enrolment_status.in_(["ACTIVE", "COMPLETED"]),
        )
        .order_by(Enrolment.id)
    )
    is_eligible = bool(first and first.id == e.id and first.institution_id == actor_institution_id)
    user = db.scalar(
        select(User).where(
            User.student_identity_id == e.student_identity_id,
            User.role == "STUDENT",
        )
    )
    if not user:
        user = provision(db, e.student_identity)
        db.commit()

    if user.password_hash != "!pending":
        return {
            "id": e.id,
            "email": "",
            "has_email": False,
            "status": "Activated",
            "eligible": is_eligible,
            "configured": get_settings().mail_ready,
        }

    if not is_eligible:
        return {
            "id": e.id,
            "email": "",
            "has_email": False,
            "status": "External",
            "eligible": False,
            "configured": get_settings().mail_ready,
        }

    has_email = bool(user.email and not user.email.endswith("@activation.invalid"))
    queued = db.get(ActivationMail, user.id)
    access = db.get(Access, user.id)
    last_action = db.scalar(
        select(AuditEvent.action)
        .where(
            AuditEvent.entity_type == "ACCOUNT",
            AuditEvent.entity_id == str(user.id),
            AuditEvent.action.in_(["ACTIVATION_EMAIL_SENT", "ACTIVATION_EMAIL_FAILED", "ACTIVATION_ISSUED"]),
        )
        .order_by(AuditEvent.id.desc())
        .limit(1)
    )
    if queued is not None:
        state = "Queued"
    elif last_action == "ACTIVATION_EMAIL_FAILED":
        state = "Failed"
    elif access and access.expires is not None and access.expires <= time.time():
        state = "Expired"
    elif last_action == "ACTIVATION_EMAIL_SENT":
        state = "Sent"
    elif last_action == "ACTIVATION_ISSUED":
        state = "Manual"
    else:
        state = "Unsent"

    return {
        "id": e.id,
        "email": user.email if has_email else "",
        "has_email": has_email,
        "status": state,
        "eligible": True,
        "configured": get_settings().mail_ready,
    }


@router.get("/invitations/{eid}")
def get_invitation(eid: int, actor=Depends(require_roles("INSTITUTION_ADMIN")), db: Session = Depends(get_db)):
    e = db.get(Enrolment, eid)
    if not e or e.institution_id != actor.institution_id or e.enrolment_status not in ("ACTIVE", "COMPLETED"):
        raise HTTPException(404, "Active or completed admission not found.")
    return ok_response(_invitation_snapshot(db, e, actor.institution_id))


@router.patch("/invitations/{eid}", dependencies=[Depends(rate_limit(30, 60, "update-invitation-email"))])
def set_invitation_email(eid: int, data: Address, actor=Depends(require_roles("INSTITUTION_ADMIN")), db: Session = Depends(get_db)):
    e = db.scalar(select(Enrolment).where(Enrolment.id == eid, Enrolment.id.in_(eligible()),
                                         Enrolment.institution_id == actor.institution_id))
    if not e:
        raise HTTPException(403, "Only the first eligible institution can manage this activation email.")
    user = db.scalar(select(User).where(User.student_identity_id == e.student_identity_id,
                                        User.role == "STUDENT").with_for_update())
    if not user or user.password_hash != "!pending":
        raise HTTPException(409, "Only unactivated accounts can be changed.")
    address = data.email.lower().strip()
    if address.endswith("@activation.invalid"):
        raise HTTPException(422, "Enter a deliverable address.")
    if address != user.email:
        if db.scalar(select(User.id).where(User.email == address, User.id != user.id)):
            raise HTTPException(409, "This email is unavailable.")
        user.email = address
        try:
            audit(db, actor, user, "ACTIVATION_ADDRESS_CHANGED")
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "This email is unavailable.") from None
    return ok_response(_invitation_snapshot(db, e, actor.institution_id))


@router.post("/invitations/{eid}", dependencies=[Depends(rate_limit(30,60,"resend"))])
def resend(eid: int, data: OptionalAddress | None = None, actor=Depends(require_roles("INSTITUTION_ADMIN")), db: Session = Depends(get_db)):
    e = db.scalar(select(Enrolment).where(Enrolment.id == eid, Enrolment.id.in_(eligible()),
                                         Enrolment.institution_id == actor.institution_id))
    if not e:
        raise HTTPException(403, "Only the first eligible institution can send this invitation.")
    user = db.scalar(select(User).where(User.student_identity_id == e.student_identity_id,
                                        User.role == "STUDENT").with_for_update())
    if not user or user.password_hash != "!pending":
        raise HTTPException(409, "Only unactivated accounts can be changed.")
    provided = data.email.lower().strip() if data and data.email else None
    address = provided or ("" if not user.email or user.email.endswith("@activation.invalid") else user.email.lower())
    if not address:
        raise HTTPException(422, "Add email first before sending the activation code.")
    if address.endswith("@activation.invalid"):
        raise HTTPException(422, "Enter a deliverable address.")
    job = db.get(ActivationMail, user.id, with_for_update=True)
    if job and job.due > time.time() + 60:
        raise HTTPException(409, "Email delivery is in progress. Try again shortly.")
    if not job:
        job = ActivationMail(user_id=user.id, enrolment_id=e.id)
        db.add(job)
    job.due = job.attempts = 0
    job.sealed_code = None
    access = account(db,user)
    access.token = access.expires = None
    action = "ACTIVATION_RESENT" if address == user.email else "ACTIVATION_ADDRESS_CHANGED"
    user.email = address
    try:
        audit(db, actor, user, action)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email is unavailable.") from None
    return ok_response(True)


class ChangeAddress(Address):
    password: str
    otp: str = ""


class ConfirmAddress(Address):
    code: str = Field(min_length=16, max_length=128)


@router.post("/email/request", dependencies=[Depends(rate_limit(5,300,"change-address"))])
def request_address(data: ChangeAddress, user=Depends(require_roles("STUDENT")), db: Session = Depends(get_db)):
    from app.services.activation_mail import send_address_code
    if not get_settings().mail_ready:
        raise HTTPException(503,"Email delivery is unavailable.")
    if not verify_password(data.password,user.password_hash):
        raise HTTPException(400,"Incorrect current password.")
    address = data.email.lower()
    if address == user.email or db.scalar(select(User.id).where(User.email==address)):
        raise HTTPException(409,"Choose a different, unused email address.")
    verify_factor(db,account(db,user),data.otp)
    code = secrets.token_urlsafe(24)
    db.merge(EmailChange(user_id=user.id,address=address,token=digest(code),expires=int(time.time())+900))
    audit(db,user,user,"EMAIL_CHANGE_REQUESTED")
    db.commit()
    try:
        send_address_code(address,code)
    except (OSError,ValueError):
        raise HTTPException(503,"Could not deliver the email. Check the address and try again.") from None
    return ok_response(True)


@router.post("/email/confirm", dependencies=[Depends(rate_limit(10,300,"confirm-address"))])
def confirm_address(data: ConfirmAddress, user=Depends(require_roles("STUDENT")), db: Session = Depends(get_db)):
    address = data.email.lower()
    consumed = db.execute(delete(EmailChange).where(EmailChange.user_id == user.id,
        EmailChange.address == address, EmailChange.token == digest(data.code), EmailChange.expires > time.time()))
    if not consumed.rowcount:
        raise HTTPException(400,"Invalid or expired email verification code.")
    try:
        user.email = address
        return rotate(db,user,account(db,user),"STUDENT_EMAIL_CHANGED")
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"This address is no longer available.") from None
