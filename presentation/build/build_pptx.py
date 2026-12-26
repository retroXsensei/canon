"""
Turns the JSON produced by extract.py into a real, fully-editable .pptx
using native shapes (rectangles, text boxes, pictures, tables, connectors).

Usage:
    python build_pptx.py <slides.json> <output.pptx>
"""
import sys
import json
import os
import io
import base64
from lxml import etree
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn

PX_TO_EMU = 9525  # 1 CSS px @ 96dpi -> EMU

SCALE = {"Host Grotesk": 0.97, "JetBrains Mono": 1.0}  # Segoe UI runs slightly wider than Host Grotesk
ALIGN_MAP = {
    "left": PP_ALIGN.LEFT,
    "right": PP_ALIGN.RIGHT,
    "center": PP_ALIGN.CENTER,
    "justify": PP_ALIGN.JUSTIFY,
    "start": PP_ALIGN.LEFT,
    "end": PP_ALIGN.RIGHT,
}


def emu(px):
    return Emu(int(round(px * PX_TO_EMU)))


def hex_to_rgb(h):
    return RGBColor.from_string(h)


def set_alpha(color_format, alpha):
    """python-pptx has no public alpha/transparency setter; inject <a:alpha>."""
    if alpha >= 1.0:
        return
    srgb = color_format._xFill.find(qn("a:srgbClr"))
    if srgb is None:
        return
    for tag in ("a:alpha",):
        existing = srgb.find(qn(tag))
        if existing is not None:
            srgb.remove(existing)
    node = srgb.makeelement(qn("a:alpha"), {"val": str(int(alpha * 100000))})
    srgb.append(node)


FONTS = {"Host Grotesk": "Segoe UI", "JetBrains Mono": "Consolas"}  # installed with Windows and Office


def font_of(run):
    name = FONTS.get(run.get("font_family"), "Segoe UI")
    w = run.get("weight", 400)
    if name == "Segoe UI" and w >= 500:
        return "Segoe UI Semibold", False
    return name, w >= 600


def apply_fill(shape, el):
    if el.get("gradient"):
        g = el["gradient"]
        spPr = shape._element.spPr
        for tag in ("a:noFill", "a:solidFill", "a:gradFill"):
            for n in spPr.findall(qn(tag)):
                spPr.remove(n)
        stop = lambda pos, c: f'<a:gs pos="{pos}"><a:srgbClr val="{c[0]}"><a:alpha val="{int(c[1] * 100000)}"/></a:srgbClr></a:gs>'
        ang = int(((g["angle"] - 90) % 360) * 60000)
        xml = f'<a:gradFill xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" rotWithShape="1"><a:gsLst>{stop(int(g["from"][2] * 1000), g["from"])}{stop(int(g["to"][2] * 1000), g["to"])}</a:gsLst><a:lin ang="{ang}" scaled="0"/></a:gradFill>'
        spPr.insert(list(spPr).index(spPr.find(qn("a:prstGeom"))) + 1, etree.fromstring(xml))
        return
    if el.get("fill"):
        shape.fill.solid()
        shape.fill.fore_color.rgb = hex_to_rgb(el["fill"])
        set_alpha(shape.fill.fore_color, el.get("fill_alpha", 1.0) * el.get("opacity", 1.0))
    else:
        shape.fill.background()


def apply_line(shape, el):
    if el.get("border_color") and el.get("border_width", 0) > 0:
        shape.line.color.rgb = hex_to_rgb(el["border_color"])
        shape.line.width = Pt(max(el["border_width"], 0.25) * 0.75)
        alpha = el.get("border_alpha", 1.0)
        if alpha < 1.0:
            ln = shape._element.spPr.find(qn("a:ln"))
            clr = ln.find(qn("a:solidFill")).find(qn("a:srgbClr"))
            clr.append(clr.makeelement(qn("a:alpha"), {"val": str(int(alpha * 100000))}))
    else:
        shape.line.fill.background()


def apply_shadow(shape, el):
    # get_or_add_effectLst() both suppresses theme-inherited effects (idx=2 in
    # <p:style> can carry a default shadow) and, unlike a raw append, reuses
    # the same element instead of risking a second sibling <a:effectLst>
    # (invalid per schema — CT_ShapeProperties allows at most one).
    spPr = shape._element.spPr
    effectLst = spPr.get_or_add_effectLst()
    if not el.get("shadow"):
        return
    outerShdw = effectLst.makeelement(qn("a:outerShdw"), {
        "blurRad": "90000", "dist": "30000", "dir": "5400000", "rotWithShape": "0",
    })
    clr = effectLst.makeelement(qn("a:srgbClr"), {"val": "000000"})
    alpha = clr.makeelement(qn("a:alpha"), {"val": "35000"})
    clr.append(alpha)
    outerShdw.append(clr)
    effectLst.append(outerShdw)


def add_rect(slide, el):
    shape_type = MSO_SHAPE.OVAL if el.get("radius", 0) >= min(el["w"], el["h"]) / 2 and abs(el["w"] - el["h"]) < 1 else MSO_SHAPE.ROUNDED_RECTANGLE if el.get("radius", 0) > .9 else MSO_SHAPE.RECTANGLE
    shape = slide.shapes.add_shape(
        shape_type, emu(el["x"]), emu(el["y"]), emu(el["w"]), emu(el["h"])
    )
    if shape_type == MSO_SHAPE.ROUNDED_RECTANGLE and el["h"] > 0:
        try:
            shape.adjustments[0] = min(0.5, el["radius"] / min(el["w"], el["h"]))
        except Exception:
            pass
    apply_fill(shape, el)
    apply_line(shape, el)
    apply_shadow(shape, el)
    if el.get("rotation"):
        shape.rotation = el["rotation"]
    shape.text_frame.word_wrap = True
    return shape


def add_text(slide, el):
    x, w = el["x"], el["w"]
    align = (el.get("paragraphs") or [{}])[0].get("align", "left")
    extra = max(6.0, w * 0.08) if el.get("nowrap") else 3.0
    if align == "center":
        x -= extra / 2
    elif align in ("right", "end"):
        x -= extra
    w += extra
    tb = slide.shapes.add_textbox(emu(x), emu(el["y"]), emu(w), emu(el["h"]))
    tf = tb.text_frame
    tf.word_wrap = not el.get("nowrap", False)
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.TOP
    paragraphs = el.get("paragraphs", [])
    for i, para in enumerate(paragraphs):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = ALIGN_MAP.get(para.get("align"), PP_ALIGN.LEFT)
        if para.get("line_height"):
            p.line_spacing = Pt(para["line_height"] * 0.75)
        for run_data in para["runs"]:
            r = p.add_run()
            r.text = run_data["text"]
            if run_data.get("letter_spacing"):
                r._r.get_or_add_rPr().set("spc", str(int(round(run_data["letter_spacing"] * 0.75 * 100))))
            f = r.font
            f.size = Pt(round(max(run_data.get("font_size", 12), 1) * SCALE.get(run_data.get("font_family"), 1) * 2) / 2)
            f.italic = run_data.get("italic", False)
            f.underline = run_data.get("underline", False)
            f.name, f.bold = font_of(run_data)
            for tag in ("a:ea", "a:cs"):
                e = r._r.get_or_add_rPr().makeelement(qn(tag), {"typeface": f.name}); r._r.get_or_add_rPr().append(e)
            f.color.rgb = hex_to_rgb(run_data.get("color", "000000"))
    if el.get("rotation"):
        tb.rotation = el["rotation"]
    return tb


def add_picture(slide, el, base_dir):
    src = el.get("src")
    if not src:
        return None
    image_source = None
    if src.startswith("data:"):
        header, _, b64data = src.partition(",")
        image_source = io.BytesIO(base64.b64decode(b64data))
    elif src.startswith(("http://", "https://")):
        print(f"WARNING: remote image URLs are not fetched, skipping: {src}", file=sys.stderr)
        return None
    else:
        path = src if os.path.isabs(src) else os.path.join(base_dir, src)
        if not os.path.exists(path):
            print(f"WARNING: image not found, skipping: {path}", file=sys.stderr)
            return None
        image_source = path
    pic = slide.shapes.add_picture(image_source, emu(el["x"]), emu(el["y"]), emu(el["w"]), emu(el["h"]))
    if el.get("rotation"):
        pic.rotation = el["rotation"]
    if el.get("radius", 0) > 1:
        pic.auto_shape_type = MSO_SHAPE.ROUNDED_RECTANGLE
        pic._element.spPr.find(qn("a:prstGeom")).get_or_add_avLst().append(etree.fromstring(f'<a:gd xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="adj" fmla="val {int(50000 * el["radius"] / (min(el["w"], el["h"]) / 2))}"/>'))
    if el.get("outline"):
        m = [int(float(v)) for v in el["outline"][0][4:-1].split(",")[:3]]
        pic.line.color.rgb = RGBColor(*m); pic.line.width = Pt(el["outline"][1] * .75)
    elif el.get("border_color") and el.get("border_width"):
        pic.line.color.rgb = hex_to_rgb(el["border_color"]); pic.line.width = Pt(el["border_width"] * .75)
        c = pic._element.spPr.find(qn("a:ln")).find(qn("a:solidFill")).find(qn("a:srgbClr"))
        if el["border_alpha"] < 1: c.append(c.makeelement(qn("a:alpha"), {"val": str(int(el["border_alpha"] * 100000))}))
    if el.get("opacity", 1) < .99:
        blip = pic._element.find(".//" + qn("a:blip"))
        blip.append(blip.makeelement(qn("a:alphaModFix"), {"amt": str(int(el["opacity"] * 100000))}))
    pic._element.nvPicPr.cNvPr.set("descr", el.get("alt") or "")
    return pic


def add_line(slide, el):
    horizontal = el["w"] >= el["h"]
    x1, y1 = el["x"], el["y"]
    if horizontal:
        x2, y2 = el["x"] + el["w"], el["y"]
    else:
        x2, y2 = el["x"], el["y"] + el["h"]
    connector = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, emu(x1), emu(y1), emu(x2), emu(y2))
    color = el.get("fill") or el.get("border_color") or "000000"
    connector.line.color.rgb = hex_to_rgb(color)
    connector.line.width = Pt(max(el.get("border_width") or el.get("h") or 1, 0.75) * 0.75)
    return connector


def add_wire(slide, el):
    """Editable freeform line (straight, bent or curved) with a native arrowhead."""
    pts = [p for _, ps in el["segs"] for p in ps]
    x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
    w, h = max(p[0] for p in pts) - x0, max(p[1] for p in pts) - y0
    pt = lambda p: f'<a:pt x="{int(round((p[0] - x0) * PX_TO_EMU))}" y="{int(round((p[1] - y0) * PX_TO_EMU))}"/>'
    tag = {"M": "moveTo", "L": "lnTo", "C": "cubicBezTo"}
    path = "".join(f"<a:{tag[op]}>{''.join(pt(p) for p in ps)}</a:{tag[op]}>" for op, ps in el["segs"])
    W, H = int(round(w * PX_TO_EMU)), int(round(h * PX_TO_EMU))
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, emu(x0), emu(y0), Emu(W), Emu(H))
    shape.name = "Connector"
    spPr = shape._element.spPr
    old = spPr.find(qn("a:prstGeom")); at = list(spPr).index(old); spPr.remove(old)
    ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    spPr.insert(at, etree.fromstring(f'<a:custGeom {ns}><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="{W}" h="{H}" fill="none">{path}</a:path></a:pathLst></a:custGeom>'))
    dash = '<a:prstDash val="dash"/>' if el.get("dash") else ""
    head = '<a:tailEnd type="triangle" w="med" len="med"/>' if el.get("head") else ""
    spPr.insert(at + 1, etree.fromstring(f'<a:ln {ns} w="{int(el["width"] * PX_TO_EMU)}" cap="rnd"><a:solidFill><a:srgbClr val="{el["color"]}"/></a:solidFill>{dash}<a:round/>{head}</a:ln>'))
    st = shape._element.find(qn("p:style"))
    if st is not None: shape._element.remove(st)
    return shape


def add_table(slide, el):
    rows_data = el.get("rows", [])
    if not rows_data:
        return None
    nrows = len(rows_data)
    ncols = max(len(r) for r in rows_data)
    graphic_frame = slide.shapes.add_table(
        nrows, ncols, emu(el["x"]), emu(el["y"]), emu(el["w"]), emu(el["h"])
    )
    table = graphic_frame.table
    tblPr = table._tbl.tblPr
    for attr in ("firstRow", "bandRow"):
        tblPr.set(attr, "0")
    style_id = tblPr.find(qn("a:tableStyleId"))
    if style_id is None:
        style_id = tblPr.makeelement(qn("a:tableStyleId"), {})
        tblPr.append(style_id)
    style_id.text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"
    widest = max(rows_data, key=len)
    if all(c.get("w") for c in widest):
        for ci, c in enumerate(widest):
            table.columns[ci].width = emu(c["w"])
    for ri, row in enumerate(rows_data):
        for ci in range(ncols):
            cell = table.cell(ri, ci)
            if ci >= len(row):
                cell.text = ""
                continue
            cdata = row[ci]
            cell.text = cdata.get("text", "")
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = cell.margin_right = Emu(9525 * 10)
            cell.margin_top = cell.margin_bottom = Emu(9525 * 3)
            if cdata.get("fill"):
                cell.fill.solid()
                cell.fill.fore_color.rgb = hex_to_rgb(cdata["fill"])
            else:
                cell.fill.background()
            tcPr = cell._tc.get_or_add_tcPr()
            ln = etree.fromstring('<a:lnB xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" w="9525"><a:solidFill><a:srgbClr val="3B4351"/></a:solidFill></a:lnB>')
            tcPr.insert(0, ln)
            for p in cell.text_frame.paragraphs:
                p.alignment = ALIGN_MAP.get(cdata.get("align"), PP_ALIGN.LEFT)
                for r in p.runs:
                    r.font.name, r.font.bold = font_of(cdata)
                    r.font.size = Pt(round(cdata.get("font_size", 12) * .97 * 2) / 2)
                    r.font.color.rgb = hex_to_rgb(cdata.get("color", "000000"))
    if rows_data and el.get("h"):
        for r, hh in zip(table.rows, el.get("row_h") or [el["h"] / nrows] * nrows):
            r.height = emu(hh)
    return graphic_frame


def add_element(slide, el, base_dir):
    kind = el["kind"]
    if kind in ("rect", "background"):
        shape = add_rect(slide, el)
        if el.get("paragraphs"):
            # a background/rect that also carries text runs directly
            tf = shape.text_frame
            tf.word_wrap = True
            for i, para in enumerate(el["paragraphs"]):
                p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
                p.alignment = ALIGN_MAP.get(para.get("align"), PP_ALIGN.LEFT)
                for run_data in para["runs"]:
                    r = p.add_run()
                    r.text = run_data["text"]
                    r.font.size = Pt(max(run_data.get("font_size", 12), 1))
                    r.font.bold = run_data.get("bold", False)
                    r.font.color.rgb = hex_to_rgb(run_data.get("color", "000000"))
    elif kind == "text":
        add_text(slide, el)
    elif kind in ("image", "icon"):
        add_picture(slide, el, base_dir)
    elif kind == "wire":
        add_wire(slide, el)
    elif kind == "line":
        add_line(slide, el)
    elif kind == "table":
        add_table(slide, el)
    else:
        print(f"WARNING: unknown data-pptx kind '{kind}', skipping", file=sys.stderr)


def main():
    json_path, out_path = sys.argv[1], sys.argv[2]
    base_dir = os.path.dirname(os.path.abspath(json_path))
    with open(json_path, encoding="utf-8") as f:
        slides_data = json.load(f)

    prs = Presentation()
    prs.slide_width = emu(slides_data[0]["width"])
    prs.slide_height = emu(slides_data[0]["height"])
    blank_layout = prs.slide_layouts[6]

    for slide_data in slides_data:
        slide = prs.slides.add_slide(blank_layout)
        for el in slide_data["elements"]:
            try:
                add_element(slide, el, base_dir)
            except Exception as exc:
                print(f"WARNING: failed to add element {el.get('kind')}: {exc}", file=sys.stderr)
        slide._element.append(etree.fromstring('<p:transition xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" spd="med"><p:fade/></p:transition>'))
        if slide_data.get("notes"):
            slide.notes_slide.notes_text_frame.text = slide_data["notes"]

    cp = prs.core_properties
    cp.title, cp.author, cp.subject, cp.keywords = "Canon: viva presentation", "Muhammad Zair Khan, Muhammad Asad Ahsan, Rayan Ul Haq, Momin Raza", "Web Technologies end-semester project", ""
    prs.save(out_path)
    print(f"Wrote {len(slides_data)} slide(s) -> {out_path}")


if __name__ == "__main__":
    main()
