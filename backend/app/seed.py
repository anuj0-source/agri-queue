"""Idempotent realistic seed data for VIDYA-SETU development & demonstration."""

from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.security import hash_password
from app.models.institution import Course, Institution
from app.models.student import StudentIdentity
from app.models.user import User
from app.models.document import SandboxIdentity
from app.integrations.apaar_provider import SANDBOX_FIXTURES
from app.models.wallet import VerificationToken, VerifierAccessLog
from app.services.audit_service import record_audit_event
from app.services.enrolment_service import create_enrolment_record


def seed_initial_data(db: Session) -> None:
    """Populate realistic AICTE, institution, course, and student demo records if DB is empty."""
    if not db.scalar(select(func.count(SandboxIdentity.apaar_id))):
        db.add_all(SandboxIdentity(apaar_id=k, name=n, dob=d)
                   for k, (n, d) in SANDBOX_FIXTURES.items())
        db.commit()
    existing_users = db.execute(select(func.count(User.id))).scalar_one()
    if existing_users > 0:
        return

    aicte_admin = User(
        email="admin@aicte-india.org",
        full_name="Dr. Arvind Deshpande (AICTE Regulatory Admin)",
        password_hash=hash_password("Aicte@2026"),
        role="AICTE_ADMIN",
    )
    db.add(aicte_admin)
    db.flush()

    inst_piet = Institution(
        aicte_code="AICTE-MH-2026-001",
        aicte_approval_ref="F.No. Western/2026-27/1-9312045",
        name="Pune Institute of Engineering & Technology",
        institution_type="Engineering & Technology",
        state="Maharashtra",
        district="Pune",
        address="Sector 14, Shivajinagar Technical Campus, Pune 411005",
        contact_email="registrar@piet.edu.in",
        contact_phone="+91-20-25501122",
        approval_status="APPROVED",
    )
    inst_jsmt = Institution(
        aicte_code="AICTE-RJ-2026-002",
        aicte_approval_ref="F.No. North-West/2026-27/1-8841209",
        name="Jaipur School of Management & Technology",
        institution_type="Management (PGDM)",
        state="Rajasthan",
        district="Jaipur",
        address="JLN Marg Institutional Area, Jaipur 302017",
        contact_email="admin@jsmt.edu.in",
        contact_phone="+91-141-2704455",
        approval_status="APPROVED",
    )
    inst_bias = Institution(
        aicte_code="AICTE-KA-2026-003",
        aicte_approval_ref="F.No. South-West/2026-27/1-7721904",
        name="Bengaluru Institute of Applied Sciences",
        institution_type="Engineering & Technology",
        state="Karnataka",
        district="Bengaluru Urban",
        address="Electronic City Phase II, Bengaluru 560100",
        contact_email="dean@bias.edu.in",
        contact_phone="+91-80-28520099",
        approval_status="PENDING",
    )
    db.add_all([inst_piet, inst_jsmt, inst_bias])
    db.flush()

    piet_admin = User(
        email="registrar@piet.edu.in",
        full_name="Prof. Meera Kulkarni",
        password_hash=hash_password("Inst@2026"),
        role="INSTITUTION_ADMIN",
        institution_id=inst_piet.id,
    )
    jsmt_admin = User(
        email="admin@jsmt.edu.in",
        full_name="Dr. Rajeshwari Rathore",
        password_hash=hash_password("Inst@2026"),
        role="INSTITUTION_ADMIN",
        institution_id=inst_jsmt.id,
    )
    bias_admin = User(
        email="dean@bias.edu.in",
        full_name="Prof. Karthik Hegde",
        password_hash=hash_password("Inst@2026"),
        role="INSTITUTION_ADMIN",
        institution_id=inst_bias.id,
    )
    db.add_all([piet_admin, jsmt_admin, bias_admin])
    db.flush()

    course_piet_cse = Course(
        institution_id=inst_piet.id,
        course_name="B.Tech",
        branch="Computer Science & Engineering",
        degree_level="UG",
        academic_year="2026-27",
        approved_intake=4,
        permitted_supernumerary=1,
        approval_conditions="Includes 1 permitted supernumerary seat (NRI/TFW/OCI).",
    )
    course_piet_ece = Course(
        institution_id=inst_piet.id,
        course_name="B.Tech",
        branch="Electronics & Communication",
        degree_level="UG",
        academic_year="2026-27",
        approved_intake=60,
        permitted_supernumerary=6,
        approval_conditions="Standard AICTE E&T norms.",
    )
    course_jsmt_pgdm = Course(
        institution_id=inst_jsmt.id,
        course_name="PGDM",
        branch="Business Analytics",
        degree_level="PG",
        academic_year="2026-27",
        approved_intake=60,
        permitted_supernumerary=6,
        approval_conditions="Student-level PGDM mandatory reporting.",
    )
    db.add_all([course_piet_cse, course_piet_ece, course_jsmt_pgdm])
    db.flush()

    record_audit_event(
        db,
        actor_user_id=aicte_admin.id,
        actor_role=aicte_admin.role,
        entity_type="SYSTEM",
        entity_id="SEED",
        action="SYSTEM_INITIALIZED",
        reason="Initialized VIDYA-SETU demonstration institutions and courses.",
    )

    demo_piet_students = [
        ("100000000001", "Aarav Sharma", date(2005, 4, 15), "Male", "PIET-CSE-001", "GENERAL", "REGULAR", False, False),
        ("100000000002", "Priya Nair", date(2004, 11, 22), "Female", "PIET-CSE-002", "OBC", "REGULAR", False, False),
        ("100000000003", "Rahul Kumar", date(2005, 8, 9), "Male", "PIET-CSE-003", "GENERAL", "REGULAR", False, False),
        ("100000000004", "Sneha Deshmukh", date(2006, 1, 30), "Female", "PIET-CSE-004", "EWS", "REGULAR", False, False),
        ("100000000005", "Vikram Verma", date(2005, 6, 18), "Male", "PIET-CSE-005", "GENERAL", "NRI", True, True),
        ("100000000006", "Ananya Iyer", date(2005, 9, 12), "Female", "PIET-CSE-006", "SC", "REGULAR", False, False),
    ]

    for apaar, name, dob, gender, stu_id, adm_cat, seat_cat, is_sup, is_nri in demo_piet_students:
        create_enrolment_record(
            db,
            actor=piet_admin,
            institution=inst_piet,
            course=course_piet_cse,
            apaar_id=apaar,
            full_name=name,
            dob=dob,
            gender=gender,
            contact_info=None,
            institution_student_id=stu_id,
            academic_year="2026-27",
            admission_year=2026,
            current_semester=1,
            enrolment_status="ACTIVE",
            admission_date=date(2026, 8, 5),
            admission_category=adm_cat,
            seat_category=seat_cat,
            is_supernumerary=is_sup,
            is_nri=is_nri,
            is_oci=False,
            is_foreign_national=False,
        )

    # Cross-institution duplicate scenario: Rahul Kumar (100000000003) also active at JSMT Jaipur
    create_enrolment_record(
        db,
        actor=jsmt_admin,
        institution=inst_jsmt,
        course=course_jsmt_pgdm,
        apaar_id="100000000003",
        full_name="Rahul Kumar",
        dob=date(2005, 8, 9),
        gender="Male",
        contact_info=None,
        institution_student_id="JSMT-PGDM-019",
        academic_year="2026-27",
        admission_year=2026,
        current_semester=1,
        enrolment_status="ACTIVE",
        admission_date=date(2026, 8, 12),
        admission_category="GENERAL",
        seat_category="REGULAR",
        is_supernumerary=False,
        is_nri=False,
        is_oci=False,
        is_foreign_national=False,
    )

    create_enrolment_record(
        db,
        actor=jsmt_admin,
        institution=inst_jsmt,
        course=course_jsmt_pgdm,
        apaar_id="100000000007",
        full_name="Kavita Choudhary",
        dob=date(2003, 3, 21),
        gender="Female",
        contact_info=None,
        institution_student_id="JSMT-PGDM-020",
        academic_year="2026-27",
        admission_year=2026,
        current_semester=1,
        enrolment_status="ACTIVE",
        admission_date=date(2026, 8, 14),
        admission_category="OBC",
        seat_category="REGULAR",
        is_supernumerary=False,
        is_nri=False,
        is_oci=False,
        is_foreign_national=False,
    )

    # Seed a Student demo account linked to Aarav Sharma (100000000001)
    aarav_identity = db.execute(
        select(StudentIdentity).where(StudentIdentity.apaar_id == "100000000001")
    ).scalar_one_or_none()
    if aarav_identity:
        db.add(
            User(
                email="aarav.sharma@student.vidyasetu.in",
                full_name="Aarav Sharma",
                password_hash=hash_password("Student@2026"),
                role="STUDENT",
                student_identity_id=aarav_identity.id,
            )
        )
        demo_raw_token = "vidya-demo-aarav-2026"
        demo_token = VerificationToken(
            student_identity_id=aarav_identity.id,
            token_hash=hashlib.sha256(demo_raw_token.encode("utf-8")).hexdigest(),
            token_preview=demo_raw_token[:8] + "...",
            audience="EMPLOYER",
            consented_fields_json=json.dumps(
                [
                    "full_name",
                    "masked_apaar",
                    "institution_name",
                    "course_name",
                    "branch",
                    "admission_year",
                    "enrolment_status",
                    "apaar_verification_status",
                ]
            ),
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(demo_token)
        db.flush()
        db.add(
            VerifierAccessLog(
                token_id=demo_token.id,
                verifier_label="TCS Campus Recruitment Desk",
                accessed_fields_json=json.dumps(
                    ["admission_year", "branch", "course_name", "enrolment_status", "full_name", "institution_name"]
                ),
            )
        )

    # Seed 2024-25 and 2025-26 historical cohorts for predictive & 3-year trend analytics
    piet_cse_24 = Course(
        institution_id=inst_piet.id,
        course_name="B.Tech",
        branch="Computer Science & Engineering",
        degree_level="UG",
        academic_year="2024-25",
        approved_intake=4,
        permitted_supernumerary=1,
    )
    piet_cse_25 = Course(
        institution_id=inst_piet.id,
        course_name="B.Tech",
        branch="Computer Science & Engineering",
        degree_level="UG",
        academic_year="2025-26",
        approved_intake=4,
        permitted_supernumerary=1,
    )
    jsmt_pgdm_24 = Course(
        institution_id=inst_jsmt.id,
        course_name="PGDM",
        branch="Business Analytics",
        degree_level="PG",
        academic_year="2024-25",
        approved_intake=60,
        permitted_supernumerary=6,
    )
    jsmt_pgdm_25 = Course(
        institution_id=inst_jsmt.id,
        course_name="PGDM",
        branch="Business Analytics",
        degree_level="PG",
        academic_year="2025-26",
        approved_intake=60,
        permitted_supernumerary=6,
    )
    db.add_all([piet_cse_24, piet_cse_25, jsmt_pgdm_24, jsmt_pgdm_25])
    db.flush()

    historical_records = [
        # PIET growing trend: 3 (2024-25) -> 4 (2025-26) -> 6 (2026-27)
        (piet_admin, inst_piet, piet_cse_24, "300000000001", "Riya Kulkarni", date(2003, 5, 11), "2024-25", 2024, date(2024, 8, 4), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_24, "300000000002", "Karan Deshmukh", date(2003, 9, 19), "2024-25", 2024, date(2024, 8, 4), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_24, "300000000003", "Neha Joshi", date(2003, 12, 2), "2024-25", 2024, date(2024, 8, 5), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_25, "300000000004", "Aditya Patil", date(2004, 3, 14), "2025-26", 2025, date(2025, 8, 6), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_25, "300000000005", "Pooja Shinde", date(2004, 7, 25), "2025-26", 2025, date(2025, 8, 6), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_25, "300000000006", "Manav Gokhale", date(2004, 10, 8), "2025-26", 2025, date(2025, 8, 7), "ACTIVE"),
        (piet_admin, inst_piet, piet_cse_25, "300000000007", "Tanvi Kale", date(2004, 11, 30), "2025-26", 2025, date(2025, 8, 7), "ACTIVE"),
        # JSMT declining trend: 4 (2024-25) -> 3 (2025-26) -> 2 (2026-27)
        (jsmt_admin, inst_jsmt, jsmt_pgdm_24, "300000000008", "Devendra Shekhawat", date(2001, 2, 16), "2024-25", 2024, date(2024, 8, 10), "ACTIVE"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_24, "300000000009", "Meenakshi Rathore", date(2001, 6, 22), "2024-25", 2024, date(2024, 8, 10), "ACTIVE"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_24, "300000000010", "Saurabh Agarwal", date(2001, 8, 15), "2024-25", 2024, date(2024, 8, 11), "ACTIVE"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_24, "300000000011", "Nikita Bansal", date(2001, 10, 4), "2024-25", 2024, date(2024, 8, 11), "WITHDRAWN"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_25, "300000000012", "Harshvardhan Jain", date(2002, 4, 18), "2025-26", 2025, date(2025, 8, 12), "ACTIVE"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_25, "300000000013", "Shreya Saxena", date(2002, 9, 9), "2025-26", 2025, date(2025, 8, 12), "ACTIVE"),
        (jsmt_admin, inst_jsmt, jsmt_pgdm_25, "300000000014", "Gaurav Mathur", date(2002, 12, 28), "2025-26", 2025, date(2025, 8, 13), "WITHDRAWN"),
    ]

    for idx, (actor, inst, crs, apaar, name, dob, ay, adm_yr, adm_dt, status) in enumerate(historical_records, start=1):
        create_enrolment_record(
            db,
            actor=actor,
            institution=inst,
            course=crs,
            apaar_id=apaar,
            full_name=name,
            dob=dob,
            gender="Female" if idx % 2 == 0 else "Male",
            contact_info=None,
            institution_student_id=f"HIST-{ay[:4]}-{idx:03d}",
            academic_year=ay,
            admission_year=adm_yr,
            current_semester=3 if ay == "2025-26" else 5,
            enrolment_status=status,
            admission_date=adm_dt,
            admission_category="GENERAL",
            seat_category="REGULAR",
            is_supernumerary=False,
            is_nri=False,
            is_oci=False,
            is_foreign_national=False,
        )

    db.commit()
