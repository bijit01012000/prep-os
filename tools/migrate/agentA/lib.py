import json, re, os, textwrap
A = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
_cache = {}

def lines(name):
    if name not in _cache:
        p = f'{A}/pdf/{name}.clean'
        if not os.path.exists(p): p = f'{A}/pdf/{name}.txt'
        _cache[name] = open(p, encoding='utf-8').read().split('\n')
    return _cache[name]

LIST_RE = re.compile(r'^(\d+[.)]|[-•●▪◦]|[a-z]\))\s+')

def para(name, a, b, drop=()):
    """Reflow PDF lines a..b (1-based inclusive) into markdown paragraphs, verbatim words."""
    L = lines(name)[a - 1:b]
    out, cur = [], ''
    def flush():
        nonlocal cur
        if cur.strip(): out.append(cur.strip())
        cur = ''
    for raw in L:
        s = raw.strip()
        if any(d in s for d in drop): continue
        if not s:
            flush(); continue
        if LIST_RE.match(s):
            flush(); cur = s; continue
        if cur.endswith('-') and not cur.endswith(' -') and s[:1].islower():
            cur = cur + s
        else:
            cur = (cur + ' ' + s) if cur else s
    flush()
    # join consecutive list items with single newline
    res = []
    for p in out:
        if res and LIST_RE.match(p) and LIST_RE.match(res[-1].split('\n')[-1]):
            res[-1] += '\n' + p
        else:
            res.append(p)
    return '\n\n'.join(res)

def code(name, a, b, undouble=True):
    L = lines(name)[a - 1:b]
    while L and not L[0].strip(): L = L[1:]
    while L and not L[-1].strip(): L = L[:-1]
    if undouble:
        # PDF artefact: blank line after every code line
        nonblank = [i for i, l in enumerate(L) if l.strip()]
        blanks = len(L) - len(nonblank)
        if blanks >= len(nonblank) - 1 and len(nonblank) > 2:
            L2 = []
            i = 0
            while i < len(L):
                L2.append(L[i])
                if i + 1 < len(L) and not L[i + 1].strip():
                    # count run of blanks
                    j = i + 1
                    while j < len(L) and not L[j].strip(): j += 1
                    run = j - i - 1
                    if run >= 3: L2.append('')  # real blank line survives as one
                    i = j; continue
                i += 1
            L = L2
    return textwrap.dedent('\n'.join(L)).rstrip()

def words(s):
    return len(re.findall(r"[A-Za-z0-9_]+", s or ''))

def block_words(b):
    n = 0
    if isinstance(b, dict):
        for k, v in b.items():
            if k in ('type', 'lang', 'variant', 'id', 'sources', 'origin', 'component', 'level', '_kind'): continue
            n += block_words(v)
    elif isinstance(b, list):
        for x in b: n += block_words(x)
    elif isinstance(b, str):
        n += words(b)
    return n

def site_blocks(page):
    d = json.load(open(f'{A}/blocks/{page}.json'))
    return d['blocks']

def S(b, *srcs):
    b = dict(b); b['sources'] = list(srcs); return b

def H(text, id, level=2, origin=None, sources=None):
    b = {'type': 'heading', 'level': level, 'text': text, 'id': id}
    if origin: b['origin'] = origin
    if sources: b['sources'] = sources
    return b

def md(text, sources=None, origin=None):
    b = {'type': 'markdown', 'md': text}
    if sources: b['sources'] = sources
    if origin: b['origin'] = origin
    return b

def authored(b):
    b = dict(b); b['origin'] = 'authored'; return b

def save(subject, slug, topic, ledger, fragments):
    tp = f'{ROOT}/src/content/topics/{subject}/{slug}.json'
    os.makedirs(os.path.dirname(tp), exist_ok=True)
    json.dump(topic, open(tp, 'w'), indent=2, ensure_ascii=False)
    lp = f'{ROOT}/content/_audit/ledger/{slug}.json'
    os.makedirs(os.path.dirname(lp), exist_ok=True)
    json.dump(ledger, open(lp, 'w'), indent=2, ensure_ascii=False)
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    os.makedirs(fd, exist_ok=True)
    for fn, txt in fragments.items():
        open(f'{fd}/{fn}', 'w').write(txt)
    json.loads(open(tp).read()); json.loads(open(lp).read())
    print('saved', tp, lp, 'fragments', len(fragments))

def site_text(page):
    """Plain article text of a fetched site page (for fragments + word counts)."""
    import html2blocks as hb
    p = hb.B(); p.feed(open(f'{A}/html/{page}.html', encoding='utf-8').read())
    art = hb.find(p.root, lambda n: n.tag == 'article') or hb.find(p.root, lambda n: n.tag == 'main')
    t = hb.text(art)
    return re.sub(r'\n\s*\n+', '\n\n', t).strip()

def strip_internal(blocks):
    out = []
    for b in blocks:
        b = {k: v for k, v in b.items() if not k.startswith('_')}
        if b.get('type') == 'expandable': b['blocks'] = strip_internal(b['blocks'])
        out.append(b)
    return out

def page(name, line):
    L = lines(name)[:line]
    return 1 + sum(l.count('\f') for l in L)

def QA(name, qs, qe, ae, drop=()):
    q = para(name, qs, qe)
    q = re.sub(r'^\s*(Q\s*)?\d+[.):]\s*', '', q).replace('\n', ' ').strip()
    a = para(name, qe + 1, ae, drop=drop)
    return q, a

def fix_lld(s):
    s = re.sub(r'\s+([,.;:)])', r'\1', s)
    s = s.replace('BAS IC', 'BASIC')
    return s
