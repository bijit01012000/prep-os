# chapter.py: PDF chapter pages -> ordered elements (see convert.py for page primitives)
import re, pymupdf
from convert import *

LOG = []


def classify(row, first_page):
    sp = [s for s in row if s.t.strip()]
    if not sp: return 'ws'
    f = sp[0]
    if all(s.mono and s.size <= 7.25 for s in sp): return 'code'
    if any(s.lib for s in sp): return 'diag'
    if f.font == 'Inter-Bold' and f.size == 6.0 and f.color == '2dd4bf' and re.match(r'Q\d+\.\d+', f.t.strip()): return 'qhead'
    if f.font == 'Inter-Bold' and f.size == 6.0 and re.fullmatch(r'P\d', f.t.strip()) and not first_page: return 'qmeta'
    if f.font.startswith('Lora') or (f.font == 'Inter-Bold' and f.size >= 12) or (f.font == 'Inter-Semi-Bold' and f.size >= 10):
        return 'h'
    if f.font == 'Inter-Bold' and f.size == 6.6 and f.color == '2dd4bf': return 'meta'
    if f.font == 'Inter-Semi-Bold' and f.size in (5.8, 6.8) and f.color in ('8a99b3', '2dd4bf'): return 'meta'
    if f.font == 'Inter-Bold' and f.size == 6.0 and re.fullmatch(r'P\d', f.t.strip()): return 'meta'
    if is_label(f): return 'label'
    if f.font == 'Inter' and f.size == 7.4 and f.color == '7c8aa3': return 'cap'
    if f.font == 'Inter' and f.size == 9.0 and f.color == 'a9b7cd': return 'lead'
    if f.color == '2dd4bf' and re.fullmatch(r'(•|\d+\.)', f.t.strip()): return 'li'
    if f.t.strip().startswith('☐'): return 'li'
    return 'p'


def fix_gaps(row):
    """insert a space between spans separated by a visual gap without whitespace"""
    out = []
    for s in row:
        if out and s.x0 - out[-1].x1 > 1.2 and not out[-1].t.endswith(' ') and not s.t.startswith(' '):
            out[-1] = clone(out[-1], out[-1].t + ' ')
        out.append(s)
    return out


def items_from_rows(rows, first_page=False):
    """rows -> items: dict(kind, rows=[...], x0, page, yc, size, textx)"""
    items = []
    for r in rows:
        k = classify(r, first_page and r[0].page == FIRST[0])
        if k == 'ws': continue
        r = r if k == 'code' else fix_gaps(r)
        sp = [s for s in r if s.t.strip()]
        x0 = sp[0].x0; yc = r[0].yc; pg = r[0].page; size = max(s.size for s in sp)
        prev = items[-1] if items else None
        if prev:
            same_page = prev['page'] == pg
            gap = yc - prev['yc'] if same_page else None
            pagecont = not same_page and pg == prev['page'] + 1 and yc < 90 and prev['yc'] > 700
            lim = 1.9 * prev['size']
            if k == 'p' and prev['kind'] in ('p', 'li', 'label', 'lead', 'qhead', 'cap', 'h') and ((gap is not None and 0 < gap < lim) or pagecont):
                ok = False
                if prev['kind'] == 'li': ok = x0 >= prev['textx'] - 4
                elif prev['kind'] == 'label': ok = abs(x0 - prev['x0']) < 5 or x0 >= prev['textx'] - 4
                elif prev['kind'] == 'qhead': ok = sp[0].color == 'ffffff'
                elif prev['kind'] == 'h': ok = False
                else: ok = abs(x0 - prev['x0']) < 5 or (pagecont and abs(x0 - prev['x0']) < 12)
                if prev['kind'] in ('lead', 'cap'): ok = ok and False
                if ok:
                    prev['rows'].append(r); prev['yc'] = yc; prev['page'] = pg; continue
            if k in ('lead', 'cap', 'h') and prev['kind'] == k and gap is not None and 0 < gap < lim:
                prev['rows'].append(r); prev['yc'] = yc; continue
            if k == 'diag' and prev['kind'] == 'diag' and same_page:
                prev['rows'].append(r); prev['yc'] = yc; continue
            if k == 'code' and prev['kind'] == 'code' and (same_page or pagecont):
                prev['rows'].append(r); prev['yc'] = yc; prev['page'] = pg; continue
        textx = sp[1].x0 if len(sp) > 1 and k in ('li', 'label') else x0
        items.append({'kind': k, 'rows': [r], 'x0': x0, 'page': pg, 'yc': yc, 'size': size, 'textx': textx})
    return items


def item_md(it, strip_first=False):
    rows = it['rows']
    if strip_first:  # drop the leading marker / label span of the first row
        r0 = [s for s in rows[0] if s.t.strip()]
        rows = [r0[1:]] + rows[1:]
        rows = [r for r in rows if r]
    if not rows: return ''
    return md_inline(join_lines(rows))


FIRST = [0]


def diagram_labels(spans):
    sp = sorted([s for s in spans if s.lib and s.t.strip()], key=lambda s: s.idx)
    labels = []
    for s in sp:
        t = s.t.strip()
        if labels:
            p = labels[-1]
            # same node: next line just below, overlapping x, same style
            if p['font'] == s.font and p['color'] == s.color and 0 < s.y0 - p['y1'] < 0.6 * s.size and abs(p['xc'] - (s.x0 + s.x1) / 2) < 40:
                p['t'] += ' ' + t; p['y1'] = s.y1; continue
            if p['font'] == s.font and abs(p['y0'] - s.y0) < 1 and 0 <= s.x0 - p['x1'] < 6:
                p['t'] += ' ' + t; p['x1'] = s.x1; continue
        labels.append({'t': t, 'font': s.font, 'color': s.color, 'y0': s.y0, 'y1': s.y1, 'x1': s.x1, 'xc': (s.x0 + s.x1) / 2})
    return [l['t'] for l in labels]


VARIANT = {
    'why interviewers ask this': 'interview', 'when it shows up': 'note', 'escalate in this order': 'tip',
    'the rule': 'note', 'how to recall this design': 'tip', 'numbers to quote': 'note',
    'points to remember': 'tip', 'the problem it solves': 'note', 'how it works': 'note',
    'memory trick': 'tip', 'in plain english': 'note', '60-second revision': 'tip', 'trick to remember': 'tip', 'say this out loud': 'interview',
}


def parse_region(rows, pn):
    """returns element dict"""
    items = items_from_rows(rows)
    kinds = [i['kind'] for i in items]
    allsp = [s for r in rows for s in r]
    if 'diag' in kinds:
        labels = diagram_labels(allsp)
        rest = [i for i in items if i['kind'] != 'diag']
        return {'el': 'diagram', 'labels': labels, 'extra': rest, 'page': pn}
    if kinds and kinds[0] == 'h':
        return {'el': 'hbox', 'items': items, 'page': pn}
    if kinds and kinds[0] == 'qhead':
        return {'el': 'q', 'items': items, 'page': pn}
    if kinds and kinds[0] == 'label' and items[0]['rows'][0][0].t.strip() == 'INTERVIEWER':
        return {'el': 'probe', 'items': items, 'page': pn}
    ncode = sum(len(i['rows']) for i in items if i['kind'] == 'code')
    ntext = sum(len(i['rows']) for i in items if i['kind'] != 'code')
    if ncode and ncode >= ntext:
        return {'el': 'code', 'items': items, 'page': pn}
    return {'el': 'callout', 'items': items, 'page': pn}


def table_from(t, spans, pn):
    cols = t['cols']
    used = set()
    def cell(sel):
        rs = rows_of(sel, 2.5)
        return md_inline(join_lines([fix_gaps(r) for r in rs])) if rs else ''
    def colof(s):
        for j, (a, b) in enumerate(cols):
            if a - 3 <= s.x0 < b - 1: return j
        return None
    headers = None
    ys = t['ys']
    if t['header']:
        hs = [s for s in spans if ys[0] - 34 < s.yc < ys[0] and s.font == 'Inter-Semi-Bold' and s.size == 7.0]
        used.update(id(s) for s in hs)
        headers = [cell([s for s in hs if colof(s) == j]) for j in range(len(cols))]
        bands = list(zip(ys[:-1], ys[1:]))
        top = min([s.y0 for s in hs], default=ys[0] - 20)
    else:
        top = ys[0] - 24
        bands = [(top, ys[0])] + list(zip(ys[:-1], ys[1:]))
        LOG.append(('headerless-table', pn, len(bands)))
    rows = []
    for a, b in bands:
        sel = [s for s in spans if a < s.yc < b and id(s) not in used and 44 <= s.x0 <= 551 and not s.lib]
        if not t['header'] and (a, b) == bands[0]:
            sel = [s for s in sel if s.size <= 8.3]
        used.update(id(s) for s in sel)
        row = [cell([s for s in sel if colof(s) == j]) for j in range(len(cols))]
        if any(row): rows.append(row)
    return {'el': 'table', 'headers': headers, 'rows': rows, 'page': pn, 'top': top, 'bottom': ys[-1]}, used


def chapter_elements(book, p0, p1):
    doc = pymupdf.open(BOOKS[book])
    FIRST[0] = p0
    TOKENS.clear()
    for pn in range(p0, p1 + 1):
        for b in doc[pn - 1].get_text('dict')['blocks']:
            for l in b.get('lines', []):
                for s in l['spans']:
                    if 'Mono' in s['font'] or s['font'].startswith('Inter'): TOKENS.update(re.findall(r'\w+', s['text']))
    units = []  # (page, y, kind, payload)
    for pn in range(p0, p1 + 1):
        spans, rects, rules = page_model(doc, pn - 1)
        regions = merge_regions([r for r in rects if not (pn == p0 and r[0] < 60)])
        tables = table_rules(rules)
        used = set()
        for t in tables:
            el, u = table_from(t, spans, pn)
            used |= u
            units.append((pn, el['top'], 'table', el))
        rest = [s for s in spans if id(s) not in used]
        reg_sp = {k: [] for k in range(len(regions))}
        body = []
        for s in rest:
            k = next((k for k, (a, b, f) in enumerate(regions) if a - 1 <= s.yc <= b + 1), None)
            if k is None: body.append(s)
            else: reg_sp[k].append(s)
        for k, (a, b, f) in enumerate(regions):
            if not reg_sp[k]: continue
            if any(ta['top'] <= a + 2 and b - 2 <= ta['bottom'] for _, _, kk, ta in units if kk == 'table' and _ == pn):
                pass
            units.append((pn, a, 'region', {'rows': rows_of(reg_sp[k]), 'y0': a, 'y1': b, 'fills': f}))
        for r in rows_of(body):
            units.append((pn, r[0].y0, 'row', r))
    units.sort(key=lambda u: (u[0], u[1]))
    # build elements
    els = []
    pending_rows = []

    def flush_rows():
        if pending_rows:
            for it in items_from_rows(pending_rows, True):
                els.append({'el': 'item', 'item': it, 'page': it['page']})
            pending_rows.clear()

    last_unit_on_page = {}
    for u in units: last_unit_on_page[u[0]] = u
    prev = None
    for u in units:
        pn, y, kind, pay = u
        if kind == 'row':
            pending_rows.append(pay); prev = u; continue
        flush_rows()
        if kind == 'table':
            # continuation of previous page's table with repeated header
            pe = els[-1] if els else None
            if pe and pe['el'] == 'table' and pe['page'] == pn - 1 and pe['headers'] == pay['headers'] and prev and prev[2] == 'table':
                pe['rows'].extend(pay['rows']); prev = u; continue
            els.append(pay); prev = u; continue
        # region
        rows = pay['rows']
        el = parse_region(rows, pn)
        pe = els[-1] if els else None
        cont = (pe is not None and prev is not None and prev[2] == 'region' and prev[0] == pn - 1 and prev[3]['y1'] > 740
                and pay['y0'] < 70 and pe['el'] in ('q', 'probe', 'code', 'callout'))
        if cont:
            first_kind = items_from_rows(rows)[0]['kind'] if items_from_rows(rows) else None
            starts_new = first_kind in ('qhead', 'h') or (first_kind == 'label' and pe['el'] != 'q' and rows[0][0].t.strip() != 'YOU')
            if pe['el'] == 'code' and any(s.font == 'DejaVu-Sans-Mono-Bold' for s in rows[0]): starts_new = True
            if not starts_new:
                pe['items'] = items_from_rows(pe['_rows'] + rows); pe['_rows'] = pe['_rows'] + rows; prev = u
                LOG.append(('region-cont', pn, pe['el'], first_kind)); continue
        el['_rows'] = rows
        els.append(el); prev = u
    flush_rows()
    return els
