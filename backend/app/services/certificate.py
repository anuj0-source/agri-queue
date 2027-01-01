"""Printable institutional completion certificate from an immutable issue snapshot."""
from io import BytesIO
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen.canvas import Canvas


def render(record, serial):
    buffer = BytesIO()
    width, height = landscape(A4)
    pdf = Canvas(buffer, pagesize=(width,height))
    pdf.setTitle("Certificate of completion " + serial)
    pine, gold = "#174c40", "#976226"
    pdf.setFillColorRGB(.998,.99,.96)
    pdf.rect(0,0,width,height,stroke=0,fill=1)
    for margin, colour in [(24,pine),(30,gold)]:
        pdf.setStrokeColor(colour)
        pdf.rect(margin,margin,width-2*margin,height-2*margin)

    def line(y, value, size=13, face="Helvetica", colour=pine):
        pdf.setFillColor(colour)
        text = " ".join(str(value).split())
        size = min(size, size*(width-112)/max(1,pdf.stringWidth(text,face,size)))
        pdf.setFont(face,size)
        pdf.drawCentredString(width/2,y,text)

    line(518,record["institution"],24,"Times-Bold")
    line(490,record["code"],11,colour=gold)
    line(412,"Certificate of completion",42,"Times-Roman")
    line(370,"This certifies that")
    line(325,record["name"],30,"Times-Italic")
    line(292,"Student ID   "+record["roll"]+"      /      APAAR ID   "+record["apaar"],12)
    line(252,"completed the following programme on "+record["graduated"])
    line(214,record["award"],23,"Times-Bold")
    line(182,record["course"])
    line(110,"Institutional record   /   "+serial,12,colour=gold)
    line(80,"Issued "+record["issued"]+"   ·   Confirm the serial and issue details with the issuing institution.",10)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
