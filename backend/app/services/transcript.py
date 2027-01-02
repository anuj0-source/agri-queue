"""Printable statements generated from the current published ledger."""
from io import BytesIO
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle
from app.services.progression import local_date
from app.services.credits import aggregate
from types import SimpleNamespace


def render_record(e, grades, semester=None):
    output = BytesIO()
    title = f"Semester {semester} marksheet" if semester else "Consolidated transcript"
    doc = SimpleDocTemplate(output,pagesize=A4,leftMargin=38,rightMargin=38,topMargin=65,bottomMargin=56,title=title)
    green = colors.HexColor("#15564a")
    body = ParagraphStyle("body",fontSize=10,leading=15,textColor=colors.HexColor("#203b34"))
    def line(value, size=10, space=4):
        return Paragraph(escape(str(value)),ParagraphStyle("record",parent=body,fontSize=size,
            leading=size+5,spaceAfter=space,fontName="Helvetica-Bold" if size>10 else "Helvetica"))
    def frame(c,doc):
        c.setFillColor(green)
        c.rect(0,793,596,49,fill=1,stroke=0)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold",12)
        c.drawString(38,812,"Vidya Setu   /   Academic records")
        c.drawRightString(556,812,str(local_date()))
        c.setFillColor(green)
        c.setFont("Helvetica",9)
        c.drawString(38,30,"Published results   /   T = transferred credit   /   Pass threshold 4 of 10")
        c.drawRightString(556,30,"Page "+str(doc.page))
    story=[line(e.institution.name,13),line(title,22,12),line(e.submitted_name,14),
           line(f"Student ID {e.institution_student_id}   |   APAAR {e.student_identity.masked_apaar}"),
           line(f"{e.course.course_name} - {e.course.branch}   |   {e.academic_year}",10,14)]
    for term in grades["terms"]:
        t=term["semester"]
        if semester and semester!=t:
            continue
        heading=line(f"Semester {t}   /   SGPA {term['gpa']:.2f}   /   Credits {term['earned']:g} of {term['attempted']:g}",12,7)
        heading.keepWithNext=True
        story.append(heading)
        rows=[["Code","Subject","Marks","Credits","Points","Result"]]
        for r in grades["entries"]:
            if r["semester"]!=t:
                continue
            marks="-" if r["marks"] is None else f"{r['marks']:g}/{r['max_marks']:g}"
            rows.append([line(r["code"]),line(r["title"]+(" (T)" if r["transferred"] else "")),
                         line(marks),f"{r['credits']:g}",f"{r['points']:g}","Pass" if r["points"]>=4 else "Fail"])
        table=Table(rows,colWidths=[76,198,76,56,54,58],repeatRows=1,spaceAfter=18)
        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),green),("TEXTCOLOR",(0,0),(-1,0),colors.white),
             ("ROWBACKGROUNDS",(0,1),(-1,-1),[colors.white,colors.HexColor("#eff5f0")]),
             ("VALIGN",(0,0),(-1,-1),"MIDDLE"),("FONTSIZE",(0,0),(-1,-1),9),
             ("TOPPADDING",(0,0),(-1,-1),7),("BOTTOMPADDING",(0,0),(-1,-1),7)]))
        story.append(table)
    totals=aggregate([SimpleNamespace(**r) for r in grades["entries"] if not semester or r["semester"]<=semester])
    story.append(line(f"Cumulative GPA {totals['gpa']:.2f} / 10   |   Credits earned {totals['earned']:g}",13))
    doc.build(story,onFirstPage=frame,onLaterPages=frame)
    return output.getvalue()
