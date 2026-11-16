import json, os, re
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
def kebab(s, n=60):
    s = s.lower().replace("'", '').replace('’', '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:n].rstrip('-')
def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f: json.dump(obj, f, indent=2, ensure_ascii=False); f.write('\n')
def write_topic(subject, topic): save_json(f'{ROOT}/src/content/topics/{subject}/{topic["slug"]}.json', topic)
def write_ledger(slug, led): save_json(f'{ROOT}/content/_audit/ledger/{slug}.json', led)
def write_frag(slug, name, text, clear=False):
    d = f'{ROOT}/content/_audit/fragments/{slug}'
    os.makedirs(d, exist_ok=True)
    if clear:
        for f in os.listdir(d): os.remove(os.path.join(d, f))
    open(f'{d}/{name}', 'w').write(text.rstrip() + '\n')
def words(s): return len(re.sub(r'[*_`#>|~]', ' ', s).split())

STOP = set('a an the and or of to in on for is it its i we my our be was were that this with as at by from not no but so they he she you your me them his her what when then than into out up'.split())
def ngrams(tokens, n): return [' '.join(tokens[i:i + n]) for i in range(len(tokens) - n + 1)]
def cue_keywords(answer, phrases, maxk=5):
    """for each phrase, longest word n-gram (>=2 words, not all stopwords) that occurs verbatim in answer."""
    out = []
    for ph in phrases:
        tk = re.findall(r"[\w][\w'’.,%+/-]*[\w%]|\w", ph)
        best = None
        for n in range(min(6, len(tk)), 1, -1):
            for g in ngrams(tk, n):
                if all(w.lower() in STOP for w in g.split()) or not any(len(w) >= 5 and w.lower() not in STOP for w in g.split()): continue
                if g.split()[0].lower() in STOP or g.split()[-1].lower() in STOP: continue
                if re.search(r'(?<![\w])' + re.escape(g) + r'(?![\w])', answer):
                    best = g; break
            if best: break
        if not best:  # single distinctive token (number or capitalised term)
            for w in tk:
                if (re.search(r'\d', w) or re.search(r'[a-z][A-Z]|[A-Z]{2}', w)) and re.search(r'(?<![\w])' + re.escape(w) + r'(?![\w])', answer):
                    best = w; break
        if best and best not in out and not any(best in o or o in best for o in out): out.append(best)
        if len(out) >= maxk: break
    return out
def short_hook(h, n=12):
    w = h.split()
    if len(w) <= n: return h.rstrip('.')
    parts = [p.strip() for p in re.split(r'→', h)]
    if len(parts) > 1:
        acc = []
        for p in parts:
            cand = ' → '.join(acc + [p])
            if len(cand.split()) <= n: acc.append(p)
            else: break
        if acc: return ' → '.join(acc).rstrip('.')
    return ' '.join(w[:n]).rstrip('.,;') + '…'

def table_from_cells(cells):
    """cells: list of paras (kind cell) with x,y,md -> (headers, rows)"""
    xs = sorted(set(round(c['x']) for c in cells))
    cols = []
    for x in xs:
        if not cols or x - cols[-1] > 20: cols.append(x)
    ci = lambda x: max(i for i, c in enumerate(cols) if round(x) >= c - 20)
    rows = []
    for c in sorted(cells, key=lambda c: (c['p'], c['y'], c['x'])):
        if rows and c['p'] == rows[-1]['p'] and c['y'] - rows[-1]['maxy'] < 16:
            r = rows[-1]
        else:
            r = {'p': c['p'], 'maxy': c['y'], 'cells': [''] * len(cols)}; rows.append(r)
        i = ci(c['x']); from styled import join as _j; r['cells'][i] = _j(r['cells'][i], c['md']).strip(); r['maxy'] = max(r['maxy'], c['y'])
    from styled import fix_md
    data = [[fix_md(x).replace('|', '\\|') for x in r['cells']] for r in rows]
    hdr = [h.replace('**', '') for h in data[0]]
    return hdr, data[1:]

def paras_to_blocks(paras, src, hlevel=2, sub_level=None):
    """generic: sub/part -> heading, text -> markdown, bullets -> list, cells -> table"""
    blocks = []; i = 0
    def mdb(t): return {'type': 'markdown', 'md': t, 'sources': [src]}
    while i < len(paras):
        p = paras[i]
        if p['kind'] in ('sub', 'part', 'h3'):
            t = p['md'].replace('**', '').strip()
            lvl = 3 if p['kind'] == 'h3' else hlevel
            blocks.append({'type': 'heading', 'level': lvl, 'text': t, 'id': kebab(t), 'sources': [src]}); i += 1
        elif p['kind'] == 'bullet':
            items = []
            while i < len(paras) and paras[i]['kind'] == 'bullet': items.append('- ' + paras[i]['md']); i += 1
            if blocks and blocks[-1]['type'] == 'markdown' and blocks[-1]['md'].rstrip().endswith(':'):
                blocks[-1]['md'] += '\n\n' + '\n'.join(items)
            else: blocks.append(mdb('\n'.join(items)))
        elif p['kind'] == 'num':
            items = []
            while i < len(paras) and paras[i]['kind'] == 'num': items.append(f"{paras[i]['num']}. " + paras[i]['md']); i += 1
            blocks.append(mdb('\n'.join(items)))
        elif p['kind'] == 'quote':
            q = []
            while i < len(paras) and paras[i]['kind'] == 'quote': q.append('> ' + paras[i]['md']); i += 1
            blocks.append(mdb('\n>\n'.join(q)))
        elif p['kind'] == 'code':
            blocks.append({'type': 'code', 'lang': 'text', 'code': p['codetext'], 'sources': [src]}); i += 1
        elif p['kind'] == 'cell':
            cells = []
            while i < len(paras) and paras[i]['kind'] == 'cell': cells.append(paras[i]); i += 1
            h, rows = table_from_cells(cells)
            blocks.append({'type': 'table', 'headers': h, 'rows': rows, 'sources': [src]})
        else:
            blocks.append(mdb(p['md'])); i += 1
    return blocks
