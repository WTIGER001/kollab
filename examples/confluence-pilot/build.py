"""Build deterministic fictional storage-format samples without network access."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo
import json

ROOT = Path(__file__).parent
SOURCE = """<title>Studio rules</title>
<ac:structured-macro ac:name="multiexcerpt" ac:macro-id="hours">
<ac:parameter ac:name="MultiExcerptName">Hours</ac:parameter>
<ac:rich-text-body><p>Open <strong>Monday to Friday</strong>.</p></ac:rich-text-body>
</ac:structured-macro>
<ac:structured-macro ac:name="drawio" ac:macro-id="plan"><ac:parameter ac:name="diagramName">layout</ac:parameter></ac:structured-macro>
<ac:structured-macro ac:name="gliffy" ac:macro-id="queue"><ac:parameter ac:name="name">queue</ac:parameter></ac:structured-macro>"""
DASHBOARD = """<title>Studio bookings</title>
<ac:structured-macro ac:name="multiexcerpt-include" ac:macro-id="include"><ac:parameter ac:name="PageWithExcerpt">Studio rules</ac:parameter><ac:parameter ac:name="MultiExcerptName">Hours</ac:parameter></ac:structured-macro>
<ac:structured-macro ac:name="aura-progress" ac:macro-id="progress"><ac:parameter ac:name="percent">{percent}</ac:parameter></ac:structured-macro>
<ac:structured-macro ac:name="table-filter" ac:macro-id="report"><ac:rich-text-body><table><tr><th>Studio</th><th>Count</th></tr><tr><td>East</td><td>2</td></tr><tr><td>West</td><td>3</td></tr></table></ac:rich-text-body></ac:structured-macro>
<p>The following five blocks require review.</p>
<ac:structured-macro ac:name="multivote" ac:macro-id="ballot"/>
<ac:structured-macro ac:name="survey" ac:macro-id="satisfaction"/>
<ac:structured-macro ac:name="confiforms" ac:macro-id="requests"/>
<ac:structured-macro ac:name="scriptrunner" ac:macro-id="weekly-report"><ac:plain-text-body><![CDATA[Fictional retired job]]></ac:plain-text-body></ac:structured-macro>
<ac:structured-macro ac:name="assets" ac:macro-id="equipment"/>"""
DRAWING = """<mxfile><diagram id="floor" name="Ground"><mxGraphModel><root>
<mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="2" parent="1" value="Studio" vertex="1"><mxGeometry x="20" y="20" width="100" height="60" as="geometry"/></mxCell>
</root></mxGraphModel></diagram></mxfile>"""
GLIFFY = {"stage": {"objects": [
    {"id": 2, "x": 10, "y": 20, "width": 115, "height": 55, "uid": "rectangle",
     "graphic": {"Type": "Text", "Text": {"html": "Booking"}}}
]}}
for name, pct in [("first", 30), ("changed", 65)]:
    with ZipFile(ROOT / (name + ".zip"), "w") as archive:
        for path, body in {
            "rules.xhtml": SOURCE,
            "bookings.xhtml": DASHBOARD.format(percent=pct),
            "attachments/layout.drawio": DRAWING,
            "attachments/queue.gliffy": json.dumps(GLIFFY),
        }.items():
            archive.writestr(ZipInfo(path), body.encode())

choices = ["East", "West"]
poll = {
    "schema": {"kind": "poll", "title": "Studio preference", "maximum": 1,
               "anonymous": True, "fields": [
                   {"id": "room", "label": "Studio", "kind": "multiple",
                    "choices": choices, "required": True}]},
    "records": [{"id": str(i), "status": "approved", "values": {"room": [v]}}
                for i, v in enumerate(["East", "East", "West"])],
}
(ROOT / "historical-poll.json").write_text(json.dumps(poll, indent=2) + "\n")
