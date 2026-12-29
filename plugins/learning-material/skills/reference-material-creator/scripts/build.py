"""Build a book from ordered, footer-free Notion exports. Requires PyMuPDF."""
import datetime, json, sys
from pathlib import Path
import pymupdf as pdf

manifest, target = map(Path, sys.argv[1:])
cfg = json.loads(manifest.read_text(encoding="utf8"))
base = manifest.resolve().parent
if target.exists():
    raise FileExistsError(target)
datetime.date.fromisoformat(cfg["date"])
if not cfg["url"].startswith("https://") or "example.org" in cfg["url"]:
    raise ValueError("학습자 열람 주소 확인 필요")
for k in ("title","author","publisher","notice","copyright","subjects","logo","watermark"):
    if not cfg[k]:
        raise ValueError(k)
fonts = base / Path(cfg["fonts"]).expanduser()
files = {k: str(fonts / ("Pretendard-"+v+".ttf")) for k,v in
         dict(R="Regular",B="Bold",S="SemiBold").items()}
faces = {k: pdf.Font(fontfile=v) for k,v in files.items()}
doc = pdf.open()
ink, purple, pale, grey = [(0.15,)*3,(.48,.17,.81),(.972,.965,.995),(.8,)*3]
W,H = 595.92,842.88

def page():
    global p
    p = doc.new_page(width=W,height=H)

def box(a,b,c,d,color=pale):
    p.draw_rect((a,b,c,d),color=None,fill=color)

def write(x,y,t,size=10,font="R",color=ink,width=460,limit=1):
    lines = [""]
    for ch in t:
        if ch=="\n" or faces[font].text_length(lines[-1]+ch,fontsize=size)>width:
            lines.append("")
        if ch!="\n" and (lines[-1] or ch!=" "):
            lines[-1]+=ch
    if len(lines)>limit:
        raise ValueError("지면 초과, 줄바꿈과 영역 조정 필요: "+t)
    for line in lines:
        p.insert_text((x,y),line,fontname="Book"+font,fontfile=files[font],
                      fontsize=size,color=color)
        y+=size*1.42
    return y

def logo():
    p.insert_image((239,765,357,802),filename=str(base/cfg["logo"]))

def info(y):
    for label,key in zip(("저자","출판사","발행일자"),("author","publisher","date")):
        write(68,y,label,10)
        write(141,y,cfg[key],10,"S",width=380)
        y+=22

page()
box(0,0,W,520)
write(68,162,"훈련 교재",13,"S",purple)
write(68,212,cfg.get("cover_title",cfg["title"]),33,"B",limit=6)
box(68,470,108,474,purple)
info(592)
for y in (604,626,648):
    box(68,y,350,y+.6,grey)
logo()

def contents():
    page()
    box(0,0,W,150)
    write(68,69,cfg["title"],10.5,"S",purple,limit=2)
    write(68,107,"목차",26,"B")
    logo()
    return 184

y=contents()
chapters=[]
for i,subject in enumerate(cfg["subjects"],1):
    name=subject["name"]
    if not subject["chapters"]:
        raise ValueError(name)
    if y+len(subject["chapters"])*14+16>596 and y>184:
        y=contents()
    for j,c in enumerate(subject["chapters"],1):
        if j==1 or y>582:
            if y>582:
                y=contents()
            write(68,y,f"{i:02}",11,"B",purple)
            write(98,y,name,12,"B",width=430)
            y+=16
        write(98,y,f"{i}-{j}   "+c["title"],9.5,width=430)
        chapters.append((name,c))
        y+=14
    box(68,y,528,y+.6,grey)
    y+=18
box(68,610,528,744)
write(82,631,"※ 비고",10,"B")
end=write(82,648,cfg["notice"],9,width=430,limit=5)
write(82,end+4,"교재 열람 링크(Notion) : "+cfg["url"],9,"S",purple,430,3)
p.insert_link(dict(kind=pdf.LINK_URI,uri=cfg["url"],**{"from":pdf.Rect(80,end-6,518,740)}))
start=len(doc)
seen=set()
for name,c in chapters:
    path=(base/c["pdf"]).resolve()
    if path in seen:
        raise ValueError("중복 PDF "+str(path))
    seen.add(path)
    with pdf.open(path) as src:
        for q in src:
            if abs(q.rect.width-W)>2 or abs(q.rect.height-H)>2:
                raise ValueError("A4 확인 "+str(path))
            if q.get_text(clip=pdf.Rect(0,793,W,H)).strip():
                raise ValueError("기존 꼬리말 또는 본문 침범 확인 "+str(path))
            doc.insert_pdf(src,from_page=q.number,to_page=q.number)
            p=doc[-1]
            if len(doc)==start+1:
                mark=pdf.open()
                layer=mark.new_page(width=W,height=H)
                layer.insert_image((133,256,463,586),filename=str(base/cfg["watermark"]))
                pix=layer.get_pixmap(alpha=True,matrix=pdf.Matrix(2,2))
                pix.set_alpha(bytes(round(a*cfg["opacity"]) for a in pix.samples[3::4]),premultiply=1)
                stamp=pix.tobytes("png")
            p.insert_image(p.rect,stream=stamp)
            write(30,817,name+" | "+c["title"],8,width=490)
            write(546,817,str(len(doc)-start),9,width=42)
page()
box(0,544,W,H)
write(68,421,cfg["title"],13,"B",limit=2)
box(68,458,528,460,ink)
info(480)
write(68,555,cfg["copyright"],9,width=460,limit=10)
logo()
doc.set_metadata(dict(title=cfg["title"],subject=cfg["title"],author=cfg["author"],
                      creator=cfg["publisher"],producer=cfg["publisher"],
                      creationDate="D:"+cfg["date"].replace("-","")+"000000+09'00'"))
doc.subset_fonts()
doc.save(target,garbage=4,deflate=True)
print(f"{len(chapters)}단원, 본문 {len(doc)-start-1}쪽, 전체 {len(doc)}쪽")
