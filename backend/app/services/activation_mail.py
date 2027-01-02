"""Transactional queue for student and institution invitations. Never log mail contents or SMTP replies."""
import asyncio
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid, parseaddr
import html
import logging
import secrets
import smtplib
import ssl
import time

from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.vault import reveal, seal
from app.models.student import Enrolment
from app.models.user import User
from app.models.workflows import ActivationMail, InstitutionInvitation
from app.routers.accounts import account, digest
from app.services.admissions import notify
from app.services.audit_service import record_audit_event


def _render(code, portal, email, kind="student"):
    """Return (plain, html) bodies. The plain part keeps the code on its own third line."""
    support = "AICTE" if kind == "institution" else "your institution"
    welcome = ("AICTE has registered your institution on Vidya Setu." if kind == "institution"
               else "Your institution has enrolled you on Vidya Setu.")
    link = portal if portal.startswith(("http://", "https://")) else ""
    where = link or "the Vidya Setu sign-in page"
    plain = (
        f"Your one-time activation code is valid for 30 minutes from issue.\n\n{code}\n\n"
        f"Open {where}, select {kind.title()} and choose Activate {kind} account. Enter this email address, "
        "the code above and a new password. Save your recovery code privately.\n\n"
        "Never share this code. If you did not expect this invitation, ignore it. "
        f"For a replacement code, contact {support}.\n"
    )
    button = (
        f'<tr><td colspan="2" align="center" style="padding:4px 0 24px"><a href="{html.escape(link)}" '
        'style="display:inline-block;background:#105b4d;color:#ffffff;text-decoration:none;'
        'font-weight:600;font-size:15px;padding:13px 30px;border-radius:9px">Activate my account</a></td></tr>'
        if link else ""
    )
    steps = "".join(
        f'<tr><td width="32" valign="top" style="padding:0 0 12px"><div style="width:22px;height:22px;'
        f'border-radius:11px;background:#e9f3ed;color:#105b4d;font:700 12px/22px Arial,sans-serif;'
        f'text-align:center">{i}</div></td><td style="padding:1px 0 12px;font-size:14px;line-height:1.55;'
        f'color:#44574f">{text}</td></tr>'
        for i, text in enumerate([
            f"Open {html.escape(where)}, select {kind.title()} and choose <b>Activate {kind} account</b>.",
            f"Enter this email address (<b>{html.escape(email)}</b>) and the code above.",
            "Create a new password and save your recovery code somewhere private.",
        ], 1)
    )
    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Activate your Vidya Setu account</title></head>
<body style="margin:0;padding:0;background:#f1f3ec;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">Your activation code is inside. It expires in 30 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3ec"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #dfe3d9;border-radius:16px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif">
<tr><td style="background:#103c34;padding:24px 34px"><span style="font:600 22px Georgia,'Times New Roman',serif;color:#ffffff;letter-spacing:-.3px">Vidya Setu</span><br><span style="font-size:12px;color:#9fc8b9;letter-spacing:.08em;text-transform:uppercase">Academic identity platform</span></td></tr>
<tr><td style="height:4px;background:#bd7938;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:34px 34px 8px">
<h1 style="margin:0 0 10px;font:600 26px/1.25 Georgia,'Times New Roman',serif;color:#103e34;letter-spacing:-.5px">Welcome. Let&rsquo;s activate your account.</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#44574f">{welcome} Use the one-time code below to set your password and sign in.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#f6f4ea;border:1px dashed #cdbf98;border-radius:12px;padding:20px 14px">
<div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#8a6a35;margin-bottom:8px">Your activation code</div>
<div style="font:600 19px/1.4 Consolas,'Courier New',monospace;color:#103e34;word-break:break-all">{html.escape(code)}</div>
<div style="font-size:12.5px;color:#7a6a49;margin-top:8px">Valid for 30 minutes from issue</div></td></tr></table>
</td></tr>
<tr><td style="padding:24px 34px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{button}{steps}</table></td></tr>
<tr><td style="padding:6px 34px 30px"><div style="background:#fbf3e6;border-radius:10px;padding:13px 16px;font-size:13px;line-height:1.55;color:#7b5320"><b>Keep this code private.</b> Vidya Setu staff and {support} will never ask you for it. If you weren&rsquo;t expecting this invitation, you can safely ignore this email.</div></td></tr>
<tr><td style="background:#faf9f4;border-top:1px solid #e7ebe2;padding:18px 34px;font-size:12px;line-height:1.6;color:#74857e">Need a new code? Ask {support} to issue a replacement.<br>This is an automated message from Vidya Setu. Replies are not monitored.</td></tr>
</table></td></tr></table></body></html>"""
    return plain, page


def send_activation(address, code, kind="student"):
    settings = get_settings()
    plain, page = _render(code, settings.PORTAL_URL or "", address, kind)
    message = EmailMessage()
    sender = parseaddr(settings.SMTP_FROM)[1] or settings.SMTP_FROM
    message["From"] = formataddr(("Vidya Setu", sender))
    message["To"] = address
    message["Reply-To"] = formataddr(("Vidya Setu", sender))
    message["Subject"] = f"Activate your Vidya Setu {kind} account"
    message["Date"] = formatdate(localtime=True)
    message["Message-ID"] = make_msgid(domain=sender.rsplit("@", 1)[-1])
    message["Auto-Submitted"] = "auto-generated"
    message["X-Auto-Response-Suppress"] = "All"
    message.set_content(plain)
    message.add_alternative(page, subtype="html")
    transmit(message)


def send_reset(address, code):
    message = EmailMessage()
    message["From"] = get_settings().SMTP_FROM
    message["To"] = address
    message["Subject"] = "Reset your Vidya Setu password"
    message.set_content(f"Your password reset code expires in 15 minutes.\n\n{code}\n\n"
                        "Enter it on the Forgot password screen. Keep it private. "
                        "If you did not request this, ignore this email.")
    try:
        transmit(message)
    except (OSError, ValueError):
        logging.getLogger(__name__).warning("Password recovery email delivery failed.")


def transmit(message):
    settings = get_settings()
    context = ssl.create_default_context()
    options = {"timeout": 12}
    if settings.SMTP_SSL:
        options["context"] = context
    transport = smtplib.SMTP_SSL if settings.SMTP_SSL else smtplib.SMTP
    with transport(settings.SMTP_HOST, settings.SMTP_PORT, **options) as smtp:
        if not settings.SMTP_SSL:
            smtp.starttls(context=context)
        if settings.SMTP_USERNAME:
            smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
        smtp.send_message(message)


def deliver_one(db):
    """Claim one committed job. Release the DB transaction before contacting SMTP."""
    now = int(time.time())
    for queue in (InstitutionInvitation, ActivationMail):
        uid = db.scalar(select(queue.user_id).where(queue.due <= now)
                        .order_by(queue.due, queue.user_id).limit(1))
        if uid is not None:
            break
    else:
        return False
    institution = queue is InstitutionInvitation
    lease = now + 180
    claimed = db.execute(update(queue).where(
        queue.user_id == uid, queue.due <= now
    ).values(due=lease))
    if not claimed.rowcount:
        db.rollback()
        return False
    job = db.get(queue, uid)
    user = db.get(User, uid)
    if institution:
        eligible = (user.role == "INSTITUTION_ADMIN" and user.institution
                    and user.institution.approval_status == "APPROVED")
    else:
        enrolment = db.get(Enrolment, job.enrolment_id)
        eligible = (enrolment and enrolment.enrolment_status in ("ACTIVE", "COMPLETED")
                    and enrolment.institution.approval_status == "APPROVED")
    access = account(db, user)
    if user.password_hash != "!pending" or not eligible:
        db.delete(job)
        db.commit()
        return True
    if not job.sealed_code or access.expires <= now:
        code = secrets.token_urlsafe(24)
        access.token = digest(code)
        access.expires = now + 1800
        job.sealed_code = seal(code)
    else:
        code = reveal(job.sealed_code)
    sealed_code = job.sealed_code
    address = user.email
    db.commit()

    try:
        if institution:
            send_activation(address, code, "institution")
        else:
            send_activation(address, code)
        sent = True
    except (OSError, smtplib.SMTPException, ValueError):
        sent = False

    job = db.get(queue, uid, with_for_update=True, populate_existing=True)
    if not job or job.due != lease or job.sealed_code != sealed_code:
        return True
    job.attempts += 1
    if not sent and job.attempts < 3:
        job.due = int(time.time()) + 30 * job.attempts
    else:
        if not sent and institution:
            notify(db, "ACTIVATION_FAILED", f"Invitation failed for {user.institution.name}. "
                   "Open Institutions to resend the activation code.")
        elif not sent:
            notify(db, "ACTIVATION_FAILED",
                   f"Activation email failed for student ID {enrolment.institution_student_id}. "
                   "Open Students → History → Activation to check the address and resend.",
                   institution=enrolment.institution_id)
        record_audit_event(db, actor_user_id=None, actor_role="SYSTEM", entity_type="ACCOUNT",
                           entity_id=uid, action="ACTIVATION_EMAIL_SENT" if sent else "ACTIVATION_EMAIL_FAILED",
                           reason="Institution invitation" if institution else "Student account invitation")
        db.delete(job)
    db.commit()
    return True


def process_next():
    with SessionLocal() as db:
        return deliver_one(db)


async def worker():
    if not get_settings().mail_ready:
        return
    while True:
        try:
            if await asyncio.to_thread(process_next):
                continue
        except Exception:
            logging.getLogger(__name__).error("Activation queue unavailable. Retrying.")
        await asyncio.sleep(3)


def send_address_code(address, code):
    message = EmailMessage()
    message["From"] = get_settings().SMTP_FROM
    message["To"] = address
    message["Subject"] = "Confirm your new Vidya Setu sign-in email"
    message.set_content(f"Enter this code in Account security within 15 minutes.\n\n{code}\n\n"
                        "Never share it. Ignore this email if you did not request a change.")
    transmit(message)
