"""Generate and verify synthetic publishing fixtures using the Netyarn converter."""
from __future__ import annotations

import argparse
from base64 import b64encode
from html import escape
from io import BytesIO
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from lxml import etree
from PIL import Image, ImageDraw
from docx import Document
from docx.enum.style import WD_STYLE_TYPE

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import manuscript_exchange as exchange


def art(index: int, alt: str) -> str:
    canvas = Image.new("RGB", (720, 480), (235, 232, 217))
    draw = ImageDraw.Draw(canvas)
    color = (40 + index * 7 % 150, 85 + index * 13 % 130, 110 + index * 11 % 130)
    x = 45 + index * 17 % 500
    draw.ellipse((x, 55, x + 100, 155), fill=color)
    draw.polygon(((0, 355), (160, 235), (350, 365), (550, 250), (720, 310), (720, 480), (0, 480)), fill=(43, 88, 74))
    draw.rectangle((315, 295 + index % 35, 396, 386), fill=(244, 195, 115))
    data = BytesIO()
    canvas.save(data, format="PNG")
    return '<img src="data:image/png;base64,' + b64encode(data.getvalue()).decode() + '" alt="' + escape(alt) + '">'


def corpus():
    picture = []
    for i in range(1, 33):
        alt = f"Spread {i:02d} shows a paper lantern against the hills"
        picture.append({"title": f"Spread {i:02d}", "credit": "Illustration by QA Studio",
                        "html": f'<p>Lantern {i} drifted past the hills.</p><figure>{art(i, alt)}<figcaption>The lantern trail, spread {i}.</figcaption></figure>'})
    manuscript = []
    for i in range(1, 49):
        sections = [f'<h2 id="setting">Setting {i}</h2><h3 id="setting">Witness {i}</h3><h4>Ledger entry {i}</h4>',
                    '<p>A <strong>sealed ledger</strong> lay beside an <em>unlit lantern</em>.</p>',
                    '<blockquote><p>Check the tide before opening the gate.</p></blockquote>',
                    '<ul><li>Compass</li><li>Map</li></ul><ol><li>Record the hour</li><li>Call the keeper</li></ol>']
        sections += [f'<p>Chapter {i}, watch entry {j}. ' +
                     'The keeper waited near the northern window. She wrote the hour in the ledger before she crossed the yard. ' * 4
                     + '</p>' for j in range(1, 19)]
        sections.append(f'<p>Final marker for chapter {i}.</p>')
        if i % 8 == 0:
            sections.append(f'<h1>Supplement {i}</h1>')
            sections.append(art(60 + i, f"Diagram {i} shows the north gate and river crossing"))
        manuscript.append({"title": f"Chapter {i:02d}", "credit": "By QA Studio", "html": "".join(sections)})
    for name, chapters in (("lantern-trail", picture), ("keepers-ledger", manuscript)):
        yield name, {"title": name.replace("-", " ").title(), "author": "QA Studio", "chapters": chapters}


def verify_package(file: Path, kind: str, total: int, images: int):
    with ZipFile(file) as package:
        assert package.testzip() is None
        if kind == "epub":
            assert package.read("mimetype") == b"application/epub+zip"
            toc = etree.fromstring(package.read("EPUB/nav.xhtml"))
            entries = toc.xpath('//*[local-name()="nav"]/*[local-name()="ol"]/*[local-name()="li"]/*[local-name()="a"]')
            assert len(entries) == total
            assert [entry.get("href") for entry in entries] == [f"chapter-{i}.xhtml" for i in range(1, total + 1)]
            assert all("EPUB/" + entry.get("href") in package.namelist() for entry in entries)
            nested = toc.xpath('//*[local-name()="a" and contains(@href,"#")]')
            assert len(nested) == (0 if total == 32 else 150)
            assert len({entry.get("href") for entry in nested}) == len(nested)
            for entry in nested:
                chapter, anchor = entry.get("href").split("#")
                content = etree.fromstring(package.read("EPUB/" + chapter))
                assert content.xpath('//*[@id=$anchor]', anchor=anchor)
            if nested:
                assert toc.xpath('//*[local-name()="a" and text()="Ledger entry 1"]/../../parent::*[local-name()="li"]/*[local-name()="a" and text()="Witness 1"]')
            assert len([name for name in package.namelist() if name.startswith("EPUB/images/")]) == images
        else:
            document = etree.fromstring(package.read("word/document.xml"))
            headings = document.xpath('//*[local-name()="pStyle" and @*[local-name()="val"]="Heading1"]')
            assert len(headings) == total
            assert len(document.xpath('//*[local-name()="docPr" and @descr]')) == images


def run(output: Path):
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="netyarn-publishing-") as assets:
        exchange.ASSETS = Path(assets)
        legacy = Document()
        legacy.styles.add_style("Netyarn Credit",WD_STYLE_TYPE.PARAGRAPH)
        legacy.add_heading("Legacy chapter", 1)
        legacy.add_heading("Legacy level four", 5)
        legacy_data = BytesIO()
        legacy.save(legacy_data)
        assert exchange.import_manuscript(legacy_data.getvalue(),"docx")["chapters"][0]["body"] == "#### Legacy level four"
        for name, book in corpus():
            illustrated = name == "lantern-trail"
            for kind, export in (("docx", exchange.word_export), ("epub", exchange.epub_export)):
                file = output / f"{name}.{kind}"
                data = export(book)
                file.write_bytes(data)
                verify_package(file, kind, len(book["chapters"]), 32 if illustrated else 6)
                parsed = exchange.import_manuscript(data, kind)
                source = book["chapters"]
                assert [c["title"] for c in parsed["chapters"]] == [c["title"] for c in source]
                assert not parsed["warnings"], parsed["warnings"]
                for i, chapter in enumerate(parsed["chapters"], 1):
                    body = chapter["body"]
                    if illustrated:
                        assert f"Spread {i:02d} shows a paper lantern" in body
                        assert f"Lantern {i} drifted" in body
                    else:
                        for token in (f"## Setting {i}", f"### Witness {i}", f"#### Ledger entry {i}",
                                      "**sealed ledger**", "*unlit lantern*", "> Check the tide", "- Compass",
                                      "1. Record the hour", f"Final marker for chapter {i}."):
                            assert token in body, (kind, chapter["title"], token)
                        if i % 8 == 0:
                            assert f"Diagram {i} shows the north gate" in body
                            assert f"# Supplement {i}" in body
                print(f"{file.name}: {len(source)} chapters, {32 if illustrated else 6} images, {len(data):,} bytes, zero warnings")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    run(parser.parse_args().output)
