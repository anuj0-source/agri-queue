from sqlalchemy import select
from app.models.workflows import CreditEntry, CreditTarget


def aggregate(rows):
    attempted = sum(x.credits for x in rows)
    earned = sum(x.credits for x in rows if x.points >= 4)
    weighted = sum(x.credits*x.points for x in rows)
    return dict(earned=earned,attempted=attempted,gpa=round(weighted/attempted,2) if attempted else None)


def ledger(db,e):
    target = db.get(CreditTarget,e.course_id)
    rows = db.scalars(select(CreditEntry).where(CreditEntry.enrolment_id==e.id)
                      .order_by(CreditEntry.semester,CreditEntry.code)).all()
    return dict(**aggregate(rows),required=target.required if target else None,
        terms=[dict(semester=t,cumulative=aggregate([x for x in rows if x.semester<=t])["gpa"],**aggregate([x for x in rows if x.semester==t]))
               for t in sorted({x.semester for x in rows})],
        entries=[dict(id=r.id,semester=r.semester,title=r.title,code=r.code,
                      marks=r.marks,max_marks=r.max_marks,points=r.points,credits=r.credits,transferred=r.transferred) for r in rows])
