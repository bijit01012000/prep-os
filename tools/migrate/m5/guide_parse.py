# M5: parse the Applied-AI Guide (dark HTML-rendered PDF) into a linear element stream per page.
# Usage: python3 -I guide_parse.py <pdf> <out.json>
# Output: {"pages":[[element,...],...]} where element is one of
#   {"k":"line", ...}   free text line (spans with style)
#   {"k":"card", "rect":[..], "fills":[..], "lines":[...]}
#   {"k":"table", "rows":[[cell,...]], "hdr":bool}
import sys, json, re, statistics
import pymupdf

PDF, OUT = sys.argv[1], sys.argv[2]
doc = pymupdf.open(PDF)

def rgb(c):
    return '%06x' % c if isinstance(c, int) else c

def fill_key(f):
    return tuple(round(x, 2) for x in f) if f else None

TABLE_FILLS = {(0.07, 0.09, 0.15), (0.04, 0.07, 0.13), (0.06, 0.09, 0.16)}

def page_elements(pno):
    p = doc[pno]
    W, H = p.rect.width, p.rect.height
    # ---- rects
    boxes = {}
    for dr in p.get_drawings():
        f = dr.get('fill')
        if f is None: continue
        r = dr['rect']
        if r.width > W * 0.9 and r.height > H * 0.9: continue          # page bg
        if r.width > 400 and r.height > 650 and fill_key(f) == (0.04, 0.07, 0.13): continue   # content bg
        if r.height < 18 and r.width < 200: continue                    # inline code / badges
        if r.height < 5 or r.width < 5: continue
        if r.height > 300 and fill_key(f) == (0.04, 0.07, 0.13): continue   # plain wrapper
        k = (round(r.x0), round(r.y0), round(r.x1), round(r.y1))
        boxes.setdefault(k, []).append(fill_key(f))
    keys = list(boxes)
    # drop boxes nested in another box
    def inside(a, b):
        return a != b and a[0] >= b[0] - 4 and a[1] >= b[1] - 2 and a[2] <= b[2] + 4 and a[3] <= b[3] + 2
    top = [k for k in keys if not any(inside(k, o) for o in keys)]
    # table cells: rows of >=2 contiguous boxes with same y-span
    rows = {}
    for k in top:
        rows.setdefault((k[1], k[3]), []).append(k)
    cells = set()
    for (y0, y1), ks in rows.items():
        ks.sort()
        if len(ks) >= 2 and all(abs(ks[i][2] - ks[i + 1][0]) <= 2 for i in range(len(ks) - 1)) \
                and all(set(boxes[k]) <= TABLE_FILLS for k in ks):
            cells.update(ks)
    # group table rows into tables (contiguous in y, same column count)
    trows = sorted({(k[1], k[3]) for k in cells})
    tables = []
    for (y0, y1) in trows:
        cols = sorted(k for k in cells if k[1] == y0 and k[3] == y1)
        if tables and abs(tables[-1]['y1'] - y0) <= 3 and len(tables[-1]['rows'][-1]) == len(cols):
            tables[-1]['rows'].append(cols); tables[-1]['y1'] = y1
        else:
            tables.append({'y0': y0, 'y1': y1, 'rows': [cols]})
    cards = [k for k in top if k not in cells]
    # ---- lines
    lines = []
    markers = []
    for b in p.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            sp = [s for s in l['spans'] if s['text'].strip() or s['text'] == ' ']
            sp = [{'t': s['text'], 'f': s['font'], 's': round(s['size'], 1), 'c': rgb(s['color']),
                   'x0': round(s['bbox'][0], 1), 'x1': round(s['bbox'][2], 1), 'y0': round(s['bbox'][1], 1),
                   'y1': round(s['bbox'][3], 1)} for s in sp]
            sp = [s for s in sp if s['t'].strip()]
            if not sp: continue
            x0, y0, x1, y1 = l['bbox']
            if y1 < 45 or y0 > 795: continue                         # running header / footer
            txt = ''.join(s['t'] for s in sp).strip()
            if len(sp) == 1 and sp[0]['c'] in ('0f766e',) and re.fullmatch(r'(•|\d+\.|[a-z]\.)', txt):
                markers.append({'x': x0, 'y': y0, 'm': txt}); continue
            # split leading tick / checkbox glyph into a marker
            if sp[0]['t'].strip() in ('✓', '☐', '✗') and sp[0]['f'] != 'Helvetica-Neue':
                markers.append({'x': sp[0]['x0'], 'y': y0, 'm': sp[0]['t'].strip()})
                sp = sp[1:]
                if not sp: continue
                x0 = sp[0]['x0']
            lines.append({'x0': round(x0, 1), 'y0': round(y0, 1), 'x1': round(x1, 1), 'y1': round(y1, 1), 'spans': sp})
    # attach markers
    for m in markers:
        best = None
        for ln in lines:
            if abs(ln['y0'] - m['y']) <= 3 and ln['x0'] > m['x'] and ln['x0'] - m['x'] < 30:
                if best is None or ln['x0'] < best['x0']: best = ln
        if best is not None and 'mk' not in best:
            best['mk'] = m['m']; best['mx'] = m['x']
        else:
            # stand-alone tick e.g. a whole-line glyph
            pass
    # split lines that span several table cells (pymupdf may merge cells on one baseline)
    def cell_of(ln, c):
        cx = ln['x0'] + 1; cy = (ln['y0'] + ln['y1']) / 2
        return c[0] - 1 <= cx <= c[2] and c[1] - 1 <= cy <= c[3] + 1
    out = []
    used = set()
    for t in tables:
        grid = []
        for row in t['rows']:
            cr = []
            for c in row:
                cl = [i for i, ln in enumerate(lines) if i not in used and cell_of(ln, c)]
                used.update(cl)
                cr.append({'fills': boxes[c], 'lines': [lines[i] for i in cl]})
            grid.append(cr)
        out.append({'k': 'table', 'y0': t['y0'], 'x0': 60, 'rows': grid})
    for c in cards:
        cl = [i for i, ln in enumerate(lines) if i not in used and c[0] - 2 <= ln['x0'] + 1 <= c[2] and c[1] - 2 <= (ln['y0'] + ln['y1']) / 2 <= c[3] + 2]
        used.update(cl)
        if not cl: continue
        out.append({'k': 'card', 'y0': c[1], 'x0': c[0], 'rect': list(c), 'fills': boxes[c], 'lines': [lines[i] for i in cl]})
    for i, ln in enumerate(lines):
        if i in used: continue
        out.append(dict(ln, k='line'))
    out.sort(key=lambda e: e['y0'])
    res, row = [], []
    for e in out:
        if row and e['y0'] - row[0]['y0'] > 3:
            res += sorted(row, key=lambda z: z['x0']); row = []
        row.append(e)
    res += sorted(row, key=lambda z: z['x0'])
    # two-column free text (e.g. "Strong signals | Rejection patterns"): read left column, then right column
    right = [e for e in res if e['k'] == 'line' and e['x0'] >= 280 and e['x0'] < 420]
    if right:
        y0 = min(e['y0'] for e in right) - 3; y1 = max(e['y0'] for e in right) + 3
        reg = [e for e in res if e['k'] == 'line' and y0 <= e['y0'] <= y1 and e['x1'] < 560]
        wide = [e for e in reg if e['x0'] < 280 and e['x1'] > 300]
        if not wide:
            idx = [i for i, e in enumerate(res) if any(e is r for r in reg)]
            ordered = sorted(reg, key=lambda e: (e['x0'] >= 280, e['y0'], e['x0']))
            for i, e in zip(idx, ordered): res[i] = e
    return res

pages = [page_elements(i) for i in range(len(doc))]
json.dump({'pages': pages}, open(OUT, 'w'), ensure_ascii=False)
print('pages', len(pages), 'elements', sum(len(p) for p in pages))
