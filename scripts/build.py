"""讀取 data/items.json 與照片，產生 Word、PDF、預覽圖與網站。用法：python scripts/build.py 輸出資料夾"""
import sys, json, io, os, re, math, shutil, subprocess, time, glob
from PIL import Image, ImageDraw, ImageFont, ImageOps
from docx import Document
from docx.shared import Cm, Pt, Mm, RGBColor
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_ALIGN_VERTICAL
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
STAGES = [('before', '施工前'), ('mid1', '施工中'), ('mid2', '施工中'), ('after', '施工後')]
WARN = []
font = lambda n: ImageFont.truetype('DejaVuSans-Bold.ttf', n)


def key(it):
    m = re.match(r'([A-Z]+)(\d+)$', it['id'])
    return (m[1], int(m[2])) if m else (it['id'], 0)


def photo(it):
    # 只讀 data/photos 裡的檔案
    path = os.path.join(DATA, 'photos', os.path.basename(it['photo']))
    if it.get('baked'):  # 舊紀錄表的照片，紅框與指北已在圖上
        with Image.open(path) as im: im.verify()
        return io.BytesIO(open(path, 'rb').read())
    im = ImageOps.exif_transpose(Image.open(path)).convert('RGB'); w, h = im.size
    # 裁成 4:3；預設置中，紅框會被裁到時才平移
    cw, ch = (w, round(w*3/4)) if w/h < 4/3 else (round(h*4/3), h)
    box = it.get('box')

    def start(full, size, lo, hi):
        s0 = (full-size)/2
        if box:
            m = .02*size; lo, hi = lo*full-m, hi*full+m
            s0 = (lo+hi-size)/2 if hi-lo > size else min(max(s0, hi-size), lo)
        return round(min(max(s0, 0), full-size))
    l, t, r, b = box or (0, 0, 1, 1)
    x0, y0 = start(w, cw, l, r), start(h, ch, t, b)
    im = im.crop((x0, y0, x0+cw, y0+ch)).resize((1400, 1050), Image.LANCZOS); d = ImageDraw.Draw(im)
    if box:
        fx = lambda v: (v*w-x0)/cw*1400
        fy = lambda v: (v*h-y0)/ch*1050
        d.rectangle((fx(l), fy(t), fx(r), fy(b)), outline=(255, 0, 0), width=20)
    n = it.get('north')
    if n is not None:  # 角度：0＝右，90＝下，順時針
        a = math.radians(n); vx, vy = math.cos(a), math.sin(a)
        P = lambda p, q: (1250+vx*p-vy*q, 150+vy*p+vx*q)
        pts = [P(34, 0), P(-92, 52), P(-64, 0), P(-92, -52)]
        d.line(pts+pts[:2], fill='white', width=11, joint='curve'); d.polygon(pts, fill='black')
        d.text(P(82, 0), 'N', font=font(70), fill='black', anchor='mm', stroke_width=5, stroke_fill='white')
    o = io.BytesIO(); im.save(o, 'JPEG', quality=88); o.seek(0); return o


def plan(p, items, out):
    """在平面圖加上標記。梁：紅線＋圓點；版：藍色方框。"""
    im = ImageOps.exif_transpose(Image.open(os.path.join(DATA, 'photos', os.path.basename(p['photo'])))).convert('RGB'); w, h = im.size
    d = ImageDraw.Draw(im); u = max(w, h)/2212
    for it in items:
        m = it.get('map')
        if not m or m.get('plan', 'p1') != p['id']: continue
        x, y = m['dot'][0]*w, m['dot'][1]*h
        beam = it['kind'] == '梁'; c = (221, 0, 0) if beam else (0, 80, 200)
        if beam and m.get('line'):
            a = m['line']; d.line((a[0]*w, a[1]*h, a[2]*w, a[3]*h), fill=c, width=round(5*u))
        r = 8*u
        (d.ellipse if beam else d.rectangle)((x-r, y-r, x+r, y+r), fill='white', outline=c, width=round(4*u))
        d.text((x+15*u, y-20*u), it['id'], font=font(round(26*u)), fill=c, anchor='lm', stroke_width=round(4*u), stroke_fill='white')
    im.save(out, quality=90)


def put(c, *lines, fill=None, bold=False):
    c.text = ''; c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    for i, t in enumerate(lines):
        p = c.paragraphs[0] if i == 0 else c.add_paragraph(); p.alignment = 1
        if isinstance(t, io.BytesIO): p.add_run().add_picture(t, width=Cm(6.3)); continue
        q = p.add_run(t); q.font.size = Pt(9 if t.startswith('日期') else 11); q.bold = bold and i == 0
        if t.startswith('（'): q.font.color.rgb = RGBColor(0xA6, 0xA6, 0xA6)
    if fill:
        s = OxmlElement('w:shd'); s.set(qn('w:val'), 'clear'); s.set(qn('w:fill'), fill); c._tc.get_or_add_tcPr().append(s)


def make_docx(j, items, plans, f):
    doc = Document(); s = doc.sections[0]
    s.orientation = WD_ORIENT.LANDSCAPE; s.page_width, s.page_height = Mm(297), Mm(210)
    s.left_margin = s.right_margin = s.top_margin = Cm(1); s.bottom_margin = Cm(.7); s.header_distance = s.footer_distance = 0
    st = doc.styles['Normal']; st.font.name = 'Arial'; st.font.size = Pt(11); st.paragraph_format.space_after = 0
    st.element.rPr.rFonts.set(qn('w:eastAsia'), '標楷體')

    def title(sub, new=False):
        for i, t in enumerate([j['project'], sub]):
            p = doc.add_paragraph(); p.alignment = 1; r = p.add_run(t); r.bold = i == 0; r.font.size = Pt(14 if i == 0 else 12)
            if new and i == 0: p.paragraph_format.page_break_before = True
    for n, (name, planfile) in enumerate(plans):
        title(name, new=n > 0)
        if not planfile: doc.add_paragraph('（位置圖無法讀取）').alignment = 1; continue
        w, h = Image.open(planfile).size
        doc.add_picture(planfile, width=Cm(min(27, 17.2*w/h))); doc.paragraphs[-1].alignment = 1
    widths = [1.9, 6.6, 6.6, 6.6, 6.6]
    for k in range(0, len(items), 3):
        title('施工前／中／後照片紀錄表', new=k > 0 or bool(plans))
        t = doc.add_table(rows=1, cols=5, style='Table Grid'); t.autofit = False; t.alignment = 1
        m = OxmlElement('w:tblCellMar')
        for side in ('left', 'right'):
            e = OxmlElement('w:'+side); e.set(qn('w:w'), '57'); e.set(qn('w:type'), 'dxa'); m.append(e)
        t._tbl.tblPr.find(qn('w:tblLook')).addprevious(m)
        for g, x in zip(t._tbl.tblGrid.findall(qn('w:gridCol')), widths): g.set(qn('w:w'), str(int(x*567)))
        for c, x, n in zip(t.rows[0].cells, widths, ['編號', '施工前', '施工中（一）', '施工中（二）', '施工後']):
            c.width = Cm(x); put(c, n, fill='D9E2F3', bold=True)
        for it in items[k:k+3]:
            row = t.add_row(); row.height = Cm(5.5); cs = row.cells
            for c, x in zip(cs, widths): c.width = Cm(x)
            put(cs[0], it['id'], it.get('kind', ''), bold=True)
            for c, (sk, n) in zip(cs[1:], STAGES):
                v = it.get('stages', {}).get(sk) or {}; pic = f'（放{n}照片）'
                if v.get('photo'):
                    try: pic = photo(v)
                    except Exception as e:  # 單張壞掉不影響整份
                        pic = '（照片無法讀取）'; WARN.append(f"{it['id']} {n}：照片無法讀取，請重新上傳"); print(it['id'], sk, repr(e), file=sys.stderr)
                put(c, pic, '日期：'+(v.get('date') or '').replace('-', '/'))
            row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
    for e in doc.element.body.iter(qn('wp:inline')):  # 不設 0 時 LibreOffice 會讓照片偏右
        for k in ('distT', 'distB', 'distL', 'distR'): e.set(k, '0')
    doc.save(f)


def main(out):
    j = json.load(open(os.path.join(DATA, 'items.json'), encoding='utf-8'))
    items = sorted(j['items'], key=key)
    shutil.copytree(os.path.join(ROOT, 'web'), out, dirs_exist_ok=True)
    shutil.copytree(DATA, os.path.join(out, 'data'), dirs_exist_ok=True)
    plans = []
    for n, p in enumerate(j.get('plans', []), 1):
        name = p.get('title') or '缺失位置圖'; pl = os.path.join(out, f'plan-marked-{n}.jpg')
        try: plan(p, items, pl)
        except Exception as e:
            pl = None; WARN.append(f'{name}：圖片無法讀取，請重新上傳'); print(name, repr(e), file=sys.stderr)
        plans.append((name, pl))
    docx = os.path.join(out, 'record.docx'); make_docx(j, items, plans, docx)
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', out, docx], check=True, timeout=600)
    subprocess.run(['pdftoppm', '-r', '110', '-jpeg', os.path.join(out, 'record.pdf'), os.path.join(out, 'page')], check=True)
    pages = sorted(os.path.basename(p) for p in glob.glob(os.path.join(out, 'page-*.jpg')))
    now = int(time.time())
    for f in ('index.html', 'setup.html'):  # 避免瀏覽器混用新舊版程式
        f = os.path.join(out, f); s = open(f, encoding='utf-8').read()
        open(f, 'w', encoding='utf-8').write(re.sub(r'"((?:app|common)\.js|style\.css)"', rf'"\1?v={now}"', s))
    json.dump({'project': j['project'], 'repo': os.environ.get('GITHUB_REPOSITORY', 'local/test'), 'branch': os.environ.get('GITHUB_REF_NAME', 'main'),
               'commitTime': int(os.environ.get('COMMIT_TIME') or now), 'builtAt': now, 'pages': pages, 'warnings': WARN},
              open(os.path.join(out, 'status.json'), 'w', encoding='utf-8'), ensure_ascii=False)


main(sys.argv[1])
