# M5: element stream (guide_parse.py) -> per-unit learn blocks + questions (+ plain fragment text).
# Usage: python3 -I guide_build.py <elements.json> <units.json> <outdir>
import sys, json, re, statistics

EL, UNITS, OUTD = sys.argv[1], sys.argv[2], sys.argv[3]
PAGES = json.load(open(EL))['pages']
UNITS = json.load(open(UNITS))

# ---------------------------------------------------------------- span helpers
def is_mono(s): return 'Menlo' in s['f']
def is_bold(s): return 'Bold' in s['f'] or s['c'] == 'f8fafc'
def is_ital(s): return 'Italic' in s['f']
def ltext(ln): return ''.join(s['t'] for s in ln['spans']).strip()
def lsize(ln): return ln['spans'][0]['s']
def is_code_line(ln): return all(is_mono(s) for s in ln['spans']) and lsize(ln) <= 7.6
def is_label(ln):
    t = ltext(ln)
    return (lsize(ln) <= 7.1 and len(t) <= 70 and not re.search(r'[a-z]', t) and re.search(r'[A-Z]{3}', t)
            and all(('Bold' in s['f']) or s['c'] in ('5eead4', 'fca5a5', 'fbbf24', 'fdba74', '93c5fd', '0f766e', '94a3b8') for s in ln['spans']))
DRILL_RE = re.compile(r'^(M\d+\.\d+|Q\d+\.\d+)$')
def drill_label(ln):
    s0 = ln['spans'][0]
    return s0['t'].strip() if DRILL_RE.match(s0['t'].strip()) and s0['s'] <= 8 else None

def esc(t):
    t = t.replace('\\', '\\\\').replace('<', '\\<').replace('*', '\\*')
    return t

# pieces: list of [text, style] style in '', 'b', 'i', 'c'
def line_pieces(ln, allow_bold=True):
    out = []
    for s in ln['spans']:
        st = 'c' if is_mono(s) else ('i' if is_ital(s) else ('b' if allow_bold and is_bold(s) else ''))
        out.append([s['t'], st])
    return out

def join_pieces(acc, nxt):
    """append the pieces of the next visual line to acc, fixing line-break hyphenation"""
    if not acc: acc.extend(nxt); return acc
    # trailing whitespace of acc
    last = acc[-1]
    last[0] = last[0].rstrip()
    first_txt = ''.join(p[0] for p in nxt).lstrip()
    if last[0].endswith('‐'):                      # renderer soft hyphenation: drop
        last[0] = last[0][:-1]
    elif last[0].endswith('-') and first_txt[:1].islower():  # real hyphen at line end: keep, no space
        pass
    elif last[0].endswith('/') or last[0].endswith('—'):
        pass
    else:
        acc.append([' ', ''])
    if nxt: nxt[0][0] = nxt[0][0].lstrip()
    acc.extend(nxt)
    return acc

def render(pieces, plain_bold=True):
    # merge same style
    m = []
    for t, st in pieces:
        if not t: continue
        if m and m[-1][1] == st: m[-1][0] += t
        elif m and not t.strip() and st == '': m.append([t, st])
        else:
            if len(m) >= 2 and not m[-1][0].strip() and m[-2][1] == st and st in ('b', 'i'):
                ws = m.pop()[0]; m[-1][0] += ws + t
            else: m.append([t, st])
    if plain_bold:
        txt = [p for p in m if p[0].strip()]
        if txt and all(p[1] == 'b' for p in txt):
            m = [[p[0], ''] for p in m]
    out = ''
    for t, st in m:
        if st == '':
            out += esc(t); continue
        lead = t[:len(t) - len(t.lstrip())]; trail = t[len(t.rstrip()):]
        core = t.strip()
        if not core: out += t; continue
        if st == 'c':
            tick = '``' if '`' in core else '`'
            pad = ' ' if '`' in core else ''
            out += lead + tick + pad + core + pad + tick + trail
        elif st == 'b':
            out += lead + '**' + esc(core) + '**' + trail
        else:
            out += lead + '*' + esc(core) + '*' + trail
    out = out.replace('****', '')
    out = re.sub(r'` ([,.;:)])', r'`\1', out)
    return re.sub(r'[ \t]+', ' ', out).strip()

TERMINAL = re.compile(r'[.!?:;)\]”"]$')

def run_to_md(lines, allow_bold=True):
    """lines (with global y 'gy') -> markdown with paragraphs and lists"""
    co = []
    for ln in sorted(lines, key=lambda l: (l['gy'], l['x0'])):
        if co and abs(ln['gy'] - co[-1]['gy']) <= 2 and 'mk' not in ln and 'mk' not in co[-1] and 0 <= ln['x0'] - co[-1]['x1'] < 25:
            sp2 = [dict(x) for x in ln['spans']]
            if ln['x0'] - co[-1]['x1'] > 1.5 and not sp2[0]['t'].startswith(' ') and not co[-1]['spans'][-1]['t'].endswith(' '): sp2[0]['t'] = ' ' + sp2[0]['t']
            co[-1] = dict(co[-1], spans=co[-1]['spans'] + sp2, x1=ln['x1'])
        elif co and abs(ln['gy'] - co[-1]['gy']) <= 2 and 'mk' not in ln and 'mk' not in co[-1] and 0 <= co[-1]['x0'] - ln['x1'] < 25:
            sp2 = [dict(x) for x in co[-1]['spans']]
            if co[-1]['x0'] - ln['x1'] > 1.5 and not sp2[0]['t'].startswith(' '): sp2[0]['t'] = ' ' + sp2[0]['t']
            co[-1] = dict(ln, spans=ln['spans'] + sp2, x1=co[-1]['x1'], gy=co[-1]['gy'])
        else:
            co.append(ln)
    lines = co
    items = []
    prev = None
    for ln in lines:
        sz = lsize(ln)
        pcs = line_pieces(ln, allow_bold)
        new = True
        if prev is not None and 'mk' not in ln:
            dy = ln['gy'] - prev['gy']
            cur = items[-1]
            if (0 < dy <= sz * 1.8 or (0 < dy <= sz * 2.6 and not TERMINAL.search(ltext(prev)))) and abs(sz - lsize(prev)) < 0.6:
                if cur['kind'] == 'li': new = not (ln['x0'] >= cur['tx'] - 3)
                else: new = abs(ln['x0'] - cur['tx']) > 20
            elif dy > 400 and not TERMINAL.search(ltext(prev)) and abs(sz - lsize(prev)) < 0.6:
                new = False       # paragraph continues on next page
        if new:
            if 'mk' in ln:
                items.append({'kind': 'li', 'mk': ln['mk'], 'mx': ln['mx'], 'tx': ln['x0'], 'p': pcs})
            else:
                items.append({'kind': 'p', 'tx': ln['x0'], 'p': pcs})
        else:
            join_pieces(items[-1]['p'], pcs)
        prev = ln
    if not items: return ''
    mxs = [it['mx'] for it in items if it['kind'] == 'li']
    base = min(mxs) if mxs else 0
    out = []
    prevkind = None
    stack_w = {}
    for it in items:
        txt = render(it['p'])
        if not txt: continue
        if it['kind'] == 'li':
            depth = 1 if (8 < it['mx'] - base < 40 and it['mk'] not in ('✓', '☐', '✗')) else 0
            mk = it['mk']
            if re.fullmatch(r'\d+\.|[a-z]\.', mk): m = mk + ' '
            elif mk == '•': m = '- '
            else: m = '- ' + mk + ' '
            if depth == 0: stack_w[0] = 3 if mk[0].isdigit() else 2
            ind = ' ' * (stack_w.get(0, 2) if depth else 0)
            sep = '\n' if prevkind == 'li' else ('\n\n' if out else '')
            out.append(sep + ind + m + txt)
        else:
            if re.match(r'^\d+\.\s', txt): txt = re.sub(r'^(\d+)\.', r'\1\\.', txt)
            if txt.startswith('#'): txt = '\\' + txt
            if txt.startswith('- ') or txt.startswith('+ '): txt = '\\' + txt
            out.append(('\n\n' if out else '') + txt)
        prevkind = it['kind']
    return ''.join(out).strip()

# ---------------------------------------------------------------- code
def code_from_lines(lines):
    grp = []
    for ln in sorted(lines, key=lambda l: (l['gy'], l['x0'])):
        if grp and abs(ln['gy'] - grp[-1][0]) <= 2.5: grp[-1][1].extend(ln['spans'])
        else: grp.append([ln['gy'], list(ln['spans'])])
    rows = []
    for gy, sp in grp:
        sp = sorted(sp, key=lambda z: z['x0'])
        num = None
        if sp and sp[0]['c'] == '64748b' and re.fullmatch(r'\s*\d+\s*', sp[0]['t']) and sp[0]['x0'] < 90:
            num = int(sp[0]['t']); sp = sp[1:]
        rows.append((gy, num, sp))
    allsp = [s for _, _, sp in rows for s in sp if len(s['t']) > 0]
    cws = [(s['x1'] - s['x0']) / len(s['t']) for s in allsp if len(s['t']) >= 3]
    cw = statistics.median(cws) if cws else 4.4
    base = min((s['x0'] for s in allsp), default=0)
    out = []
    for gy, num, sp in rows:
        line = ''
        for s in sorted(sp, key=lambda z: z['x0']):
            col = round((s['x0'] - base) / cw)
            if len(line) < col: line += ' ' * (col - len(line))
            elif line and not line.endswith(' ') and col > len(line) - 1 and not s['t'].startswith(' '):
                pass
            line += s['t']
        out.append((num, line.rstrip()))
    return out

def guess_lang(code):
    if re.search(r'^\s*(public|private|import java|record |class \w+ *\{)|System\.out|;\s*$', code, re.M) and re.search(r';\s*$', code, re.M):
        return 'java'
    if re.search(r'^\s*(def |import |from \w+ import|class \w+[:(]|async def |@\w+)', code, re.M) or re.search(r'^\s*\w+\s*=\s*', code, re.M) and 'def ' in code:
        return 'python'
    s = code.strip()
    if s.startswith('{') or s.startswith('['):
        try: json.loads(s); return 'json'
        except Exception: return 'json' if s.startswith('{') and '":' in s else 'text'
    if re.search(r'^\s*(pip|curl|npm|docker|kubectl|python|export|git) ', code, re.M): return 'bash'
    if re.search(r'^\s*(SELECT|CREATE|INSERT)\b', code, re.M | re.I): return 'sql'
    if re.search(r'^\s*(def |return |for .* in |if .*:$|print\()', code, re.M): return 'python'
    return 'text'

# ---------------------------------------------------------------- table
def table_rows(el):
    rows = []
    hdr = False
    for ri, r in enumerate(el['rows']):
        cells = []
        for c in r:
            ls = sorted(c['lines'], key=lambda l: (l['gy'], l['x0']))
            md = run_to_md(ls, allow_bold=False) if ls else ''
            cells.append(md.replace('\n\n', '<br>').replace('\n', '<br>'))
        if ri == 0:
            hdr = all(f == [0.07, 0.09, 0.15] for c in r for f in c['fills'])
        rows.append(cells)
    return hdr, rows

# ---------------------------------------------------------------- drills
def diff_of(meta):
    m = meta.upper()
    if 'ADVANCED' in m or 'HARD' in m: return 'advanced'
    if 'INTERMEDIATE' in m or 'MEDIUM' in m: return 'intermediate'
    return 'core'

def parse_drill(lines, src):
    lines = sorted(lines, key=lambda l: (l['gy'], l['x0']))
    lab = drill_label(lines[0])
    q_p = []
    badge = ''; meta = ''
    i = 0
    first = lines[0]
    q_p = line_pieces({'spans': first['spans'][1:]}, False)
    i = 1
    while i < len(lines):
        ln = lines[i]; t = ltext(ln)
        if re.fullmatch(r'P[0-3]', t): badge = t; i += 1; continue
        if t.startswith('·'):
            meta = re.sub(r'\s*·\s*', ' · ', t).strip(' ·'); meta = re.sub(r'\s+', ' ', meta); i += 1; break
        if lsize(ln) >= 10 and ln['spans'][0]['c'] == 'f8fafc':
            join_pieces(q_p, line_pieces(ln, False)); i += 1; continue
        break
    # rest: answer / follow-ups / traps / takeaway
    sec = 'a'; buckets = {'a': [], 'f': [], 't': [], 'k': []}
    fu_items = []
    for ln in lines[i:]:
        t = ltext(ln)
        s0 = ln['spans'][0]['t'].strip()
        if s0 in ('FOLLOW-UP', 'FOLLOW-UPS'):
            sec = 'f'
            rest = ln['spans'][1:]
            if rest:
                nl = dict(ln, spans=rest, x0=rest[0]['x0']); nl.pop('mk', None)
                fu_items.append([nl])
            else:
                fu_items.append([])
            continue
        if s0 == 'TRAPS': sec = 't'; continue
        if s0 == 'TAKEAWAY':
            sec = 'k'; rest = ln['spans'][1:]
            if rest: buckets['k'].append(dict(ln, spans=rest, x0=rest[0]['x0']))
            continue
        if sec == 'f':
            if 'mk' in ln and fu_items and fu_items[-1]:
                fu_items.append([ln])
            elif fu_items:
                fu_items[-1].append(ln)
            continue
        buckets[sec].append(ln)
    a = run_to_md(buckets['a'])
    fups = []
    for grp in fu_items:
        if not grp: continue
        g = [dict(x) for x in grp]
        for x in g: x.pop('mk', None)
        fups.append(run_to_md(g).replace('\n\n', ' '))
    if buckets['t']:
        a += '\n\n**Traps**\n\n' + run_to_md(buckets['t'])
    if buckets['k']:
        a += '\n\n**Takeaway:** ' + run_to_md(buckets['k']).replace('\n\n', ' ')
    q = render(q_p, plain_bold=True)
    tag = ' · '.join(x for x in (badge, meta) if x)
    qid = 'q-' + lab.lower().replace('.', '-')
    return {'id': qid, 'label': lab, 'q': q, 'a': a.strip(), 'followUps': fups, 'difficulty': diff_of(meta),
            'tag': f'{lab} · {tag}' if tag else lab, 'sources': [f'pdf:AI-Guide#{lab}'], 'origin': 'source'}

# ---------------------------------------------------------------- unit builder
LABEL_VARIANT = {'5eead4': 'note', 'fca5a5': 'warn', 'fbbf24': 'warn', 'fdba74': 'warn', '93c5fd': 'interview', '0f766e': 'note', '94a3b8': 'note'}
def label_variant(ln):
    t = ltext(ln)
    if 'ANALOGY' in t or 'EXAMPLE' in t: return 'tip'
    if 'INTERVIEW' in t or 'SAY THIS' in t or 'ANSWER' in t: return 'interview'
    v = LABEL_VARIANT.get(ln['spans'][0]['c'], 'note')
    return 'note' if v == 'interview' else v

def flow_card(el):
    ls = el['lines']
    t0 = ls[0]
    if lsize(t0) in (7.6, 7.7, 7.9, 8.1, 9.0) and t0['spans'][0]['c'] == 'f8fafc' and len(ls) >= 1 and not is_label(t0):
        # title = consecutive lines of same style
        j = 1
        tp = line_pieces(t0, False)
        while j < len(ls) and lsize(ls[j]) == lsize(t0) and ls[j]['spans'][0]['c'] == 'f8fafc' and ls[j]['gy'] - ls[j-1]['gy'] < lsize(t0) * 1.8:
            join_pieces(tp, line_pieces(ls[j], False)); j += 1
        return {'title': render(tp), 'md': run_to_md(ls[j:])}
    return None

def is_divider(pn):
    return any(e['k'] == 'line' and e['spans'][0]['f'].startswith('Georgia') and e['spans'][0]['s'] >= 60 for e in PAGES[pn - 1])

def build_unit(u):
    global U0
    U0 = u
    pre = []
    while u['from'] < u['to'] and is_divider(u['from']):
        sub = dict(u, to=u['from']); sub.pop('_title', None)
        b, _ = build_unit_core(sub)
        pre.append({'type': 'expandable', 'title': 'Part overview: ' + sub.get('_title', ''), 'blocks': b, 'sources': [f"pdf:AI-Guide#p{u['from']}"]})
        u = dict(u, **{'from': u['from'] + 1})
    blocks, qs = build_unit_core(u)
    U0.update({k: v for k, v in u.items() if k.startswith('_')})
    return pre + blocks, qs, u.get('_title')

def build_unit_core(u):
    src = u['src']
    els = []
    for pn in range(u['from'], u['to'] + 1):
        for e in PAGES[pn - 1]:
            e = json.loads(json.dumps(e))
            e['page'] = pn
            def gy(l): l['gy'] = pn * 1000 + l['y0']
            if e['k'] == 'line': gy(e)
            elif e['k'] == 'card': [gy(l) for l in e['lines']]
            else: [gy(l) for r in e['rows'] for c in r for l in c['lines']]
            e['gy0'] = pn * 1000 + e['y0']
            els.append(e)
    # merge page-split cards (drill / code) and tables
    merged = []
    for e in els:
        if merged:
            p = merged[-1]
            if e['k'] == 'card' and p['k'] == 'card' and e['page'] == p['page'] + 1 and e['y0'] <= 75 and p['rect'][3] >= 760:
                l0 = sorted(e['lines'], key=lambda l: l['gy'])[0]
                if not drill_label(l0) and (not is_label(l0) or ltext(l0) in ('FOLLOW-UP', 'FOLLOW-UPS', 'TRAPS', 'TAKEAWAY')):
                    p['lines'] += e['lines']; p['absorb'] = e['lines'][-1]; continue
            if p['k'] == 'card' and p['lines'] and drill_label(sorted(p['lines'], key=lambda l: l['gy'])[0]) and e['k'] == 'line':
                last = p.get('absorb')
                t0 = e['spans'][0]['t'].strip()
                if (last is None and e['page'] == p['page'] + 1 and e['y0'] <= 80 and p['rect'][3] >= 760) or \
                   (last is not None and 0 < e['gy'] - last['gy'] <= 20 and e['spans'][0]['s'] <= 10.4):
                    if last is not None or t0 in ('FOLLOW-UP', 'FOLLOW-UPS', 'TRAPS', 'TAKEAWAY') or e['spans'][0]['s'] in (10.4, 8.5):
                        p['lines'].append(e); p['absorb'] = e; continue
            if e['k'] == 'table' and p['k'] == 'table' and e['page'] == p['page'] + 1 and len(e['rows'][0]) == len(p['rows'][0]):
                h1 = [' '.join(ltext(l) for l in c['lines']) for c in p['rows'][0]]
                h2 = [' '.join(ltext(l) for l in c['lines']) for c in e['rows'][0]]
                p['rows'] += e['rows'][1:] if h1 == h2 else e['rows']; continue
        merged.append(e)
    els = merged

    blocks, questions = [], []
    n_g20 = sum(1 for e in els if e['k'] == 'line' and e['spans'][0]['f'].startswith('Georgia') and e['spans'][0]['s'] == 20.0)
    title_seen = [False]
    run = []
    callout = [None]   # free-label callout being collected
    flows = []

    def flush_run():
        if run:
            md = run_to_md(run)
            if md: blocks.append({'type': 'markdown', 'md': md})
            run.clear()
    def flush_callout():
        c = callout[0]
        if c:
            md = run_to_md(c['lines'])
            blocks.append({'type': 'callout', 'variant': c['v'], 'title': despace(c['title']), 'md': md})
            callout[0] = None
    def flush_flows():
        if not flows: return
        rows = []
        for f in flows:
            if rows and abs(f['y'] - rows[-1][0]['y']) <= 4: rows[-1].append(f)
            else: rows.append([f])
        steps = []
        def flush_steps():
            if steps:
                blocks.append({'type': 'steps', 'items': [{'title': s['title'], 'md': s['md']} for s in steps]}); steps.clear()
        for r in rows:
            if len(r) >= 2:
                flush_steps()
                for k in range(0, len(r), 4):
                    blocks.append({'type': 'compare', 'items': [{'label': s['title'], 'md': s['md']} for s in r[k:k + 4]]})
            else:
                steps.append(r[0])
        flush_steps()
        flows.clear()
    def flush_all():
        flush_run(); flush_callout(); flush_flows()

    code_acc = []   # raw code lines
    def flush_code():
        if code_acc:
            code = '\n'.join(l for _, l in code_from_lines(code_acc)).strip('\n')
            blocks.append({'type': 'code', 'lang': guess_lang(code), 'code': code})
            code_acc.clear()

    i = 0
    while i < len(els):
        e = els[i]
        if e['k'] == 'line':
            ln = e; s0 = ln['spans'][0]; t = ltext(ln)
            if re.fullmatch(r'[→↓⇄]+', t): i += 1; continue
            if s0['f'].startswith('Georgia') and s0['s'] >= 60: i += 1; continue
            if despace(t) != t:
                ln = dict(ln, spans=[dict(s0, t=despace(t))]); e = ln; s0 = ln['spans'][0]; t = ltext(ln)
            if is_code_line(ln) and not (lsize(ln) > 7.5):
                flush_run(); flush_callout(); flush_flows()
                code_acc.append(ln); i += 1; continue
            flush_code()
            # headings
            gfont = s0['f'].startswith('Georgia')
            if gfont and s0['s'] >= 18 and s0['s'] < 60:
                # gather wrapped title lines
                tl = [ln]; j = i + 1
                while j < len(els) and els[j]['k'] == 'line' and els[j]['spans'][0]['f'] == s0['f'] and els[j]['spans'][0]['s'] == s0['s'] and els[j]['gy0'] - tl[-1]['gy0'] < s0['s'] * 1.6:
                    tl.append(els[j]); j += 1
                txt = ' '.join(ltext(x) for x in tl)
                flush_all()
                if not title_seen[0] and s0['s'] in (20.0, 30.0, 26.0):
                    title_seen[0] = True; u['_title'] = txt
                elif s0['s'] in (20.0, 26.0, 30.0) and not u.get('g20body'):
                    blocks.append({'type': 'heading', 'level': 2, 'text': txt, 'id': slugify(txt)})
                else:
                    blocks.append({'type': 'markdown', 'md': '> ' + esc(txt)})
                i = j; continue
            if s0['s'] == 12.2 or (s0['s'] == 9.8 and is_bold(s0)) or (s0['s'] == 14.0 and gfont is False):
                tl = [ln]; j = i + 1
                while j < len(els) and els[j]['k'] == 'line' and els[j]['spans'][0]['s'] == s0['s'] and els[j]['gy0'] - tl[-1]['gy0'] < s0['s'] * 1.6 and not re.match(r'^\d+\.', ltext(els[j])):
                    tl.append(els[j]); j += 1
                txt = ' '.join(ltext(x) for x in tl)
                flush_all()
                lvl = 3 if (s0['s'] == 9.8 or (s0['s'] == 12.2 and n_g20 > 1)) else 2
                blocks.append({'type': 'heading', 'level': lvl, 'text': txt, 'id': slugify(txt)})
                i = j; continue
            if gfont and 'Italic' in s0['f']:      # pull quote
                tl = [ln]; j = i + 1
                while j < len(els) and els[j]['k'] == 'line' and 'Italic' in els[j]['spans'][0]['f'] and els[j]['spans'][0]['f'].startswith('Georgia'):
                    tl.append(els[j]); j += 1
                flush_all()
                pcs = []
                for x in tl: join_pieces(pcs, line_pieces(x, False))
                blocks.append({'type': 'markdown', 'md': '> ' + render(pcs)})
                i = j; continue
            if is_label(ln) and not drill_label(ln):
                flush_all()
                callout[0] = {'v': label_variant(ln), 'title': t.title() if False else t, 'lines': [], 'gy': ln['gy']}
                i += 1; continue
            if callout[0] is not None:
                c = callout[0]
                last = c['lines'][-1]['gy'] if c['lines'] else c['gy']
                if ln['gy'] - last <= 40 and lsize(ln) <= 9.6:
                    c['lines'].append(ln); i += 1; continue
                flush_callout()
            flush_flows()
            run.append(ln); i += 1; continue
        # non-line elements
        flush_run(); flush_callout()
        if e['k'] == 'table':
            flush_code(); flush_flows()
            hdr, rows = table_rows(e)
            if rows and len(rows[0]) and not any(rows[0]): rows = rows[1:]
            if hdr or True:
                blocks.append({'type': 'table', 'headers': rows[0], 'rows': rows[1:]})
            i += 1; continue
        if e['k'] == 'card':
            ls = sorted(e['lines'], key=lambda l: (l['gy'], l['x0']))
            if any(l['spans'][0]['f'].startswith('Georgia') and l['spans'][0]['s'] >= 18 for l in ls):
                flush_code(); flush_flows()
                kick = []; intro = []
                for l in ls:
                    t = ltext(l); f0 = l['spans'][0]
                    if f0['f'].startswith('Georgia'):
                        if not title_seen[0]: title_seen[0] = True; u['_title'] = (u.get('_title', '') + ' ' + t).strip() if u.get('_tl') == l['gy'] - 23 else t
                        else: u['_title'] = (u['_title'] + ' ' + t)
                        u['_tl'] = l['gy']
                    elif f0['s'] <= 8: kick.append(despace(t))
                    else: intro.append(l)
                for k in kick:
                    m = re.search(r'(\d+) MIN', k)
                    if m: u['_min'] = int(m.group(1))
                    if re.fullmatch(r'P\d', k): u['_prio'] = k
                md = '*' + ' '.join(kick) + '*'
                if intro: md += '\n\n' + run_to_md(intro)
                blocks.append({'type': 'markdown', 'md': md})
                i += 1; continue
            if drill_label(ls[0]):
                flush_code(); flush_flows()
                questions.append(parse_drill(ls, src)); i += 1; continue
            if any(is_code_line(l) for l in ls):
                flush_flows()
                pre = [l for l in ls if not is_code_line(l)]
                codel = [l for l in ls if is_code_line(l)]
                nums = code_from_lines(codel)
                prevn = code_from_lines(code_acc) if code_acc else []
                if prevn and nums and nums[0][0] is not None and prevn[-1][0] is not None and nums[0][0] == prevn[-1][0] + 1:
                    code_acc.extend(codel)
                else:
                    flush_code()
                    if pre: blocks.append({'type': 'markdown', 'md': run_to_md(pre)})
                    code_acc.extend(codel)
                i += 1; continue
            flush_code()
            fc = flow_card(e)
            if fc:
                fc['y'] = e['gy0']; flows.append(fc); i += 1; continue
            flush_flows()
            if is_label(ls[0]):
                j = 1
                while j < len(ls) and is_label(ls[j]) and ls[j]['gy'] - ls[j - 1]['gy'] < 14: j += 1
                ttl = ' '.join(ltext(x) for x in ls[:j])
                blocks.append({'type': 'callout', 'variant': label_variant(ls[0]), 'title': ttl, 'md': run_to_md(ls[j:])})
            else:
                blocks.append({'type': 'callout', 'variant': 'note', 'md': run_to_md(ls)})
            i += 1; continue
        i += 1
    flush_all(); flush_code()
    for b in blocks:
        b.setdefault('sources', [src])
    return blocks, questions

def despace(t):
    toks = t.split(' ')
    if len(toks) > 4 and sum(len(x) <= 2 for x in toks) / len(toks) > 0.7:
        t = t.replace(' ', '')
        t = re.sub(r'([A-Z])(\d)', r'\1 \2', t); t = re.sub(r'\s*·\s*', ' · ', t).strip()
        for a, b in (('STARTHERE', 'START HERE'), ('INTERVIEWPREPARATION', 'INTERVIEW PREPARATION'), ('EDITION', 'EDITION '), ('BEGINNER-FIRST', 'BEGINNER-FIRST'),
                     ('AFTERTHEBOOK', 'AFTER THE BOOK'), ('ONEMODELCALL', 'ONE MODEL CALL'), ('MAKINGTHEMODELUSEYOURDATA', 'MAKING THE MODEL USE YOUR DATA'),
                     ('LETTINGTHEMODELACT', 'LETTING THE MODEL ACT'), ('MAKINGITRELIABLE', 'MAKING IT RELIABLE'), ('APPLIEDJUDGMENT', 'APPLIED JUDGMENT'),
                     ('FDE,DESIGNANDBEHAVIOUR', 'FDE, DESIGN AND BEHAVIOUR'), ('INTERVIEWEXECUTION', 'INTERVIEW EXECUTION'), ('ADVANCEDTOPICS', 'ADVANCED TOPICS')):
            t = t.replace(a, b)
        t = t.replace('EDITION  ', 'EDITION ').strip()
    return t

def slugify(t):
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')[:60]

import os
os.makedirs(OUTD, exist_ok=True)
for u in UNITS:
    blocks, qs, title = build_unit(u); u = U0
    json.dump({'title': title, 'min': u.get('_min'), 'prio': u.get('_prio'), 'learn': blocks, 'questions': qs}, open(f"{OUTD}/{u['slug']}.json", 'w'), ensure_ascii=False, indent=1)
    print(u['slug'], len(blocks), 'blocks', len(qs), 'qs')
