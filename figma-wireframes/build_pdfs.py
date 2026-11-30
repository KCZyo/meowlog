"""Rebuild the two wireframe PDF decks (and refresh png/) from svg/.

Run after gen_wireframes.py. Needs PyMuPDF:  pip install pymupdf
Page order matches the shipped decks: verify, welcome, auth, follow-lists,
moderator, my-posts, notifications, post-detail, profile, reset-password,
settings, tag, timeline.
"""
import os

import pymupdf as fitz

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = os.path.join(HERE, "svg")
PNG = os.path.join(HERE, "png")

ORDER = ["verify", "welcome", "auth", "follow-lists", "moderator", "my-posts",
         "notifications", "post-detail", "profile", "reset-password", "settings",
         "tag", "timeline"]
SIZES = {"desktop": (1440, 900), "mobile": (390, 844)}

for canvas, (w, h) in SIZES.items():
    doc = fitz.open()
    for name in ORDER:
        sdoc = fitz.open(os.path.join(SVG, f"{name}-{canvas}.svg"))
        pdfdoc = fitz.open("pdf", sdoc.convert_to_pdf())
        doc.insert_pdf(pdfdoc)
        sdoc.close()
        pdfdoc.close()
    out = os.path.join(HERE, f"MeowLogWireframes_{canvas.capitalize()}.pdf")
    doc.save(out, garbage=4, deflate=True)
    print("wrote", out, "pages:", len(doc))
    doc.close()

os.makedirs(PNG, exist_ok=True)
for fn in sorted(os.listdir(SVG)):
    if not fn.endswith(".svg"):
        continue
    stem = fn[:-4]
    w, h = SIZES[stem.rsplit("-", 1)[1]]
    doc = fitz.open(os.path.join(SVG, fn))
    doc[0].get_pixmap(matrix=fitz.Matrix(1, 1)).save(os.path.join(PNG, stem + ".png"))
    doc.close()
print("pngs refreshed:", len([f for f in os.listdir(PNG) if f.endswith(".png")]))
