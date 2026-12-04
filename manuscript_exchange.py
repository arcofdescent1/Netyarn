"""Local, bounded DOCX and EPUB conversion for the Netyarn manuscript editor."""
from __future__ import annotations

import base64
import hashlib
import io
import json
import posixpath
import re
import sys
import uuid
from html import escape
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.shared import Inches
from lxml import etree, html
from PIL import Image

ASSETS = Path(__file__).parent / ".manuscript-assets"
MAX_ARCHIVE = 45 * 1024 * 1024
MAX_UNPACKED = 120 * 1024 * 1024
MAX_IMAGE = 20 * 1024 * 1024
XML = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False)
NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
IMAGE_NAME = r"[a-f0-9]{64}\.(?:png|jpg|gif)"
SAFE_LINK = re.compile(r"^(?:https?://|mailto:|#[\w-]+$)[^\s]*$", re.I)

class ConversionError(Exception):
    pass

def tag(node):
    return node.tag.rsplit("}", 1)[-1].lower() if isinstance(node.tag, str) else ""

def xml(data):
    return etree.fromstring(data, XML)

def archive(data):
    if len(data) > MAX_ARCHIVE:
        raise ConversionError("Choose a manuscript under 45 MB.")
    book = ZipFile(io.BytesIO(data))
    entries = book.infolist()
    if len(entries) > 4000 or sum(x.file_size for x in entries) > MAX_UNPACKED:
        raise ConversionError("The manuscript expands beyond the supported size.")
    if any(x.flag_bits & 1 for x in entries):
        raise ConversionError("Password-protected manuscripts are unsupported.")
    return book

def relpath(base, url):
    uri = urlsplit(url)
    if uri.scheme or uri.netloc or not uri.path:
        return ""
    target = posixpath.normpath(posixpath.join(posixpath.dirname(base), unquote(uri.path)))
    return target if not target.startswith(("/", "../")) and "\\" not in target else ""

def clean_image(data):
    if len(data) > MAX_IMAGE:
        raise ConversionError("An image exceeds 20 MB.")
    with Image.open(io.BytesIO(data)) as im:
        if im.width * im.height > 36_000_000:
            raise ConversionError("An image exceeds 36 megapixels.")
        kind = im.format
        im.verify()
    if kind in {"PNG", "JPEG", "GIF"}:
        return data, {"PNG":"png", "JPEG":"jpg", "GIF":"gif"}[kind]
    if kind not in {"WEBP", "BMP", "TIFF"}:
        raise ConversionError("Unsupported image type.")
    with Image.open(io.BytesIO(data)) as im:
        out = io.BytesIO()
        im.convert("RGBA").save(out, format="PNG")
    if out.tell() > MAX_IMAGE:
        raise ConversionError("A converted image exceeds 20 MB.")
    return out.getvalue(), "png"

def stored_image(data):
    data, ext = clean_image(data)
    name = hashlib.sha256(data).hexdigest() + "." + ext
    ASSETS.mkdir(exist_ok=True)
    target = ASSETS / name
    if not target.exists():
        temporary = ASSETS / (uuid.uuid4().hex + ".tmp")
        temporary.write_bytes(data)
        temporary.replace(target)
    return "/manuscript-assets/" + name

def image_link(data, alt, warnings):
    try:
        return "![" + re.sub(r"[\[\]\r\n]", " ", alt or "Illustration") + "](" + stored_image(data) + ")"
    except (ValueError, OSError, ConversionError, Image.DecompressionBombError):
        warnings.add("One or more unsupported or oversized images were omitted.")
        return "[Illustration omitted]"

def md_text(s):
    return re.sub(r"([\\*`_~^+#\[\]])", r"\\\1", s or "")

def wrap(s, marker):
    return re.sub(r"\S(?:[\s\S]*\S)?", lambda x: marker + x.group() + marker, s) if s.strip() else s

def relationship_map(z, location):
    directory, filename = posixpath.split(location)
    name = posixpath.join(directory, "_rels", filename + ".rels")
    if name not in z.namelist():
        return {}
    return {n.get("Id"): (n.get("Target", ""), n.get("TargetMode")) for n in xml(z.read(name))}

def val(node, name="val"):
    return node.get(qn("w:" + name), "") if node is not None else ""

def word_style(node):
    return val(node.find("w:pPr/w:pStyle", NS))

def docx_import(z, warnings):
    if "word/document.xml" not in z.namelist():
        raise ConversionError("This file is not a Word DOCX manuscript.")
    location = "word/document.xml"
    doc = xml(z.read(location))
    links = relationship_map(z, location)
    metadata = xml(z.read("docProps/core.xml")) if "docProps/core.xml" in z.namelist() else None
    title = next((n.text for n in metadata if tag(n) == "title" and n.text), "") if metadata is not None else ""
    author = next((n.text for n in metadata if tag(n) == "creator" and n.text), "") if metadata is not None else ""
    style_levels = {}
    style_ids = set()
    if "word/styles.xml" in z.namelist():
        for style in xml(z.read("word/styles.xml")):
            style_id = val(style,"styleId")
            style_ids.add(style_id)
            level = val(style.find("w:pPr/w:outlineLvl", NS))
            if level.isdigit() and 0 <= int(level) <= 3:
                style_levels[style_id] = int(level)+1
    legacy_export = "NetyarnCredit" in style_ids and "NetyarnHeading1" not in style_ids
    list_map = {}
    if "word/numbering.xml" in z.namelist():
        numbering = xml(z.read("word/numbering.xml"))
        abstract = {
            val(n,"abstractNumId"): {val(e,"ilvl"):val(e.find("w:numFmt",NS)) for e in n.findall("w:lvl",NS)}
            for n in numbering.findall("w:abstractNum",NS)
        }
        list_map = {val(n,"numId"):abstract.get(val(n.find("w:abstractNumId",NS)),{}) for n in numbering.findall("w:num",NS)}

    def run(node):
        pieces = []
        for x in node:
            if tag(x) == "t":
                pieces.append(md_text(x.text))
            elif tag(x) == "tab":
                pieces.append("    ")
            elif tag(x) in {"br","cr"}:
                if val(x,"type") == "page":
                    warnings.add("Word page breaks are reflowed during import.")
                pieces.append("\n")
            elif tag(x) in {"drawing","pict"}:
                alt = next((n.get("descr") or n.get("title") for n in x.iter()
                            if tag(n) == "docpr" and (n.get("descr") or n.get("title"))), "")
                found = False
                for item in x.iter():
                    if tag(item) != "blip":
                        continue
                    found = True
                    target, mode = links.get(item.get(qn("r:embed")), ("",""))
                    source = relpath(location,target) if mode != "External" else ""
                    if source and source in z.namelist():
                        pieces.append(image_link(z.read(source),alt,warnings))
                    else:
                        warnings.add("A linked or missing Word image was omitted.")
                if not found:
                    warnings.add("A legacy Word graphic was omitted.")
            elif tag(x) in {"footnotereference","endnotereference"}:
                warnings.add("Word footnote and endnote definitions are not imported.")
        text = "".join(pieces)
        if "![" in text:
            return text
        properties = node.find("w:rPr",NS)
        if properties is not None:
            for name,marker in [("b","**"),("i","*"),("u","++"),("strike","~~")]:
                prop = properties.find("w:"+name,NS)
                if prop is not None and val(prop) not in {"false","0","none","off"}:
                    text = wrap(text,marker)
            vertical = val(properties.find("w:vertAlign",NS))
            if vertical in {"superscript","subscript"} and re.fullmatch(r"[\w+-]+",text):
                text = wrap(text,"^" if vertical=="superscript" else "~")
        return text

    def inline(node):
        text = []
        for child in node:
            kind = tag(child)
            if kind == "r": text.append(run(child))
            elif kind == "hyperlink":
                caption = inline(child)
                dest, _ = links.get(child.get(qn("r:id")), ("", ""))
                target = dest or ("#"+val(child,"anchor") if val(child,"anchor") else "")
                text.append("["+caption+"]("+target+")" if SAFE_LINK.fullmatch(target) else caption)
            elif kind in {"ins","sdt","sdtcontent","smarttag","customxml"}: text.append(inline(child))
            elif kind == "del": warnings.add("Tracked changes were imported as the current text, excluding deletions.")
        return "".join(text)

    def heading(node, chapter=False):
        style = word_style(node)
        content = re.fullmatch(r"NetyarnHeading([1-4])", style)
        if content:
            return None if chapter else int(content[1])
        legacy = re.fullmatch(r"Heading\s*([2-5])",style,re.I) if legacy_export else None
        if legacy:
            return None if chapter else int(legacy[1])-1
        match = re.fullmatch(r"Heading\s*([1-4])",style,re.I)
        return int(match[1]) if match else style_levels.get(style)

    def paragraph(node):
        text=inline(node).strip()
        if not text: return ""
        level=heading(node)
        if level: return "#"*level+" "+text
        style=word_style(node).lower().replace(" ","")
        number=node.find("w:pPr/w:numPr",NS)
        if number is not None or style.startswith(("listbullet","listnumber")):
            kind=list_map.get(val(number.find("w:numId",NS)),{}).get(val(number.find("w:ilvl",NS)) or "0","bullet") if number is not None else ("decimal" if style.startswith("listnumber") else "bullet")
            return ("- " if kind=="bullet" else "1. ")+text
        if "quote" in style: return "\n".join("> "+x for x in text.splitlines())
        return text

    def table(node):
        rows=[[" ".join(" ".join(inline(p).split()) for p in cell.findall("w:p",NS)).replace("|","/") for cell in row.findall("w:tc",NS)]
              for row in node.findall("w:tr",NS)]
        width=max((len(row) for row in rows),default=0)
        if not width:return ""
        rows=[row+[""]*(width-len(row)) for row in rows]
        return "\n".join("| "+" | ".join(row)+" |" for row in [rows[0],["---"]*width,*rows[1:]])

    children=list(doc.find("w:body",NS))
    levels=[level for n in children if tag(n)=="p" and (level:=heading(n,chapter=True))]
    chapter_level=min(levels,default=0)
    chapters=[]; group=[]; chapter_title=""
    for node in children:
        if tag(node)=="p":
            text=inline(node).strip()
            if word_style(node)=="Title" and not chapters and not group and not chapter_title:
                title=title or re.sub(r"[\\*]","",text)
                continue
            if word_style(node)=="NetyarnCredit" or (word_style(node)=="Subtitle" and not chapter_title and text==md_text(author)):
                continue
            if heading(node,chapter=True)==chapter_level and chapter_level and text:
                if group or chapter_title:
                    chapters.append({"title":chapter_title or "Front matter","body":"\n\n".join(group)})
                chapter_title="".join(node.xpath('.//w:t/text()',namespaces=NS)).strip()
                group=[]
            else:
                block=paragraph(node)
                if block:
                    if group and manuscript_list_kind(group[-1]) and manuscript_list_kind(block)==manuscript_list_kind(group[-1]):
                        group[-1]+="\n"+block
                    else:group.append(block)
        elif tag(node)=="tbl":
            block=table(node)
            if block:group.append(block)
    if group or chapter_title:chapters.append({"title":chapter_title or (title if not chapters and title else "Manuscript"),"body":"\n\n".join(group)})
    if not chapter_level:warnings.add("No Word heading styles were found; the manuscript was imported as one chapter.")
    return {"title":title,"author":author,"chapters":chapters}

def manuscript_list_kind(text):
    return "bullet" if text.startswith("- ") else "number" if text.startswith("1. ") else ""

def epub_import(z,warnings):
    if "META-INF/container.xml" not in z.namelist():raise ConversionError("This file is not an EPUB manuscript.")
    if "META-INF/encryption.xml" in z.namelist():warnings.add("Encrypted resources cannot be imported.")
    container=xml(z.read("META-INF/container.xml"))
    opf=next((n.get("full-path") for n in container.iter() if tag(n)=="rootfile"),"")
    if not opf or opf not in z.namelist():raise ConversionError("The EPUB package manifest is missing.")
    package=xml(z.read(opf))
    title=next((n.text for n in package.iter() if tag(n)=="title" and n.text),"")
    author=next((n.text for n in package.iter() if tag(n)=="creator" and n.text),"")
    manifest={n.get("id"):relpath(opf,n.get("href","")) for n in package.iter() if tag(n)=="item"}
    spine=[manifest.get(n.get("idref")) for n in package.iter() if tag(n)=="itemref" and n.get("linear")!="no"]
    chapters=[]

    def inline(node, location):
        pieces=[md_text(node.text)]
        for child in node:
            name=tag(child)
            if name in {"script","style","iframe","object","video","audio","svg","math"}:
                warnings.add("Embedded scripts, media, SVG or math were omitted.")
            elif name=="br":pieces.append("\n")
            elif name=="img":
                target=relpath(location,child.get("src",""))
                if target and target in z.namelist():pieces.append(image_link(z.read(target),child.get("alt",""),warnings))
                else:warnings.add("A linked or missing EPUB image was omitted.")
            else:
                value=inline(child,location)
                styles=child.get("style","").lower().replace(" ","")
                if name in {"strong","b"} or "font-weight:bold" in styles:value=wrap(value,"**")
                if name in {"em","i"} or "font-style:italic" in styles:value=wrap(value,"*")
                if name=="u" or "text-decoration:underline" in styles:value=wrap(value,"++")
                if name in {"s","del","strike"} or "line-through" in styles:value=wrap(value,"~~")
                if name=="code" and "`" not in value:value="`"+value+"`"
                target=child.get("href","")
                if name=="a" and SAFE_LINK.fullmatch(target):value="["+value+"]("+target+")"
                pieces.append(value)
            pieces.append(md_text(child.tail))
        return "".join(pieces)

    def blocks(node,location,omit):
        output=[]
        for child in node:
            name=tag(child)
            if child is omit or child.get("class")=="netyarn-credit":continue
            if name in {"section","article","div","main","body"} and any(tag(x) in {"section","article","div","p","h1","h2","h3","h4","blockquote","ul","ol","figure","table"} for x in child):
                output.extend(blocks(child,location,omit));continue
            if name in {"nav","script","style","iframe","object","audio","video","svg","math"}:continue
            if name in {"ul","ol"}:text="\n".join(("- " if name=="ul" else str(i+1)+". ")+inline(x,location).strip() for i,x in enumerate(child) if tag(x)=="li")
            elif name=="blockquote":text="\n".join("> "+s for s in " ".join(inline(child,location).split()).splitlines())
            elif name=="hr":text="* * *"
            elif name=="pre":text="```\n"+"".join(child.itertext())+"\n```"
            elif name=="img":text=inline(html.fragment_fromstring(etree.tostring(child,encoding="unicode",method="html"),create_parent="div"),location)
            elif name=="figure":
                text=inline(child,location).strip()
                caption=next((x for x in child if tag(x)=="figcaption"),None)
                if caption is not None:
                    caption_text=inline(caption,location).strip()
                    if caption_text and text.endswith(caption_text):text=text[:-len(caption_text)].rstrip()+"\n\n*"+caption_text+"*"
            elif name=="table":
                rows=[[" ".join(inline(x,location).split()).replace("|","/") for x in row if tag(x) in {"td","th"}] for row in child.iter() if tag(row)=="tr"]
                width=max((len(row) for row in rows),default=0)
                rows=[row+[""]*(width-len(row)) for row in rows]
                text="\n".join("| "+" | ".join(row)+" |" for row in [rows[0],["---"]*width,*rows[1:]]) if width else ""
            else:
                text=inline(child,location).strip()
                if re.fullmatch(r"h[1-6]",name) and text:text="#"*min(int(name[1]),4)+" "+text
            if text.strip():output.append(text.strip())
        return output

    for location in spine:
        if not location or location not in z.namelist():
            warnings.add("One or more spine entries were missing.")
            continue
        if not location.lower().endswith((".html",".htm",".xhtml")):continue
        try:tree=xml(z.read(location))
        except etree.XMLSyntaxError:tree=html.fromstring(z.read(location),parser=html.HTMLParser(no_network=True))
        body=next((n for n in tree.iter() if tag(n)=="body"),tree)
        chapter_heading=next((n for n in body if tag(n)=="h1" and n.get("class")=="netyarn-chapter-title"),None)
        headings=[n for n in body if tag(n)=="h1"]
        if chapter_heading is None and len(headings)>1:
            group=etree.Element("div")
            name=""
            for node in list(body):
                if tag(node)=="h1":
                    values=blocks(group,location,None)
                    if values or name:chapters.append({"title":name or "Front matter","body":"\n\n".join(values)})
                    name=" ".join("".join(node.itertext()).split())
                    group=etree.Element("div")
                else:group.append(node)
            values=blocks(group,location,None)
            if values or name:chapters.append({"title":name or "Chapter "+str(len(chapters)+1),"body":"\n\n".join(values)})
            continue
        first_head=chapter_heading if chapter_heading is not None else next((n for n in body.iter() if tag(n) in {"h1","h2"}),None)
        name=" ".join("".join(first_head.itertext()).split()) if first_head is not None else ""
        if not name:name=next((" ".join("".join(n.itertext()).split()) for n in tree.iter() if tag(n)=="title"),"")
        values=blocks(body,location,first_head)
        if values or name:chapters.append({"title":name or "Chapter "+str(len(chapters)+1),"body":"\n\n".join(values)})
    return {"title":title,"author":author,"chapters":chapters}

def import_manuscript(data,kind):
    warnings=set()
    with archive(data) as z:
        result=docx_import(z,warnings) if kind=="docx" else epub_import(z,warnings)
    if not result["chapters"]:raise ConversionError("No readable chapters were found.")
    if len(result["chapters"])>250:raise ConversionError("Import up to 250 chapters at a time.")
    result["warnings"]=sorted(warnings)
    return result

ELEMENTS={"p","div","h1","h2","h3","h4","strong","em","b","i","u","del","s","ul","ol","li","blockquote",
          "code","pre","sup","sub","mark","table","thead","tbody","tr","th","td","hr","br","a","img","section","input","figure","figcaption"}
DIST=Path(__file__).parent/"dist"

def image_from_app(src):
    match=re.fullmatch(r"/manuscript-assets/("+IMAGE_NAME+r")",src)
    if match:
        data=(ASSETS/match[1]).read_bytes()
    elif re.fullmatch(r"(?:/)?[a-zA-Z0-9-]+\.(?:png|jpg|jpeg|gif|webp)",src):
        data=(DIST/src.lstrip("/")).read_bytes()
    else:
        raw=re.fullmatch(r"data:image/(?:png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)",src)
        if not raw:raise ConversionError("An edition image is unavailable locally.")
        data=base64.b64decode(raw[1],validate=True)
    return clean_image(data)

def clean_chapter(fragment, assets):
    root=html.fragment_fromstring(fragment,create_parent="div",parser=html.HTMLParser(no_network=True))
    for node in list(root.iter())[1:]:
        name=tag(node)
        if name not in ELEMENTS:
            node.drop_tree()
            continue
        source,alt,href,start=node.get("src",""),node.get("alt",""),node.get("href",""),node.get("start","")
        node_id=node.get("id","")
        checked="checked" in node.attrib
        node.attrib.clear()
        if re.fullmatch(r"[\w-]+",node_id):node.set("id",node_id)
        if name=="img":
            try:data,ext=image_from_app(source)
            except (ValueError,OSError,Image.DecompressionBombError) as error:
                raise ConversionError("An edition image is missing or unreadable. Restore the image before exporting.") from error
            name_hash=hashlib.sha256(data).hexdigest()+"."+ext
            assets[name_hash]=data
            node.set("src","images/"+name_hash)
            node.set("alt",alt)
        elif name=="a" and SAFE_LINK.fullmatch(href):node.set("href",href)
        elif name=="ol" and re.fullmatch(r"[1-9]\d{0,5}",start):node.set("start",start)
        elif name=="input":
            node.tag="span"
            node.text="☑ " if checked else "☐ "
    return root

def edition_payload(payload):
    if not isinstance(payload,dict) or not isinstance(payload.get("chapters"),list) or not 1<=len(payload["chapters"])<=250:
        raise ConversionError("An edition needs between 1 and 250 chapters.")
    title=str(payload.get("title") or "Untitled manuscript")[:240]
    author=str(payload.get("author") or "")[:240]
    assets={}
    chapters=[]
    for chapter in payload["chapters"]:
        if not isinstance(chapter,dict) or not isinstance(chapter.get("html"),str):
            raise ConversionError("Invalid chapter content.")
        root=clean_chapter(chapter["html"],assets)
        chapters.append((str(chapter.get("title") or "Untitled chapter")[:240],str(chapter.get("credit") or "")[:400],root))
    return title,author,chapters,assets

def word_export(payload):
    title,author,chapters,assets=edition_payload(payload)
    doc=Document()
    doc.core_properties.title=title
    doc.core_properties.author=author
    section=doc.sections[0]
    section.top_margin=section.bottom_margin=Inches(.8)
    available=section.page_width-section.left_margin-section.right_margin
    normal=doc.styles["Normal"]
    normal.font.name="Georgia"
    normal.paragraph_format.space_after=Inches(.1)
    credit_style=doc.styles.add_style("Netyarn Credit",WD_STYLE_TYPE.PARAGRAPH)
    credit_style.base_style=doc.styles["Caption"]
    for level in range(1,5):
        style=doc.styles.add_style(f"Netyarn Heading {level}",WD_STYLE_TYPE.PARAGRAPH)
        style.base_style=doc.styles[f"Heading {level+1}"]
    doc.add_paragraph(title,"Title")
    if author:doc.add_paragraph(author,"Subtitle")

    def piece(p,text,style):
        if not text:return
        run=p.add_run(text)
        for prop,value in style.items():setattr(run.font,prop,value)

    def insert_image(p,node):
        data=assets[node.get("src","").removeprefix("images/")]
        with Image.open(io.BytesIO(data)) as im:width=im.width
        shape=p.add_run().add_picture(io.BytesIO(data),width=min(Inches(width/120),available))
        shape._inline.docPr.set("descr",node.get("alt",""))

    def inline(p,node,style=None):
        style=style or {}
        piece(p,node.text,style)
        for n in node:
            name=tag(n)
            additions={"strong":{"bold":True},"b":{"bold":True},"em":{"italic":True},"i":{"italic":True},
                       "u":{"underline":True},"s":{"strike":True},"del":{"strike":True},
                       "sup":{"superscript":True},"sub":{"subscript":True},"code":{"name":"Consolas"}}
            merged={**style,**additions.get(name,{})}
            if name=="br":p.add_run().add_break()
            elif name=="img":insert_image(p,n)
            elif name=="a" and n.get("href","").startswith(("https://","http://","mailto:")):
                link=OxmlElement("w:hyperlink")
                link.set(qn("r:id"),p.part.relate_to(n.get("href"),RELATIONSHIP_TYPE.HYPERLINK,is_external=True))
                run=p.add_run("".join(n.itertext()))
                run.underline=True
                link.append(run._r)
                p._p.append(link)
            else:inline(p,n,merged)
            piece(p,n.tail,style)

    def draw_table(node):
        rows=node.xpath("./thead/tr|./tbody/tr|./tr")
        width=max((len(r) for r in rows),default=0)
        if not width:return
        t=doc.add_table(rows=len(rows),cols=width)
        t.style="Table Grid"
        for i,row in enumerate(rows):
            for j,cell in enumerate(row):
                inline(t.cell(i,j).paragraphs[0],cell,{"bold":True} if tag(cell)=="th" else {})

    def blocks(root):
        if root.text and root.text.strip():doc.add_paragraph(root.text)
        for node in root:
            name=tag(node)
            if name in {"div","section","figure"}:
                blocks(node)
            elif name in {"ul","ol"}:
                for item in node:
                    p=doc.add_paragraph(style="List Number" if name=="ol" else "List Bullet")
                    inline(p,item)
            elif name=="table":draw_table(node)
            elif name=="hr":doc.add_paragraph("* * *")
            elif name=="img":insert_image(doc.add_paragraph(),node)
            elif name=="blockquote":
                for child in node:
                    inline(doc.add_paragraph(style="Quote"),child)
                if not len(node):inline(doc.add_paragraph(style="Quote"),node)
            elif name=="pre":piece(doc.add_paragraph(),"".join(node.itertext()),{"name":"Consolas"})
            else:
                style="Netyarn Heading "+name[1] if re.fullmatch(r"h[1-4]",name) else "Caption" if name=="figcaption" else None
                inline(doc.add_paragraph(style=style),node)
            if node.tail and node.tail.strip():doc.add_paragraph(node.tail)
    for name,credit,fragment in chapters:
        h=doc.add_heading(name,1)
        h.paragraph_format.page_break_before=True
        if credit:doc.add_paragraph(credit,"Netyarn Credit")
        blocks(fragment)
    out=io.BytesIO()
    doc.save(out)
    return out.getvalue()

def epub_toc_entry(ident, title, fragment):
    chapter=etree.Element("li")
    etree.SubElement(chapter,"a",href=ident+".xhtml").text=title
    parents=[(0,chapter)]
    taken={node.get("id") for node in fragment.iter() if node.get("id")}
    seen=set()
    for index,node in enumerate(fragment.iter(),1):
        anchor=node.get("id")
        repeated=anchor in seen
        if anchor:
            seen.add(anchor)
        name=tag(node)
        if not re.fullmatch(r"h[1-4]",name):
            continue
        label=" ".join("".join(node.itertext()).split())
        if not label:
            continue
        level=int(name[1])
        while parents[-1][0]>=level:
            parents.pop()
        parent=parents[-1][1]
        children=parent.find("ol")
        if children is None:
            children=etree.SubElement(parent,"ol")
        item=etree.SubElement(children,"li")
        if not anchor or repeated:
            anchor=f"netyarn-section-{index}"
            while anchor in taken:
                anchor+="-section"
            taken.add(anchor)
            node.set("id",anchor)
        etree.SubElement(item,"a",href=ident+".xhtml#"+anchor).text=label
        parents.append((level,item))
    return etree.tostring(chapter,encoding="unicode")


def epub_export(payload):
    title,author,chapters,assets=edition_payload(payload)
    book_id="urn:uuid:"+str(uuid.uuid4())
    xhtml='xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en"'
    manifest=['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
              '<item id="style" href="style.css" media-type="text/css"/>']
    spine=[];toc=[]
    out=io.BytesIO()
    with ZipFile(out,"w",compression=ZIP_DEFLATED) as book:
        book.writestr("mimetype","application/epub+zip",compress_type=ZIP_STORED)
        book.writestr("META-INF/container.xml",'<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        for index,(name,credit,fragment) in enumerate(chapters,1):
            ident="chapter-"+str(index)
            toc.append(epub_toc_entry(ident,name,fragment))
            manifest.append('<item id="'+ident+'" href="'+ident+'.xhtml" media-type="application/xhtml+xml"/>')
            spine.append('<itemref idref="'+ident+'"/>')
            content=escape(fragment.text or "")+"".join(etree.tostring(x,encoding="unicode",method="xml") for x in fragment)
            book.writestr("EPUB/"+ident+".xhtml",'<?xml version="1.0" encoding="UTF-8"?><html '+xhtml+'><head><title>'+escape(name)+'</title><link rel="stylesheet" href="style.css"/></head><body><h1 class="netyarn-chapter-title">'+escape(name)+'</h1>'+
                         ('<p class="netyarn-credit">'+escape(credit)+'</p>' if credit else '')+content+'</body></html>')
        for i,(name,resource) in enumerate(assets.items(),1):
            mime={"jpg":"image/jpeg","png":"image/png","gif":"image/gif"}[name.rsplit(".",1)[-1]]
            manifest.append('<item id="image-'+str(i)+'" href="images/'+name+'" media-type="'+mime+'"/>')
            book.writestr("EPUB/images/"+name,resource)
        book.writestr("EPUB/nav.xhtml",'<?xml version="1.0" encoding="UTF-8"?><html '+xhtml+' xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>'+"".join(toc)+'</ol></nav></body></html>')
        book.writestr("EPUB/style.css","body{line-height:1.6}img{max-width:100%;height:auto}blockquote{border-left:.15em solid #728a7b;padding-left:1em}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{padding:.25em;border:1px solid #999}.netyarn-credit{font-size:.85em}")
        from datetime import datetime, timezone
        modified=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        book.writestr("EPUB/book.opf",'<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">'+book_id+'</dc:identifier><dc:title>'+escape(title)+'</dc:title><dc:language>en</dc:language>'+
                      ('<dc:creator>'+escape(author)+'</dc:creator>' if author else '')+
                      '<meta property="dcterms:modified">'+modified+'</meta></metadata><manifest>'+"".join(manifest)+'</manifest><spine>'+"".join(spine)+'</spine></package>')
    return out.getvalue()

def extract_research_pdf(data):
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError
    if len(data) > 12 * 1024 * 1024 or not data.startswith(b"%PDF-"):
        raise ConversionError("Choose a readable PDF under 12 MB.")
    try:
        source=PdfReader(io.BytesIO(data))
        if source.is_encrypted:raise ConversionError("Unlock the PDF before adding it to the research library.")
        pages=[]
        remaining=65000
        for index,page in enumerate(source.pages[:75],1):
            text=" ".join((page.extract_text() or "").split())[:min(remaining,6000)]
            if text: pages.append({"page":index,"text":text})
            remaining-=len(text)
            if remaining<=0:break
    except PdfReadError as error:
        raise ConversionError("Could not read this PDF.") from error
    if not pages:raise ConversionError("No selectable text was found. Scanned PDFs need OCR before import.")
    return {"pages":pages,"truncated":len(source.pages)>75 or remaining<=0}

if __name__=="__main__":
    try:
        action,kind=sys.argv[1:3]
        data=sys.stdin.buffer.read()
        if action=="research" and kind=="pdf":result=json.dumps(extract_research_pdf(data),ensure_ascii=False).encode("utf-8")
        elif kind not in {"docx","epub"}:raise ConversionError("Choose DOCX or EPUB.")
        elif action=="import":result=json.dumps(import_manuscript(data,kind),ensure_ascii=False).encode("utf-8")
        elif action=="export":result=(word_export if kind=="docx" else epub_export)(json.loads(data))
        else:raise ConversionError("Unknown conversion.")
        sys.stdout.buffer.write(result)
    except ConversionError as error:
        sys.stderr.buffer.write(str(error).encode("utf-8"))
        sys.exit(2)
    except (BadZipFile,etree.XMLSyntaxError,ValueError,KeyError,OSError):
        sys.stderr.buffer.write(b"Could not read the manuscript or one of its resources.")
        sys.exit(2)
