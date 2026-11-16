# Generalised Step/Common PDF parser (M3). Input: dump.py lines JSON + inventory titles.
# Question starts = bold body-size runs whose text matches an inventory item title
# (inventory = tools/audit/parse_step.py), unless cfg overrides. Big-font rows = title/sections.
import json, re, sys
FOOT = re.compile(r'\s*(GenZ Career on YouTube|Subscribe for Interview Preparation)\s*')
TOC = re.compile(r'(…{3,}|\.{6,})')
def norm(s): return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()

def rows_of(L, mono):
    L = [dict(l) for l in L]
    for l in L: l['t'] = FOOT.sub(' ', l['t']).rstrip() if FOOT.search(l['t']) else l['t']
    L = [l for l in L if l['t'].strip()]
    L.sort(key=lambda l: (l['p'], l['y'], l['x0']))
    rows = []
    for l in L:
        l['m'] = any(k in l['font'] for k in mono) and not l['b']
        glyph = rows and rows[-1]['t'].strip() in ('•', '●', '○', 'o', '▪', '', '◦')
        if rows and rows[-1]['p'] == l['p'] and abs(rows[-1]['y'] - l['y']) <= (13 if glyph else 3):
            r = rows[-1]; gap = l['x0'] - r['x1']
            if r['t'].strip() in ('•', '●', '○', 'o', '▪', '', '-', '◦'):  # bullet glyph row adopts the text's font/size
                for k in ('sz', 'font', 'b', 'm', 'y'): r[k] = l[k]
            r['t'] = r['t'].rstrip() + (' ' if gap > 1 or not r['m'] else '') + l['t'].lstrip()
            r['x1'] = l['x1']; r['b'] = r['b'] and (l['b'] or not l['t'].strip('•●○ ')); r['m'] = r['m'] and l['m']
        else: rows.append(l)
    return rows

def parse(linesfile, inv_titles, cfg=None):
    cfg = cfg or {}
    L = json.load(open(linesfile))
    body = cfg.get('body', 11.0)
    mono = cfg.get('mono', ['Courier'])
    rows = rows_of(L, mono)
    for r in rows:  # cfg-forced bold rows (PDF semibold fonts without bold flags)
        if any(f in r['font'] and abs(r['sz'] - s) < 0.3 for f, s in cfg.get('bold_if', [])): r['b'] = True
    for r in rows:  # numbered question line whose font is bold but has a stray non-bold span
        if not r['b'] and 'Bold' in r['font'] and re.match(r'^\s*(\d+\)|Q\d+\.)\s', r['t']): r['b'] = True
    big = lambda r: r['sz'] >= body + 2.5
    invn = [norm(t) for t in inv_titles]
    qstart = cfg.get('qstart')  # optional fn(text)->bool
    title = None; toc = []; sections = []; items = []; cur = None; pending_sec = None
    i = 0; n = len(rows)
    while i < n:
        r = rows[i]; t = r['t'].strip()
        if TOC.search(t): toc.append(t); i += 1; continue
        if big(r):
            j = i; parts = [t]
            while j + 1 < n and big(rows[j + 1]) and rows[j + 1]['p'] == r['p'] and rows[j + 1]['y'] - rows[j]['y'] < r['sz'] * 1.6:
                j += 1; parts.append(rows[j]['t'].strip())
            h = ' '.join(parts)
            if h.lower() == 'index': pass
            elif title is None and not cfg.get('notitle'): title = h
            else: sections.append(h); pending_sec = h
            i = j + 1; continue
        if r['b'] and not r['m']:
            # bold run (wrap-joined)
            j = i; parts = [t]
            while j + 1 < n and rows[j + 1]['b'] and not big(rows[j + 1]) and not TOC.search(rows[j + 1]['t']):
                nt = rows[j + 1]['t'].strip()
                if re.match(r'^(Q\s*\d+|\d+\s*[.)]|Ques|Q\s*#|Answer\s*:|Solution\s*:|Explanation\s*:)', nt) or parts[-1].endswith('?'): break
                j += 1; parts.append(nt)
            qt = re.sub(r'\s+', ' ', ' '.join(parts)).strip()
            isq = qstart(qt) if qstart else (norm(qt) in invn or any(x.endswith(norm(qt)) and len(norm(qt)) > 8 for x in invn) or any(norm(qt).endswith(x) and len(x) > 8 for x in invn))
            if qt in cfg.get('extra_q', []): isq = True
            if qt in cfg.get('not_q', []) or (cfg.get('not_q_re') and re.match(cfg['not_q_re'], qt)): isq = False
            # a question line directly under a question that has no answer yet = wrapped 2-sentence question
            if isq and cur is not None and not cur['rows'] and cur.get('lastrow') and cur['lastrow']['p'] == r['p'] and r['y'] - cur['lastrow']['y'] < r['sz'] * 1.7:
                cur['q'] += ' ' + qt; cur['lastrow'] = rows[j]; cfg.setdefault('_joined', []).append(cur['q']); i = j + 1; continue
            if isq:
                cur = {'q': qt, 'rows': [], 'page': r['p'], 'lastrow': rows[j], 'section': pending_sec or (sections[-1] if sections else None)}
                items.append(cur); pending_sec = None
                i = j + 1; continue
            if cur is None and cfg.get('prerows'):
                for k in range(i, j + 1): rows[k]['bold'] = True; cfg.setdefault('_prerows', []).append(rows[k])
                i = j + 1; continue
            if cur is None:
                if title is None: title = qt
                else: (cfg.setdefault('_pre', [])).append(qt)
                i = j + 1; continue
            for k in range(i, j + 1): rows[k]['bold'] = True; cur['rows'].append(rows[k])
            i = j + 1; continue
        if cur is None and cfg.get('prerows'): cfg.setdefault('_prerows', []).append(r); i += 1; continue
        if cur is None: cfg.setdefault('_pre', []).append(t); i += 1; continue
        cur['rows'].append(r); i += 1
    cfg['_rows'] = [dict(r) for r in rows]   # pristine snapshot for fragments (fixes may mutate the live dicts)
    for fx in cfg.get('fix', []): items = fx(items)   # raw items (rows intact), pre-render
    if cfg.get('_dbg_fix'):
        for _it in items:
            if _it['q'].startswith('20)'):
                print('DBG item20 rows:', [len(r['t']) for r in _it['rows']], repr(_it['rows'][1]['t'][-30:]) if len(_it['rows'])>1 else '')
    cfg['_rawitems'] = items
    out = []
    for it in items:
        md, code = render(it['rows'], body, cfg)
        out.append({'q': it['q'], 'a': md, 'code': code, 'section': it['section'], 'page': it['page']})
    return title, sections, toc, out

BUL = re.compile(r'^([•●▪]|)\s*')
SUB = re.compile(r'^([○o◦])\s+')
NUMI = re.compile(r'^(\d+\s*[.)]|[a-z][.)])\s')
CODE_RE = re.compile(r'(;\s*(//.*)?$|^\s*[{}][);]*\s*$|^\s*@\w+(\(.*\))?\s*$|^\s*(public|private|protected|static|class|import|package|return|if|for|while|try|catch)\b.*[{;]\s*$|^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|FROM|WHERE|GROUP BY|ORDER BY|JOIN|LIMIT|HAVING)\b)')
def autocode(r):
    t = r['t'].strip()
    return bool(CODE_RE.search(t)) and not NUMI.match(t) and not re.search(r'[a-z]{3,}[.!?]\s*$', t) and len(t.split()) < 25
def fmt_code(code, cfg):
    xs = [c['x0'] for c in code if c != '']
    base = min(xs) if xs else 0
    step = cfg.get('indent_pt', 18)
    flat = bool(xs) and max(xs) - min(xs) < 6 and len(xs) > 3 and not any(c != '' and re.match(r'\s', c['t']) for c in code)
    depth = 0; cs = ''
    for c in code:
        if c == '': cs += '\n'; continue
        t = c['t'].strip() if flat else c['t'].rstrip()
        if flat:  # PDF lost indentation: re-indent by brace depth
            if t.startswith('}'): depth = max(0, depth - 1)
            ind = depth * 4
            depth = max(0, depth + t.count('{') - t.count('}') + (1 if t.startswith('}') else 0))
        else:
            ind = max(0, round((c['x0'] - base) / step)) * 4 if cfg.get('reindent', True) else 0
        cs += ' ' * ind + t + '\n'
    ls = cs.rstrip('\n').split('\n')
    if not flat:  # drop common leading whitespace
        m = min((len(x) - len(x.lstrip()) for x in ls if x.strip()), default=0); ls = [x[m:] for x in ls]
    while ls and not ls[0].strip(): ls.pop(0)
    return '\n'.join(ls).rstrip('\n')

PROSE = re.compile(r'^[A-Z][a-z]+( [^;{}=<>"@]+){5,}$')
def render(rows, body, cfg):
    """Return (markdown, code). Code at the end of an answer -> code; code between prose -> fenced in markdown."""
    codefn = cfg.get('code', autocode)
    parts = []; last = None; lastc = None
    gapp = body * 1.55 + 2
    for r in rows:
        t = r['t'].strip()
        ismono = r.get('m')
        esc = lambda s: re.sub(r'([*<_`\\])', r'\\\1', s)
        if ismono and 'Italic' in r['font'] and (PROSE.match(t) or (last is not None and last.get('kind') == 'iprose')):
            ismono = False; r = dict(r); r['_ip'] = True
        auto = (not r.get('_ip')) and codefn and codefn(r) and (cfg.get('no_autosup') or not (last is not None and last.get('kind') != 'code' and r['p'] == last['p'] and r['y'] - last['y'] <= gapp and not last['t'].rstrip().endswith((':', '{', '}', ';'))))
        sticky = (not r.get('_ip')) and codefn is autocode and last is not None and last.get('kind') == 'code' and not last.get('m') and not PROSE.match(t) and not re.search(r'[a-z]{2,}[.!?]$', t)
        if sticky and t[:1] in '•●▪': sticky = False
        if ismono or auto or sticky:
            if not parts or parts[-1][1] != 'code': parts.append([[], 'code'])
            elif lastc and r['p'] == lastc['p'] and r['y'] - lastc['y'] > body * 2.3: parts[-1][0].append('')
            parts[-1][0].append(r); lastc = r; last = dict(r); last['kind'] = 'code'; continue
        kind = 'p'
        t = esc(t)
        if t[:1] in '•●▪': kind = 'b'; t = BUL.sub('', t); t = '- ' + (('**' + t + '**') if r.get('bold') else t)
        elif SUB.match(t): kind = 'sb'; t = SUB.sub('', t); t = '  - ' + (('**' + t + '**') if r.get('bold') else t)
        elif NUMI.match(t): kind = 'n'
        if r.get('bold') and kind not in ('b', 'sb'): kind = 'h'
        cont = last is not None and last.get('kind') not in ('code',) and kind == 'p' and not last.get('bold') and (
            (r['p'] == last['p'] and r['y'] - last['y'] <= gapp) or (r['p'] != last['p'] and not re.search(r'[.:!?]$', last['t'].strip())))
        if cont: parts[-1][0] += ' ' + t
        else: parts.append([('**' + t + '**') if kind == 'h' else t, kind])
        last = dict(r); last['kind'] = 'iprose' if r.get('_ip') else (parts[-1][1] if cont else kind)
    lang = cfg.get('lang', 'java')
    tailcode = ''
    if parts and parts[-1][1] == 'code' and sum(1 for x in parts if x[1] == 'code') == 1:
        tailcode = fmt_code(parts.pop()[0], cfg)
    md = ''; prev = None
    for t, k in parts:
        if k == 'code': t = '```' + lang + '\n' + fmt_code(t, cfg) + '\n```'
        if prev is not None: md += '\n' if (k in ('b', 'sb') and prev in ('b', 'sb')) else '\n\n'
        md += t; prev = k
    return md, tailcode

if __name__ == '__main__':
    inv = json.load(open(sys.argv[2]))
    t, s, toc, o = parse(sys.argv[1], [x['title'] for x in inv['items']], {'body': float(sys.argv[3]) if len(sys.argv) > 3 else 11.0})
    print('TITLE', t, '| SECTIONS', s, '| items', len(o), 'inv', len(inv['items']))
    for x in o: print('##', x['q'], '|', x['section']); print(x['a'][:300]); print(x['code'] and '```\n' + x['code'][:300] + '\n```')
