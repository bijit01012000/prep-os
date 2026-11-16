# M4 converter: HLD / LLD Interview Book PDF chapter -> list of "elements" (structure-preserving).
# Uses pymupdf span styles + drawn rects (boxes) + table rules. Run with python3 -I.
import re, pymupdf

BOOKS = {
    'hld': '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/HLD-Interview-Book (1).pdf',
    'lld': '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/LLD-Interview-Book-Complete.pdf',
}
PAGE_BG = '0a111f'
CW = 0.6055  # DejaVu Sans Mono pitch measured in these PDFs (4.36pt @7.2)


def hexc(c):
    return '%06x' % c if isinstance(c, int) else '%02x%02x%02x' % tuple(int(v * 255) for v in c)


class S:  # span
    __slots__ = ('t', 'font', 'size', 'color', 'x0', 'x1', 'y0', 'y1', 'page', 'idx')

    def __init__(s, d, page, idx):
        s.t = d['text']; s.font = d['font']; s.size = round(d['size'], 1); s.color = hexc(d['color'])
        s.x0, s.y0, s.x1, s.y1 = d['bbox']; s.page = page; s.idx = idx

    @property
    def yc(s): return (s.y0 + s.y1) / 2
    @property
    def mono(s): return 'Mono' in s.font
    @property
    def lib(s): return s.font.startswith('Liberation')
    @property
    def bold(s): return 'Bold' in s.font
    @property
    def ital(s): return 'Italic' in s.font or 'Oblique' in s.font

    def __repr__(s): return f'<{s.font}/{s.size}/{s.color} {s.t!r}>'


def page_model(doc, pn):
    """pn 0-based. Returns spans (furniture removed), regions [(y0,y1)], table rules."""
    p = doc[pn]
    spans = []
    i = 0
    for b in p.get_text('dict')['blocks']:
        if b['type'] != 0: continue
        for l in b['lines']:
            for d in l['spans']:
                i += 1
                if not d['text']: continue
                s = S(d, pn + 1, i)
                if s.y1 < 38 or s.y0 > 805: continue  # running header / footer
                spans.append(s)
    rects, rules = [], []
    for g in p.get_drawings():
        r = g['rect']
        if g.get('fill') is not None and r.x0 <= 50 and r.x1 >= 545 and 12 < r.height < 780:
            f = hexc(g['fill'])
            if f == PAGE_BG and r.height > 700: continue
            rects.append((r.y0, r.y1, f))
        if g.get('color') is not None and g['type'] == 's' and abs(r.height) < 1.5 and r.width > 10:
            c = hexc(g['color'])
            if c in ('2a3a5b', '18233d'):
                rules.append((round(r.y0, 1), r.x0, r.x1, c))
    return spans, rects, rules


def merge_regions(rects, skip_top=0):
    rs = sorted([r for r in rects if r[1] > skip_top], key=lambda r: r[0])
    out = []
    for y0, y1, f in rs:
        if out and y0 < out[-1][1] - 0.5:
            out[-1][1] = max(out[-1][1], y1); out[-1][2].add(f)
        else:
            out.append([y0, y1, {f}])
    return out


def table_rules(rules):
    """group horizontal rules into tables: list of dict(cols=[(x0,x1)], header_y, row_ys=[...])"""
    by_y = {}
    for y, x0, x1, c in rules:
        k = next((k for k in by_y if abs(k - y) < 0.8), y)
        by_y.setdefault(k, []).append((x0, x1, c))
    lines = []
    for y in sorted(by_y):
        segs = sorted(by_y[y])
        if segs[0][0] > 50 or segs[-1][1] < 545: continue
        if any(abs(segs[i][1] - segs[i + 1][0]) > 1.5 for i in range(len(segs) - 1)): continue
        lines.append((y, [(a, b) for a, b, _ in segs], segs[0][2]))
    tables = []
    for y, cols, c in lines:
        cur = tables[-1] if tables else None
        same = cur and len(cur['cols']) == len(cols) and all(abs(a[0] - b[0]) < 2 for a, b in zip(cur['cols'], cols))
        if c == '2a3a5b' or not cur or not same or y - cur['ys'][-1] > 160:
            tables.append({'cols': cols, 'header': c == '2a3a5b', 'ys': [y]})
        else:
            cur['ys'].append(y)
    return tables


def rows_of(spans, tol=3.0):
    """group spans into visual rows (by y-centre), each sorted by x."""
    rows = []
    for s in sorted(spans, key=lambda s: (s.page, s.yc, s.x0)):
        if rows and rows[-1][0].page == s.page and abs(rows[-1][-1].yc - s.yc) <= tol and not (s.lib != rows[-1][0].lib):
            rows[-1].append(s)
        else:
            rows.append([s])
    for r in rows: r.sort(key=lambda s: s.x0)
    return rows


# ---------- inline markdown ----------
def esc(t):
    t = t.replace('\\', '\\\\').replace('*', '\\*')
    t = re.sub(r'<(?=[A-Za-z/!?])', r'\\<', t)
    t = re.sub(r'(?<![\w])_(?=\w)|(?<=\w)_(?![\w])', r'\\_', t)
    t = t.replace('`', '\\`')
    return t


def style(s):
    if s.mono: return 'c'
    b = s.bold or (s.font.startswith('Inter-Semi-Bold')) or s.font.startswith('Lora')
    i = s.ital
    return ('b' if b else '') + ('i' if i else '')


def md_inline(spans, plain_bold_ok=True):
    """spans in reading order (already one logical line or joined) -> markdown"""
    out = []
    groups = []
    for s in spans:
        st = style(s)
        if groups and groups[-1][0] == st:
            groups[-1][1].append(s.t)
        else:
            groups.append([st, [s.t]])
    for st, ts in groups:
        t = ''.join(ts)
        lead = t[:len(t) - len(t.lstrip())]; trail = t[len(t.rstrip()):]
        core = t.strip()
        if not core: out.append(t); continue
        if st == 'c':
            fence = '``' if '`' in core else '`'
            pad = ' ' if fence == '``' else ''
            out.append(f'{lead}{fence}{pad}{core}{pad}{fence}{trail}')
        elif st == 'b':
            out.append(f'{lead}**{esc(core)}**{trail}')
        elif st == 'i':
            out.append(f'{lead}*{esc(core)}*{trail}')
        elif st == 'bi':
            out.append(f'{lead}***{esc(core)}***{trail}')
        else:
            out.append(esc(t))
    m = ''.join(out)
    m = re.sub(r'\*\*\s*\*\*', ' ', m)
    return re.sub(r'[ \t]+', ' ', m).strip()


def join_lines(lines_spans):
    """list of rows (each list of spans) -> single span list with spaces/hyphen joins"""
    res = []
    for row in lines_spans:
        if not res:
            res.extend(row); continue
        prev = res[-1].t.rstrip()
        first = row[0].t
        if prev.endswith('-') and not prev.endswith(' -') and len(prev) > 1 and prev[-2].isalnum() and first[:1].isalnum():
            res[-1] = clone(res[-1], prev)
        elif prev.endswith('/') and len(prev) > 1 and prev[-2].isalnum() and first[:1].isalnum() and not res[-1].mono:
            res[-1] = clone(res[-1], prev)
        else:
            res[-1] = clone(res[-1], prev + ' ')
        res.extend(row)
    return res


def clone(s, t):
    n = S.__new__(S)
    for k in S.__slots__: setattr(n, k, getattr(s, k))
    n.t = t
    return n


def row_text(row): return ''.join(s.t for s in row)


def norm_label(t):
    t = t.strip()
    t = re.sub(r'^(\w) (?=\w)', r'\1', t)
    return t


def is_label(s):
    return s.font == 'Inter-Bold' and (s.size < 6.7 or (s.size == 9.6 and s.color == 'f0abfc')) and re.fullmatch(r"[A-Z0-9’‘'“”✓✗ \-·&/:—?!(),.+×→]+", s.t.strip() or 'x') is not None and len(s.t.strip()) > 2


def label_title(t):
    t = norm_label(t).replace('’', "'")
    keep = {'OCP', 'YAGNI', 'SOLID', 'DRY', 'KISS', 'LLD', 'HLD', 'API', 'APIS', 'ID', 'IDS', 'SQL', 'CDN', 'DB', 'CAP', 'LSP', 'SRP', 'ISP', 'DIP', 'DI', 'IOC', 'QPS', 'SLA', 'TTL'}
    t = ' '.join(w if re.sub(r'[^A-Z]', '', w) in keep and i > 0 else w for i, w in enumerate(re.split(r' ', t[0] + t[1:].lower())))
    t = ' '.join(w.upper() if re.sub(r'[^A-Z]', '', w.upper()) in keep else w for w in t.split(' '))
    t = re.sub(r'\bjunit\b', 'JUnit', t, flags=re.I).replace('english', 'English')
    return t


# ---------- code ----------
def code_from_rows(rows, base_x=None, right=None):
    rows = [r for r in rows if r]
    if not rows: return ''
    cw = CW * rows[0][0].size
    if base_x is None: base_x = min(r[0].x0 for r in rows)
    lines = []  # (text, end_x, col0, yc, page)
    for r in rows:
        line = ''
        for s in r:
            col = round((s.x0 - base_x) / cw)
            if col > len(line): line += ' ' * (col - len(line))
            line += s.t
        lines.append([line.rstrip(), max(s.x1 for s in r), round((r[0].x0 - base_x) / cw), r[0].yc, r[0].page, r[0].size])
    out = []
    maxend = max(l[1] for l in lines)
    for i, (t, ex, c0, yc, pg, sz) in enumerate(lines):
        if out:
            pt, pex, pc0, pyc, ppg, psz = lines[i - 1]
            gap = yc - pyc if pg == ppg else None
            lh = 10.6 * sz / 7.2
            # page-width wrap rejoin
            if gap is not None and gap < lh * 1.4 and c0 == 0 and pex > maxend - 30 and pex > 470 and pc0 > 0 and t.strip() not in ('}', '};', '});'):
                pw = re.search(r'(\w+)$', out[-1]); nw = re.match(r'(\w+)', t.strip())
                if pw and nw:
                    sep = '' if (pw.group(1) + nw.group(1)) in TOKENS else ' '
                else:
                    sep = '' if (pex - base_x) / cw > 110.6 else ' '  # line filled to the last column → mid-token break
                WRAPS.append((pg, round((pex - base_x) / cw, 1), out[-1][-30:] + ' ‖' + sep + '‖ ' + t.strip()[:30]))
                out[-1] = out[-1] + sep + t.strip(); continue
            if gap is not None and gap > lh * 1.5:
                out.extend([''] * max(1, round(gap / lh) - 1))
            elif gap is None:
                pass
        out.append(t)
    return '\n'.join(out)


WRAPS = []
TOKENS = set()
