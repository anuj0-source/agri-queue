"""Tamper-evident hash-chained audit logging service."""

from datetime import datetime, timezone
import hashlib
import json
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.audit import AuditEvent


GENESIS_HASH = "0" * 64


def _compute_event_hash(
    sequence_no: int,
    prev_hash: str,
    actor_user_id: int | None,
    actor_role: str,
    entity_type: str,
    entity_id: str,
    action: str,
    reason: str,
    previous_value_json: str | None,
    new_value_json: str | None,
    created_at_iso: str,
) -> str:
    payload = json.dumps(
        {
            "sequence_no": sequence_no,
            "prev_hash": prev_hash,
            "actor_user_id": actor_user_id,
            "actor_role": actor_role,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "action": action,
            "reason": reason,
            "previous_value_json": previous_value_json,
            "new_value_json": new_value_json,
            "created_at": created_at_iso,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def record_audit_event(
    db: Session,
    *,
    actor_user_id: int | None,
    actor_role: str,
    entity_type: str,
    entity_id: str | int,
    action: str,
    reason: str,
    previous_value: dict[str, Any] | None = None,
    new_value: dict[str, Any] | None = None,
) -> AuditEvent:
    """Append a hash-chained audit event to the database."""
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(381991)"))
    last_event = db.execute(
        select(AuditEvent).order_by(AuditEvent.sequence_no.desc()).limit(1)
    ).scalar_one_or_none()

    sequence_no = (last_event.sequence_no + 1) if last_event else 1
    prev_hash = last_event.event_hash if last_event else GENESIS_HASH
    created_at = datetime.now(timezone.utc)
    # Normalize microseconds to ISO precision stored cleanly in SQLite/Postgres
    created_at = created_at.replace(microsecond=0)
    prev_json = json.dumps(previous_value, sort_keys=True, default=str) if previous_value is not None else None
    new_json = json.dumps(new_value, sort_keys=True, default=str) if new_value is not None else None

    event_hash = _compute_event_hash(
        sequence_no=sequence_no,
        prev_hash=prev_hash,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        entity_type=entity_type,
        entity_id=str(entity_id),
        action=action,
        reason=reason,
        previous_value_json=prev_json,
        new_value_json=new_json,
        created_at_iso=created_at.isoformat(),
    )

    event = AuditEvent(
        sequence_no=sequence_no,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        entity_type=entity_type,
        entity_id=str(entity_id),
        action=action,
        reason=reason,
        previous_value_json=prev_json,
        new_value_json=new_json,
        prev_hash=prev_hash,
        event_hash=event_hash,
        created_at=created_at,
    )
    db.add(event)
    db.flush()
    return event


def verify_audit_chain(db: Session) -> dict[str, Any]:
    """Verify hash-chain integrity across all audit events."""
    events = db.execute(select(AuditEvent).order_by(AuditEvent.sequence_no.asc())).scalars().all()
    expected_prev = GENESIS_HASH
    for idx, ev in enumerate(events, start=1):
        if ev.sequence_no != idx:
            return {
                "valid": False,
                "checked_events": idx - 1,
                "broken_sequence_no": ev.sequence_no,
                "reason": f"Sequence gap detected before sequence {ev.sequence_no}.",
            }
        if ev.prev_hash != expected_prev:
            return {
                "valid": False,
                "checked_events": idx - 1,
                "broken_sequence_no": ev.sequence_no,
                "reason": f"Previous hash mismatch at sequence {ev.sequence_no}.",
            }
        created_dt = ev.created_at
        if created_dt.tzinfo is None:
            created_dt = created_dt.replace(tzinfo=timezone.utc)
        recomputed = _compute_event_hash(
            sequence_no=ev.sequence_no,
            prev_hash=ev.prev_hash,
            actor_user_id=ev.actor_user_id,
            actor_role=ev.actor_role,
            entity_type=ev.entity_type,
            entity_id=ev.entity_id,
            action=ev.action,
            reason=ev.reason,
            previous_value_json=ev.previous_value_json,
            new_value_json=ev.new_value_json,
            created_at_iso=created_dt.replace(microsecond=0).isoformat(),
        )
        if ev.event_hash != recomputed:
            return {
                "valid": False,
                "checked_events": idx - 1,
                "broken_sequence_no": ev.sequence_no,
                "reason": f"Tampered payload hash detected at sequence {ev.sequence_no}.",
            }
        expected_prev = ev.event_hash

    return {
        "valid": True,
        "checked_events": len(events),
        "broken_sequence_no": None,
        "reason": "All audit events passed cryptographic hash-chain verification.",
    }
