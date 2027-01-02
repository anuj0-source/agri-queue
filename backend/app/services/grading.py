"""Rules operate on published credits only, including transferred results."""
import json
from decimal import Decimal
from sqlalchemy import select
from app.models.workflows import CreditEntry, SemesterRule


def managed(db, course):
    return db.scalar(select(SemesterRule.course_id).where(SemesterRule.course_id == course).limit(1)) is not None


def grade_points(rule, marks, maximum):
    if not rule or not json.loads(rule.bands):
        return None
    try:
        score, total = Decimal(str(marks)), Decimal(str(maximum))
        if not score.is_finite() or not total.is_finite() or not 0 <= score <= total or total <= 0:
            return None
        for cutoff, points in json.loads(rule.bands):
            if score * 100 >= Decimal(str(cutoff)) * total:
                return points
    except ArithmeticError:
        return None
    return None


def result_block(db, e, through, *, graduation=False):
    grades = db.scalars(select(CreditEntry).where(CreditEntry.enrolment_id == e.id)).all()
    failed = sorted(g.code for g in grades if g.points < 4)
    if failed:
        return "Resolve failing subject grades: " + ", ".join(failed)
    rules = {r.semester:r for r in db.scalars(select(SemesterRule).where(SemesterRule.course_id == e.course_id))}
    if not rules:
        # Calendar-only cohorts still need recorded passes in every term to graduate.
        if graduation:
            recorded = {g.semester for g in grades}
            for term in range(1, through + 1):
                if term not in recorded:
                    return f"Semester {term} results missing."
        return None
    for term in range(1, through+1):
        if term not in rules:
            return f"Configure semester {term} requirements."
        passed = {g.code for g in grades if g.semester == term}
        missing = set(json.loads(rules[term].subjects)) - passed
        if missing:
            return f"Semester {term} results missing: " + ", ".join(sorted(missing))
    return None


def review_required(db, course):
    from app.models.workflows import ResultBatch
    return managed(db,course) or db.scalar(select(ResultBatch.id).where(
        ResultBatch.course_id==course,ResultBatch.state!="DISCARDED").limit(1)) is not None
