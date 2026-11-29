#!/usr/bin/env python3
"""Genera un CV (.docx y, si hay LibreOffice, .pdf) a partir de un perfil base y una oferta.

Uso:
  python3 build_cv.py --profile cv/base/profile.json --offer oferta.json --out cv/applications/<slug>/cv

oferta.json (todo opcional):
  {"headline": "...", "summary": "...", "tags": ["playwright", "api"], "max_bullets": 4}

Reglas: solo usa texto que ya existe en el perfil. Los bullets se eligen y ordenan por etiquetas
coincidentes con la oferta; no se inventa ni se reescribe ningún dato.
Dependencia: python-docx (ver requirements.txt). Recomendado en un venv local:
  python3 -m venv .venv && .venv/bin/pip install -r .agents/skills/cv-tuning/scripts/requirements.txt
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

try:
    from docx import Document
    from docx.shared import Mm, Pt, RGBColor
except ImportError:
    sys.exit("Falta python-docx. Instálalo en un venv: python3 -m venv .venv && .venv/bin/pip install python-docx")


def pick_bullets(bullets, tags, limit):
    wanted = {t.lower() for t in tags}
    def score(b):
        return len(wanted & {t.lower() for t in b.get("tags", [])})
    ranked = sorted(enumerate(bullets), key=lambda ib: (-score(ib[1]), ib[0]))
    chosen = [b for _, b in ranked[:limit]]
    # Mantiene el orden original del perfil entre los elegidos.
    return [b for b in bullets if b in chosen]


def joined(*parts):
    return " | ".join(p.strip() for p in parts if p and p.strip())


def build(profile, offer, out_stem):
    """Arma el .docx. Los campos vacíos se omiten (la plantilla vacía genera un CV mínimo válido)."""
    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(10.5)
    tags = offer.get("tags", [])
    limit = int(offer.get("max_bullets", 4))

    if not (profile.get("name") or "").strip():
        print("Aviso: el perfil no tiene nombre; completa cv/base/profile.json antes de enviar el CV", file=sys.stderr)
    doc.add_heading((profile.get("name") or "").strip() or "Nombre", level=0)
    headline = offer.get("headline") or profile.get("headline", "")
    if headline:
        doc.add_paragraph(headline)
    c = profile.get("contact", {})
    contact = joined(c.get("email"), c.get("phone"), c.get("location"), c.get("linkedin"), c.get("site"))
    if contact:
        doc.add_paragraph(contact)

    summary = offer.get("summary") or profile.get("summary", "")
    if summary:
        doc.add_heading("Resumen", level=1)
        doc.add_paragraph(summary)

    wanted = {t.lower() for t in tags}
    skill_lines = []
    for g in profile.get("skills", []):
        items = sorted((i for i in g.get("items", []) if i.strip()), key=lambda s: 0 if s.lower() in wanted else 1)
        if items:
            group = (g.get("group") or "").strip()
            skill_lines.append(f"{group}: {', '.join(items)}" if group else ", ".join(items))
    if skill_lines:
        doc.add_heading("Habilidades", level=1)
        for line in skill_lines:
            doc.add_paragraph(line)

    jobs = [j for j in profile.get("experience", []) if joined(j.get("role"), j.get("company"), j.get("period"))]
    if jobs:
        doc.add_heading("Experiencia", level=1)
        for job in jobs:
            doc.add_paragraph().add_run(joined(job.get("role"), job.get("company"), job.get("period"))).bold = True
            bullets = [b for b in job.get("bullets", []) if (b.get("text") or "").strip()]
            for b in pick_bullets(bullets, tags, limit):
                doc.add_paragraph(b["text"], style="List Bullet")

    education = [e for e in profile.get("education", []) if joined(e.get("title"), e.get("school"), e.get("period"))]
    if education:
        doc.add_heading("Educación", level=1)
        for e in education:
            doc.add_paragraph(joined(e.get("title"), e.get("school"), e.get("period")))
    languages = [l for l in profile.get("languages", []) if (l.get("name") or "").strip()]
    if languages:
        doc.add_heading("Idiomas", level=1)
        doc.add_paragraph(", ".join(f"{l['name']} ({l['level']})" if l.get("level") else l["name"] for l in languages))

    out_stem.parent.mkdir(parents=True, exist_ok=True)
    docx_path = out_stem.with_suffix(".docx")
    doc.save(docx_path)
    print(docx_path)
    office = shutil.which("soffice") or shutil.which("libreoffice")
    pdf_path = out_stem.with_suffix(".pdf")
    if office:
        subprocess.run([office, "--headless", "--convert-to", "pdf", "--outdir", str(out_stem.parent), str(docx_path)], check=False, capture_output=True)
    if pdf_path.exists():
        print(pdf_path)
    else:
        print("Sin LibreOffice (o la conversión falló): solo se generó el .docx", file=sys.stderr)


def build_doc(data, out_stem):
    """.docx desde el documento ya validado que genera `bun run cv build` (source/<nombre>.json)."""
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Mm(210), Mm(297)
    sec.left_margin = sec.right_margin = Mm(17)
    sec.top_margin = sec.bottom_margin = Mm(14)
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(10)
    doc.styles["Normal"].paragraph_format.space_after = Pt(2)

    def bold_para(text):
        doc.add_paragraph().add_run(text).bold = True

    def labeled(label, text):
        p = doc.add_paragraph(style="List Bullet")
        p.add_run(label + (": " if text else "")).bold = True
        p.add_run(text)

    accent = RGBColor(0x20, 0x3C, 0x5E)
    for style, size in (("Title", 20), ("Heading 1", 10.5), ("Heading 2", 10)):
        font = doc.styles[style].font
        font.name, font.size, font.color.rgb = "Calibri", Pt(size), accent
        doc.styles[style].paragraph_format.space_before = Pt(0 if style == "Title" else 8)
        doc.styles[style].paragraph_format.space_after = Pt(2)

    doc.add_heading(data["name"], level=0)
    bold_para(data["headline"])
    doc.add_paragraph(" · ".join(data["contact"]))
    for s in data["sections"]:
        if s["id"] == "earlier":
            doc.add_heading(s["title"], level=2)
        else:
            doc.add_heading(s["title"].upper(), level=1)
        for text in s.get("paragraphs", []):
            doc.add_paragraph(text)
        for k in s.get("skills", []):
            labeled(k["label"], k["items"])
        for e in s.get("entries", []):
            bold_para(e["title"])
            if e.get("meta"):
                doc.add_paragraph().add_run(e["meta"]).italic = True
            if e.get("intro"):
                doc.add_paragraph(e["intro"])
            for b in e.get("bullets", []):
                doc.add_paragraph(b, style="List Bullet")
            for block in e.get("blocks") or []:
                bold_para(block["title"])
                for b in block["bullets"]:
                    doc.add_paragraph(b, style="List Bullet")
        for c in s.get("compact", []):
            labeled(c["label"], c["text"])
    doc.core_properties.title = f"{data['name']} · CV"
    doc.core_properties.author = data["name"]
    doc.core_properties.comments = ""
    out_stem.parent.mkdir(parents=True, exist_ok=True)
    path = out_stem.parent / (out_stem.name + ".docx")
    doc.save(path)
    print(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--doc", default=None, help="documento validado por bun run cv (solo .docx)")
    ap.add_argument("--profile", default="cv/base/profile.json")
    ap.add_argument("--offer", default=None)
    ap.add_argument("--out", required=True, help="ruta sin extensión")
    a = ap.parse_args()
    if a.doc:
        build_doc(json.loads(Path(a.doc).read_text()), Path(a.out))
        return
    profile = json.loads(Path(a.profile).read_text())
    body = json.dumps({k: v for k, v in profile.items() if k != "never_include"}, ensure_ascii=False).lower()
    for banned in profile.get("never_include", []):
        if banned and banned.lower() in body:
            sys.exit(f"El perfil contiene un dato de never_include: {banned!r}")
    offer = json.loads(Path(a.offer).read_text()) if a.offer else {}
    build(profile, offer, Path(a.out))


if __name__ == "__main__":
    main()
