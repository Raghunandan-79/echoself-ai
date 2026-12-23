"""Regenerate the blank workbook with XlsxWriter 3.3.7. No Python dependency at runtime."""
from pathlib import Path
import xlsxwriter

root = Path(__file__).resolve().parents[1]
w = xlsxwriter.Workbook(root / "public/pitch-tracker.xlsx")
def style(bg, color="#193934", **options):
    return w.add_format(dict(font_name="Calibri", font_size=11, bg_color=bg,
                             font_color=color, valign="vcenter", text_wrap=True) | options)
title = style("#123F37", "#FFFFFF", bold=True, font_size=17, indent=1)
head = style("#256A59", "#FFFFFF", bold=True, indent=1)
banner = style("#DEF3EA", bold=True, indent=1)
cells = [style(bg, indent=1) for bg in ("#F2F7F5", "#FFFFFF")]
tick = style("#DEF3EA", align="center", checkbox=True)
pct = style("#DEF3EA", bold=True, align="center", num_format="0%")
done = w.add_format({"bg_color":"#D9F1DA", "font_color":"#175132"})

def sheet(name, widths, heading):
    s=w.add_worksheet(name)
    s.hide_gridlines(2)
    s.set_tab_color("#256A59")
    s.set_landscape()
    s.fit_to_pages(1,0)
    for i,width in enumerate(widths):
        s.set_column(i,i,width)
    s.set_row(0,38)
    s.merge_range(0,0,0,len(widths)-1,heading,title)
    s.set_row(1,28)
    return s

s=sheet("Action plan",[11,43,43,34,15],"EchoSelf    /    Pitch action plan")
s.write("A2","Done",banner)
s.write_formula("B2",'=COUNTIF(A5:A9,TRUE)&" of 5 completed"',banner,"0 of 5 completed")
s.write_formula("C2","=COUNTIF(A5:A9,TRUE)/ROWS(A5:A9)",pct,0)
s.merge_range("D2:E2","Update your notes after each test.",banner)
s.merge_range("A3:E3","Tick each completed action. If your Excel version shows TRUE or FALSE, enter TRUE to mark it done.",cells[0])
s.set_row(2,25)
s.write_row("A4",["Done","Priority order","What counts as done","My notes","Revisit"],head)
s.set_row(3,27)
for i in range(5):
    r=i+4
    s.set_row(r,108)
    s.insert_checkbox(r,0,False,tick)
    s.write(r,1,"__TASK%d__"%i,cells[i%2])
    s.write(r,2,"__EVIDENCE%d__"%i,cells[i%2])
    s.write(r,3,"__NOTE%d__"%i,style("#FFF7E5",indent=1))
    s.write(r,4,"No",cells[i%2])
s.data_validation("E5:E9",{"validate":"list","source":["Yes","No"]})
s.conditional_format("B5:C9",{"type":"formula","criteria":"=$A5=TRUE","format":done})
s.conditional_format("E5:E9",{"type":"formula","criteria":'=$E5="Yes"',"format":w.add_format({"bg_color":"#FFDEB8"})})
s.autofilter("A4:E9")
s.freeze_panes(4,1)
s=sheet("Feedback",[24,105],"EchoSelf    /    Coach feedback")
s.write_row("A2",["Focus","Your review"],head)
for i,label in enumerate(["What worked","What to improve","Next pitch"]):
    s.set_row(i+2,255)
    s.write(i+2,0,label,banner)
    s.write(i+2,1,"__REVIEW%d__"%i,cells[i%2])
s.freeze_panes(2,1)
s=sheet("Transcript",[24,105],"EchoSelf    /    Interview transcript")
s.write_row("A2",["Turn","Transcript"],head)
s.write("A3","Pitch",banner)
s.write("B3","Text",cells[0])
s.freeze_panes(2,1)
w.close()
