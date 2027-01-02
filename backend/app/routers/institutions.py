"""Institution and approved course intake management endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.responses import ok_response
from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.models.workflows import Access, InstitutionInvitation
from app.models.institution import Course, Institution
from app.models.student import Enrolment
from app.models.user import User
from app.schemas.institution import (
    CourseCreate,
    CourseOut,
    CourseUpdate,
    InstitutionCreate,
    InstitutionOut,
    InstitutionStatusUpdate,
    InstitutionUpdate,
)
from app.services.admissions import notify, check_capacity
from app.services.audit_service import record_audit_event
from app.services.intake_service import get_institution_intake_summary
from app.services.quality_service import compute_institution_quality_score

router = APIRouter(prefix="/institutions", tags=["Institutions"])


def _ensure_institution_access(current_user: User, institution_id: int) -> None:
    if current_user.role == "AICTE_ADMIN":
        return
    if current_user.role == "INSTITUTION_ADMIN" and current_user.institution_id == institution_id:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this institution's records.",
    )


@router.get("")
def list_institutions(
    state: str | None = Query(default=None),
    approval_status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = select(Institution)
    if state:
        stmt = stmt.where(Institution.state == state)
    if approval_status:
        stmt = stmt.where(Institution.approval_status == approval_status.upper())
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Institution.name.ilike(pattern)
            | Institution.aicte_code.ilike(pattern)
            | Institution.district.ilike(pattern)
        )

    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    institutions = (
        db.execute(stmt.order_by(Institution.name.asc()).offset((page - 1) * page_size).limit(page_size))
        .scalars()
        .all()
    )

    inst_ids = [inst.id for inst in institutions]
    course_stats = (
        dict(
            db.execute(
                select(Course.institution_id, func.count(Course.id))
                .where(Course.institution_id.in_(inst_ids))
                .group_by(Course.institution_id)
            ).all()
        )
        if inst_ids
        else {}
    )
    intake_stats = (
        dict(
            db.execute(
                select(
                    Course.institution_id,
                    func.coalesce(func.sum(Course.approved_intake + Course.permitted_supernumerary), 0),
                )
                .where(Course.institution_id.in_(inst_ids))
                .group_by(Course.institution_id)
            ).all()
        )
        if inst_ids
        else {}
    )
    active_stats = (
        dict(
            db.execute(
                select(Enrolment.institution_id, func.count(Enrolment.id))
                .where(
                    Enrolment.institution_id.in_(inst_ids),
                    Enrolment.enrolment_status == "ACTIVE",
                )
                .group_by(Enrolment.institution_id)
            ).all()
        )
        if inst_ids
        else {}
    )

    pending = dict(db.execute(select(User.institution_id, User.email).where(
        User.institution_id.in_(inst_ids), User.role == "INSTITUTION_ADMIN",
        User.password_hash == "!pending")).all())
    items = []
    for inst in institutions:
        data = InstitutionOut.model_validate(inst).model_dump()
        data["activation_email"] = pending.get(inst.id)
        data["course_count"] = int(course_stats.get(inst.id, 0))
        data["active_enrolments"] = int(active_stats.get(inst.id, 0))
        data["total_permitted_intake"] = int(intake_stats.get(inst.id, 0))
        items.append(data)

    return ok_response(items, meta={"total": total, "page": page, "page_size": page_size})


@router.post("", status_code=status.HTTP_201_CREATED)
def register_institution(
    payload: InstitutionCreate,
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    inst = Institution(
        aicte_code=payload.aicte_code.strip().upper(),
        aicte_approval_ref=payload.aicte_approval_ref.strip(),
        name=payload.name.strip(),
        institution_type=payload.institution_type.strip(),
        state=payload.state.strip(),
        district=payload.district.strip(),
        address=payload.address.strip(),
        contact_email=payload.contact_email.lower().strip(),
        contact_phone=payload.contact_phone.strip(),
        approval_status=payload.approval_status,
    )
    db.add(inst)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Institution with AICTE code '{payload.aicte_code}' already exists.",
        ) from exc

    admin_user = User(
        email=inst.contact_email,
        full_name=(payload.admin_name or "").strip() or f"{inst.name[:180]} Administrator",
        password_hash="!pending", is_active=False,
        role="INSTITUTION_ADMIN", institution_id=inst.id,
    )
    db.add(admin_user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "This institution email is already registered.") from exc
    if inst.approval_status == "APPROVED":
        db.add(InstitutionInvitation(user_id=admin_user.id))

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="INSTITUTION",
        entity_id=inst.id,
        action="INSTITUTION_REGISTERED",
        reason=f"AICTE registered institution {inst.aicte_code} ({inst.name}).",
        new_value={"aicte_code": inst.aicte_code, "approval_status": inst.approval_status},
    )
    db.commit()
    db.refresh(inst)

    out = InstitutionOut.model_validate(inst).model_dump()
    out["created_admin_email"] = admin_user.email
    out["mail_ready"] = get_settings().mail_ready
    return ok_response(out)


def pending_admin(db, institution_id):
    return db.scalar(select(User).where(User.institution_id == institution_id,
        User.role == "INSTITUTION_ADMIN", User.password_hash == "!pending").with_for_update())


def reset_invitation(db, admin, approved):
    job = db.get(InstitutionInvitation, admin.id, with_for_update=True)
    access = db.get(Access, admin.id, with_for_update=True)
    if access:
        access.token = None
        access.expires = 0
    if not approved:
        if job:
            db.delete(job)
    elif job:
        job.sealed_code = None
        job.due = job.attempts = 0
    else:
        db.add(InstitutionInvitation(user_id=admin.id))


@router.post("/{institution_id}/resend-activation",
             dependencies=[Depends(rate_limit(12, 60, "institution_invite"))])
def resend_activation(institution_id: int, actor: User = Depends(require_roles("AICTE_ADMIN")),
                      db: Session = Depends(get_db)):
    inst = db.get(Institution, institution_id, with_for_update=True)
    if not inst or inst.approval_status != "APPROVED":
        raise HTTPException(409, "Only approved institutions can receive invitations.")
    admin = pending_admin(db, institution_id)
    if not admin:
        raise HTTPException(409, "No institution account is awaiting activation.")
    reset_invitation(db, admin, True)
    record_audit_event(db, actor_user_id=actor.id, actor_role=actor.role,
                       entity_type="ACCOUNT", entity_id=admin.id, action="ACTIVATION_RESENT",
                       reason="AICTE requested a new institution invitation.")
    db.commit()
    return ok_response({"mail_ready": get_settings().mail_ready})


@router.get("/{institution_id}")
def get_institution(
    institution_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    inst = db.get(Institution, institution_id)
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")
    return ok_response(InstitutionOut.model_validate(inst).model_dump())


@router.put("/{institution_id}")
def update_institution_profile(
    institution_id: int,
    payload: InstitutionUpdate,
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    inst = db.get(Institution, institution_id)
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")

    if (payload.contact_email and payload.contact_email.lower() != inst.contact_email.lower()
            and pending_admin(db, inst.id)):
        raise HTTPException(409, "The sign-in email is locked until the institution activates its account.")
    prev = {"name": inst.name, "contact_email": inst.contact_email, "contact_phone": inst.contact_phone}
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(inst, field, value.strip() if isinstance(value, str) else value)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="INSTITUTION",
        entity_id=inst.id,
        action="INSTITUTION_PROFILE_UPDATED",
        reason="Institution profile updated.",
        previous_value=prev,
        new_value=payload.model_dump(exclude_none=True),
    )
    db.commit()
    db.refresh(inst)
    return ok_response(InstitutionOut.model_validate(inst).model_dump())


@router.patch("/{institution_id}/status")
def update_institution_status(
    institution_id: int,
    payload: InstitutionStatusUpdate,
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    inst = db.get(Institution, institution_id)
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")

    prev_status = inst.approval_status
    if prev_status == "REMOVED":
        raise HTTPException(409, "Removed institutions are archived.")
    inst.approval_status = payload.approval_status
    if prev_status != inst.approval_status:
        admin = pending_admin(db, inst.id)
        if admin:
            reset_invitation(db, admin, inst.approval_status == "APPROVED")
    if inst.approval_status == "REMOVED":
        for e in db.scalars(select(Enrolment).where(Enrolment.institution_id == inst.id,
                Enrolment.enrolment_status.in_(("ACTIVE", "PENDING_REVIEW", "SUSPENDED")))):
            e.enrolment_status = "REMOVED"
            notify(db, "INSTITUTION_REMOVED", f"{inst.name} was removed by AICTE.", student=e.student_identity_id)
    notify(db, "INSTITUTION_STATUS", f"{inst.name} is now {inst.approval_status.lower()}.", institution=inst.id)
    notify(db, "SYNC", "")
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="INSTITUTION",
        entity_id=inst.id,
        action="INSTITUTION_STATUS_CHANGED",
        reason=payload.reason,
        previous_value={"approval_status": prev_status},
        new_value={"approval_status": payload.approval_status},
    )
    db.commit()
    db.refresh(inst)
    return ok_response(InstitutionOut.model_validate(inst).model_dump())


@router.get("/{institution_id}/courses")
def list_courses(
    institution_id: int,
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    courses = (
        db.execute(
            select(Course)
            .where(Course.institution_id == institution_id)
            .order_by(Course.academic_year.desc(), Course.course_name.asc())
        )
        .scalars()
        .all()
    )
    return ok_response([CourseOut.model_validate(c).model_dump() for c in courses])


@router.post("/{institution_id}/courses", status_code=status.HTTP_201_CREATED)
def create_course(
    institution_id: int,
    payload: CourseCreate,
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    inst = db.get(Institution, institution_id)
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")
    if inst.approval_status == "SUSPENDED" and current_user.role != "AICTE_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Suspended institutions cannot configure courses.",
        )

    course = Course(
        institution_id=institution_id,
        course_name=payload.course_name.strip(),
        branch=payload.branch.strip(),
        degree_level=payload.degree_level.strip(),
        academic_year=payload.academic_year.strip(),
        approved_intake=payload.approved_intake,
        permitted_supernumerary=payload.permitted_supernumerary,
        approval_conditions=payload.approval_conditions,
    )
    db.add(course)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Course and branch for this academic year already exist for this institution.",
        ) from exc

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="COURSE",
        entity_id=course.id,
        action="COURSE_CONFIGURED",
        reason=f"Configured course {course.course_name} - {course.branch} ({course.academic_year}).",
        new_value={
            "approved_intake": course.approved_intake,
            "permitted_supernumerary": course.permitted_supernumerary,
        },
    )
    notify(db, "SYNC", "")
    db.commit()
    db.refresh(course)
    return ok_response(CourseOut.model_validate(course).model_dump())


@router.put("/{institution_id}/courses/{course_id}")
def update_course(
    institution_id: int,
    course_id: int,
    payload: CourseUpdate,
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    course = db.get(Course, course_id)
    if not course or course.institution_id != institution_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found.")

    prev = {
        "approved_intake": course.approved_intake,
        "permitted_supernumerary": course.permitted_supernumerary,
    }
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(course, field, value)
    check_capacity(db, course)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="COURSE",
        entity_id=course.id,
        action="COURSE_INTAKE_UPDATED",
        reason="Updated course intake configuration.",
        previous_value=prev,
        new_value=payload.model_dump(exclude_none=True),
    )
    notify(db, "SYNC", "")
    db.commit()
    db.refresh(course)
    return ok_response(CourseOut.model_validate(course).model_dump())


@router.get("/{institution_id}/intake-summary")
def institution_intake_summary(
    institution_id: int,
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    if not db.get(Institution, institution_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")
    return ok_response(get_institution_intake_summary(db, institution_id))


@router.get("/{institution_id}/quality-score")
def institution_quality_score(
    institution_id: int,
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    _ensure_institution_access(current_user, institution_id)
    if not db.get(Institution, institution_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")
    return ok_response(compute_institution_quality_score(db, institution_id))
