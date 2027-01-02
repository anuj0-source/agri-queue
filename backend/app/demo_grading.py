"""Configure only the seven development fixtures. Run after startup with python -m app.demo_grading."""
from datetime import date
import json
from sqlalchemy import select
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.institution import Course, Institution
from app.models.student import Enrolment
from app.models.workflows import CreditEntry, CreditTarget, Schedule, SemesterRule
from app.services.audit_service import record_audit_event
from app.services.grading import grade_points

BANDS = [[90,10],[80,9],[70,8],[60,7],[50,6],[40,4],[0,0]]
PIET = "AICTE-MH-2026-001"
JSMT = "AICTE-RJ-2026-002"
CSE = "Computer Science & Engineering"
COHORTS = {
    **{(PIET, "B.Tech", CSE, year): ("CS", 8) for year in ("2024-25","2025-26","2026-27")},
    (PIET,"B.Tech","Electronics & Communication","2026-27"): ("EC",8),
    **{(JSMT,"PGDM","Business Analytics",year): ("BA",4) for year in ("2024-25","2025-26","2026-27")},
}


def subjects(prefix, semester):
    if prefix in ("CS","EC") and semester == 1:
        return ["MA101","CS101","PH101","EE101","HS101","CS151"]
    if prefix == "CS" and semester == 2:
        return ["MA201","CS201","CS202","EC201","HS201","CS251"]
    return [f"{prefix}{semester}{suffix}" for suffix in ("01","02","03","04","05","51")]


def configure(db):
    if get_settings().ENVIRONMENT != "development":
        raise RuntimeError("Only development fixtures can be configured.")
    changes = {}
    for c, code in db.execute(select(Course, Institution.aicte_code).join(Institution)):
        spec = COHORTS.get((code,c.course_name,c.branch,c.academic_year))
        if not spec:
            continue
        prefix, length = spec
        plan = db.get(Schedule,c.id)
        create_plan = plan is None
        if create_plan:
            # Some historical demo admissions already have five semesters.
            latest = max(db.scalars(select(Enrolment.current_semester).where(Enrolment.course_id==c.id)), default=1)
            length = max(length, 2*((latest+1)//2))
            plan = Schedule(course_id=c.id,first=date(int(c.academic_year[:4])+1,1,1),
                            months=6,maximum=length,enabled=False,applied=0)
            db.add(plan)
        target = db.get(CreditTarget,c.id)
        if target is None:
            db.add(CreditTarget(course_id=c.id,required=plan.maximum*18))
        rules = {}
        for term in range(1,plan.maximum+1):
            if db.get(SemesterRule,(c.id,term)):
                continue
            codes = sorted(subjects(prefix,term))
            rule = SemesterRule(course_id=c.id, semester=term, subjects=json.dumps(codes),
                                bands=json.dumps([[float(a),float(b)] for a,b in BANDS]))
            existing = db.scalars(select(CreditEntry).join(Enrolment).where(
                Enrolment.course_id==c.id,CreditEntry.semester==term,CreditEntry.transferred.is_(False)))
            if any(r.code not in codes or grade_points(rule,r.marks,r.max_marks)!=r.points for r in existing):
                raise ValueError(f"Published grades conflict with demo course {c.id} semester {term}.")
            db.add(rule)
            rules[term] = codes
        if rules or create_plan or not target:
            changes[c.id] = len(rules)
            record_audit_event(db,actor_user_id=None,actor_role="SYSTEM",entity_type="COURSE",
                entity_id=c.id,action="DEMO_GRADING_CONFIGURED",reason="Development presentation setup",
                new_value={"subjects":rules,"bands":BANDS,"added_calendar":create_plan,
                           "added_target":None if target else plan.maximum*18})
            db.flush()
    return changes


if __name__ == "__main__":
    with SessionLocal.begin() as session:
        print("Added semester rules by demo course", configure(session))
