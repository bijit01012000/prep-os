"""Styled line model for the dark-designed PDFs (PyMuPDF). Lines -> md with bold/italic, bullets attached."""
import pymupdf, re

def span_md(spans):
    out = []; cur = None; buf = ''
    def sty(s):
        f = s['font']
        if 'Menlo' in f or 'Mono' in f or 'Courier' in f: return 'm'
        return ('b' if 'Bold' in f else '') + ('i' if 'Italic' in f or 'Oblique' in f else '')
    parts = []
    for s in spans:
        st = sty(s); t = s['text']
        if parts and parts[-1][0] == st: parts[-1][1] += t
        else: parts.append([st, t])
    # whitespace-only spans adopt neighbour style (avoid ** **)
    md = ''
    for st, t in parts:
        if not t.strip() or not st: md += t; continue
        lead = t[:len(t) - len(t.lstrip())]; trail = t[len(t.rstrip()):]
        core = t.strip()
        mk = {'b': '**', 'i': '*', 'bi': '***', 'm': '`'}[st]
        md += f'{lead}{mk}{core}{mk}{trail}'
    md = md.replace('****', '').replace('** **', ' ')
    return md

def plain(spans): return ''.join(s['text'] for s in spans)

def load(path, footer_y=800):
    doc = pymupdf.open(path); L = []
    for pi, p in enumerate(doc):
        d = p.get_text('dict'); rows = []
        for b in d['blocks']:
            for l in b.get('lines', []):
                sp = [s for s in l['spans'] if s['text'] != '']
                if not ''.join(s['text'] for s in sp).strip(): continue
                first = next(s for s in sp if s['text'].strip())
                rows.append(dict(p=pi + 1, x=round(l['bbox'][0], 1), y=round(l['bbox'][1], 1), y1=round(l['bbox'][3], 1),
                                 x1=round(l['bbox'][2], 1), s=round(first['size'], 1), c=first['color'],
                                 bold='Bold' in first['font'], mono=all('Menlo' in x['font'] or 'Mono' in x['font'] or 'Courier' in x['font'] for x in sp if x['text'].strip()), raw=plain(sp).rstrip(), t=plain(sp).strip(), md=span_md(sp).strip(), spans=sp))
        rows = [r for r in rows if r['y'] < footer_y]
        # bullets: lone "•" glyph rows -> mark text row at same y
        isb = lambda r: r['t'] in ('•', '▪', '●', '◦') or re.fullmatch(r'\d{1,2}\.', r['t'])
        bul = [r for r in rows if isb(r)]
        rows = [r for r in rows if not isb(r)]
        for b in bul:
            cand = [r for r in rows if abs(r['y'] - b['y']) < 2.5 and r['x'] > b['x']]
            if cand:
                t = min(cand, key=lambda r: r['x']); t['bullet'] = True
                if b['t'][0].isdigit(): t['num'] = int(b['t'][:-1])
        rows.sort(key=lambda r: r['y']); key = None
        for r in rows:
            if key is None or r['y'] - key > 2.0: key = r['y']
            r['row'] = key
        rows.sort(key=lambda r: (r['row'], r['x']))
        L += rows
    return L

def join(a, b):
    """join two wrapped lines of text."""
    if not a: return b
    if re.search(r'[A-Za-z]-$', a) and re.match(r'[a-z]', b): return a + b
    return a + ' ' + b

def fix_md(s):
    s = s.replace('** **', ' ').replace('****', '').replace('` `', ' ')
    s = re.sub(r' +([.,;:])', lambda m: m.group(1) if True else m.group(0), s)
    return re.sub(r'\s+', ' ', s).strip()
