"""M2: site DSA + HLD pages -> topic JSON + ledger + fragment (1:1). Derived from site-v2/build_v2.py.
Usage: python3 -I build_m2.py [all | dsa | hld | <slug> ...]"""
import sys, json, re, os, shutil, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import html2blocks as hb
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
CACHE = '/private/tmp/claude-501/-Users-bijitsahu-Desktop-AAA-Final-preparation-site/71652bcb-9295-4e83-a0ca-9a698f7598f0/scratchpad/site-cache'
BASE = 'https://bijit01012000.github.io/java-full-course-notes/'
SKIPCLS = ('pager', 'doc-actions', 'kicker', 'readmeta', 'qa-tools', 'page-nav')
BLOCKTAGS = {'p','li','h1','h2','h3','h4','tr','td','th','dt','dd','summary','div','blockquote','pre','ul','ol','table','section','details','span','figcaption'}

def words(s): return len(re.findall(r'[A-Za-z0-9_]+', s or ''))
def bwords(b):
    if isinstance(b, dict):
        if b.get('type') == 'interactive': return 0
        return sum(bwords(v) for k, v in b.items() if k not in ('type','lang','variant','id','sources','origin','component','level'))
    if isinstance(b, list): return sum(bwords(x) for x in b)
    return words(b) if isinstance(b, str) else 0

def ftext(n, out):
    if isinstance(n, str): out.append(n); return
    if n.tag in ('script','style','nav','footer','button','svg'): return
    if any(c in n.cls() for c in SKIPCLS): return
    if n.tag == 'span' and ('flow-arrow' in n.cls() or n.cls() in ('n', 'sec-no')): return
    if n.tag == 'pre': out.append('\n' + hb.text(n) + '\n'); return
    br = n.tag in BLOCKTAGS and not (n.tag == 'span' and 'flow-step' not in n.cls())
    if br: out.append('\n')
    for c in n.children: ftext(c, out)
    if br: out.append('\n')

def clean_text(parts):
    t = ''.join(parts)
    t = re.sub(r'[ \t]+\n', '\n', t); t = re.sub(r'\n\s*\n+', '\n\n', t)
    return t.strip() + '\n'

def fix(b, src):
    b = {k: v for k, v in b.items() if not k.startswith('_')}
    if 'md' in b: b['md'] = b['md'].replace('****', '**')
    if b['type'] == 'expandable': b['blocks'] = [fix(x, src) for x in b['blocks']]
    if b['type'] == 'steps':
        for it in b['items']:
            if not it.get('md'): it.pop('md', None)
    if b['type'] == 'callout' and 'title' in b:
        b = {'type': 'callout', 'variant': b['variant'], 'title': b['title'], **{k: v for k, v in b.items() if k not in ('type', 'variant', 'title')}}
    b['sources'] = [src]
    return b

def post(blocks, src):
    out = []
    for b in blocks:
        if b['type'] == '_qa':
            for q in b['items']:
                out.append({'type': 'expandable', 'title': q['q'], 'blocks': [fix(x, src) for x in q['answerBlocks']], 'sources': [src]})
        elif b['type'] == 'markdown' and not b['md'].strip(): continue
        else: out.append(fix(b, src))
    return out

def codes_of(container):
    res = []
    def walk(n):
        if isinstance(n, str): return
        if n.tag == 'pre': res.append(hb.text(n)); return
        for c in n.children: walk(c)
    walk(container); return res
ws = lambda s: re.sub(r'\s+', '', s)

# ---------- code re-indentation (DSA pages squash indentation to one space) ----------
def reindent(code):
    out, depth, cont = [], 0, 0
    in_block_comment = False
    for raw in code.split('\n'):
        line = raw.strip()
        if not line: out.append(''); continue
        # strip strings/chars/comments for brace counting
        s = re.sub(r'"(\\.|[^"\\])*"', '""', line); s = re.sub(r"'(\\.|[^'\\])*'", "''", s)
        if in_block_comment:
            if '*/' in s: in_block_comment = False; s = s.split('*/', 1)[1]
            else: s = ''
        s = re.sub(r'/\*.*?\*/', '', s)
        if '/*' in s: s = s.split('/*', 1)[0]; in_block_comment = True
        s = s.split('//', 1)[0]
        lead = len(re.match(r'^[})\]]*', s).group(0).replace(')', '').replace(']', ''))
        d = max(depth - lead, 0) + (0 if s.startswith('{') else cont)
        star = line.startswith('*') and not line.startswith('*/') or line.startswith('*/')
        out.append('    ' * d + (' ' if star else '') + line)
        depth = max(depth + s.count('{') - s.count('}'), 0)
        st = s.rstrip()
        header = bool(re.match(r'^(\}\s*)?(for|while|if|else if|else)\b', st)) and not st.endswith(('{', ';', '}')) and st.count('(') == st.count(')')
        cont = cont + 1 if header else 0
    return '\n'.join(out)

PRUNE = ('toolbar', 'page-head', 'page-foot', 'index-search', 'tarrow', 'arrow', 'src')
HEADS = ('index-head', 'group-head', 'section-head', 'chapter-head', 'topic-head')
def prune(n):
    if isinstance(n, str): return
    n.children = [c for c in n.children if isinstance(c, str) or not (any(x in c.cls().split() for x in PRUNE) or c.tag in ('script', 'style', 'input'))]
    if any(x in n.cls().split() for x in HEADS): n.children = [c for c in n.children if isinstance(c, str) or c.tag != 'span']
    for c in n.children: prune(c)
def parse(page):
    p = hb.B(); p.feed(open(f'{CACHE}/{page}', encoding='utf-8').read())
    arts = list(hb.iter_tag(p.root, 'article'))
    art = hb.find(p.root, lambda n: n.tag == 'main') or (arts[0] if len(arts) == 1 else None)
    h1 = hb.find(p.root, lambda n: n.tag == 'h1')
    if art is None:  # index / print-style pages: body content, header reduced to its dek line
        body = hb.find(p.root, lambda n: n.tag == 'body')
        wrap = hb.find(body, lambda n: n.tag == 'div' and n.cls() == 'wrap') or body
        art = hb.Node('div', [])
        for c in wrap.children:
            if not isinstance(c, str) and c.tag == 'header':
                dek = hb.find(c, lambda n: n.tag == 'p' and 'dek' in n.cls())
                if dek is not None: art.children.append(dek)
            else: art.children.append(c)
    prune(art)
    return art, re.sub(r'\s+', ' ', hb.text(h1)).strip() if h1 else None

def insert_after_section(blocks, heading_id, ib):
    i = next(i for i, b in enumerate(blocks) if b['type'] == 'heading' and b['id'] == heading_id)
    j = next((k for k in range(i + 1, len(blocks)) if blocks[k]['type'] == 'heading' and blocks[k]['level'] <= blocks[i]['level']), len(blocks))
    blocks.insert(j, ib); return j

# ---------- revise (derived only from the page) ----------
def strip_md(s): return re.sub(r'\s+', ' ', s).strip()
def first_sentence(s, maxlen=170):
    s = strip_md(s)
    m = re.search(r'(?<!e\.g)(?<!i\.e)(?<!vs)\.(\s|$)(?=[A-Z`*\d(]|$)', s)
    if m and m.end() > 25: s = s[:m.start() + 1]
    if len(s) > maxlen:
        cut = s[:maxlen]; cut = cut[:cut.rfind(' ')] if ' ' in cut else cut
        s = cut.rstrip(',;:—- ') + ' …'
    if s.count('`') % 2: s = s.replace('`', '')
    if s.count('**') % 2: s = s.replace('**', '')
    return s
def md_items(md):
    """List items of a markdown list block, else paragraphs."""
    lines = [l for l in md.split('\n') if l.strip()]
    if lines and all(re.match(r'^\s*(-|\d+\.)\s', l) for l in lines):
        return [re.sub(r'^\s*(-|\d+\.)\s+', '', l) for l in lines if not l.startswith('  ')]
    return [md]
def sections(blocks):
    secs, cur = [], None
    for b in blocks:
        if b['type'] == 'heading' and b['level'] == 2:
            cur = {'h': b['text'], 'id': b['id'], 'blocks': []}; secs.append(cur)
        elif cur is not None: cur['blocks'].append(b)
    return secs
def first_point(blocks):
    for b in blocks:
        if b['type'] == 'markdown':
            it = md_items(b['md'])
            if it and len(strip_md(it[0])) > 20: return it[0]
        if b['type'] == 'callout' and b.get('md'): return md_items(b['md'])[0]
    return None
SKIP_H = re.compile(r'^(Traps|Trade-offs to say out loud|Interview questions|Follow-ups.*|Optimisation.*|Key entities|API design)$', re.I)

def index_bullets(blocks):
    """Index / overview pages: one bullet per section listing the item names it contains."""
    out = []
    for s in sections(blocks) or [{'h': '', 'blocks': blocks}]:
        names = []
        for b in s['blocks']:
            if b['type'] == 'markdown':
                for it in md_items(b['md']):
                    m = re.search(r'\*\*(.+?)\*\*', it)
                    names.append(m.group(1) if m else first_sentence(re.sub(r'\[(.+?)\]\(.*?\)', r'\1', it), 40))
            if b['type'] == 'table' and b['rows']:
                names += [strip_md(r[1] if len(r) > 1 else r[0]) for r in b['rows']]
        names = [re.sub(r'\[(.+?)\]\(.*?\)', r'\1', n) for n in names if n and not re.match(r'^\d+ (videos?|topics?|questions?)$', n)]
        if not names: continue
        head = f"**{strip_md(s['h'])}** — " if s['h'] else ''
        out.append(head + ', '.join(names[:8]) + (f' (+{len(names) - 8} more)' if len(names) > 8 else ''))
    return out[:20]

def revise_hld(blocks, one_liner, is_index=False):
    secs = sections(blocks)
    must, traps, compare, cue = [], [], [], None
    take = next((s for s in secs if re.match(r'(Key takeaways|What to remember)$', s['h'], re.I)), None)
    fu = next((s for s in secs if s['h'].startswith('Follow-ups')), None)
    if take:
        for b in take['blocks']:
            if b['type'] == 'markdown': must += [first_sentence(x, 200) for x in md_items(b['md'])]
    elif fu:
        for b in fu['blocks']:
            m = re.match(r'^\*\*(.+?)\*\*\s*(.*)$', b.get('md', ''), re.S)
            if m: must.append(f'**{m.group(1).strip()}** → ' + first_sentence(m.group(2), 150))
    else:
        for s in secs:
            if SKIP_H.match(s['h']): continue
            p = first_point(s['blocks'])
            if p: must.append(f"**{strip_md(s['h']).replace('*', '')}** — " + first_sentence(p, 150))
    if len(must) < 5 or is_index: must = index_bullets(blocks)
    must = must[:20] if is_index else must[:12]
    for b in blocks:
        if b['type'] == 'callout' and b.get('title') == 'Traps':
            traps = [first_sentence(x, 150) for x in md_items(b['md'])][:8]
    tr = next((s for s in secs if s['h'].startswith('Trade-offs to say')), None)
    if tr:
        rows = []
        for b in tr['blocks']:
            if b['type'] != 'markdown': continue
            for it in md_items(b['md']):
                m = re.match(r'^\*\*(.+?)\*\*\s+(.+?)\s+but\s+(.+)$', strip_md(it))
                if m: rows.append([m.group(1), first_sentence(m.group(2), 90), first_sentence(m.group(3).rstrip('.') + '.', 90)])
        if len(rows) >= 3: compare = [{'title': 'Trade-offs to say out loud', 'headers': ['', 'Gives', 'But'], 'rows': rows[:6]}]
    opt = next((s for s in secs if s['h'].startswith('Optimisation')), None)
    if opt and not compare:
        t = next((b for b in opt['blocks'] if b['type'] == 'table' and len(b['headers']) <= 4), None)
        if t: compare = [{'title': opt['h'], 'headers': t['headers'], 'rows': [[first_sentence(c, 90) for c in r] for r in t['rows'][:6]]}]
    flow = next((b for b in blocks if b['type'] == 'steps'), None)
    if flow and 3 <= len(flow['items']) <= 8:
        c = ' → '.join(strip_md(i['title']) for i in flow['items'])
        if len(c) <= 160: cue = c
    if not cue and one_liner: cue = first_sentence(one_liner, 120)
    sheet = ([first_sentence(one_liner, 200)] if one_liner else []) + [m for m in must[:4]]
    if len(sheet) < 3: sheet += traps[:3 - len(sheet)]
    r = {'mustKnow': must, 'traps': traps, 'compare': compare, 'complexity': [], 'codePatterns': [], 'topQuestions': [], 'sheet': sheet[:6]}
    if cue: r['memoryCue'] = cue
    return r

def revise_dsa(blocks):
    secs = sections(blocks)
    must, hard = [], []
    for s in secs:
        approach, idea, cx, diff = None, None, None, None
        h3 = [b['text'] for b in s['blocks'] if b['type'] == 'heading' and b['level'] == 3]
        for b in s['blocks']:
            if b['type'] != 'markdown': continue
            t = strip_md(b['md'])
            m = re.match(r'^\*{0,2}Approach:?\*{0,2}:?\s*(.+)$', t)
            if m and not approach: approach = m.group(1); continue
            m = re.match(r'^\*{0,2}Difficulty:?\*{0,2}:?\s*(\w+)', t)
            if m: diff = m.group(1); continue
            if re.match(r'^\*{0,2}Time', t) and not cx:
                cx = re.sub(r'^\*\*Time ?/ ?Space:\*\*\s*', '', t).rstrip('.'); continue
            if not idea and b['md'].lstrip().startswith('- '):
                it = md_items(b['md'])[0]
                if not re.match(r'^\*{0,2}(Input|Output|Example)', it): idea = it
        if not approach and h3: approach = ' / '.join(h3[:3])
        parts = [f'**{re.sub(r"^\d+\.\s*", "", s["h"])}**']
        if approach: parts.append('— ' + first_sentence(approach, 70) + ':')
        else: parts.append('—')
        if idea: parts.append(first_sentence(idea, 150))
        if cx and 'N/A' not in cx: parts.append('· ' + cx)
        if idea or approach or cx: must.append(' '.join(parts))
        if diff and diff.upper() == 'HIGH': hard.append(must[-1] if must else None)
    if not must: must = index_bullets(blocks)
    sheet = [x for x in hard if x][:5] or must[:5]
    return {'mustKnow': must, 'sheet': sheet}

# ---------- page list ----------
def kebab(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
INTERACTIVES = {
    'dsa-03.html': ('BinarySearchVisualizer', '1-binary-search', None),
    'hld/fundamentals/indexing.html': ('IndexScanVisual', 's2', 'Compare a full table scan with an index lookup on the same table: watch how many rows each one touches.'),
    'hld/fundamentals/b-trees.html': ('IndexScanVisual', 's1', 'Full table scan versus navigating an index: compare the rows and pages each one touches.'),
    'hld/fundamentals/message-brokers.html': ('KafkaConsumerGroups', 's5', 'Kafka partitions and consumer groups: add consumers, watch partitions get reassigned, and see keys keep their partition order.'),
    'hld/fundamentals/pub-sub.html': ('KafkaConsumerGroups', 's10', 'Scale a subscription: add workers to a consumer group and see the partition count cap parallelism.'),
    'hld/fundamentals/outbox-pattern.html': ('OutboxAnimation', 's4', 'Step through the outbox: business row + outbox row in one transaction, the polling relay publishes, the consumer de-duplicates.'),
}

def page_list():
    inv = json.load(open(f'{ROOT}/content/_audit/inventory/site/site.json'))['pages']
    idx = open(f'{CACHE}/index.html', encoding='utf-8').read()
    links = []
    for l in re.findall(r'href="([^"#]+\.html)', idx):
        if l not in links: links.append(l)
    pages = []
    for p in inv:
        path = p['path']
        if not (path.startswith('dsa-') or path.startswith('hld/')): continue
        order = links.index(path) + 1 if path in links else 1000 + inv.index(p)
        name = path.rsplit('/', 1)[-1][:-5]
        if path.startswith('dsa-'):
            nn = path[4:6]
            subj, group = 'dsa', 'A2Z DSA Sheet'
            slug = 'binary-search' if nn == '03' else f'dsa-{nn}-{kebab(p["h1"])}'
            tid = 'dsa.searching.binary-search' if nn == '03' else f'dsa.a2z.{slug}'
            order = int(nn); area = 'a2z'
        else:
            subj = 'hld'
            if path.startswith('hld/interview-course/questions/'): group, slug, area = 'HLD Questions', 'q-' + name, 'questions'
            elif path.startswith('hld/interview-course/patterns/'): group, slug, area = 'HLD Interview Course', 'p-' + name, 'patterns'
            elif path.startswith('hld/interview-course/'): group, slug, area = 'HLD Interview Course', ('course-' + name if name == 'index' else name), 'course'
            elif path.startswith('hld/fundamentals/'): group, slug, area = 'HLD Fundamentals', ('fundamentals-index' if name == 'index' else name), 'fundamentals'
            else: group, slug, area = 'HLD Basics', name, 'basics'
            if slug == 'p-handling-hot-keys': slug = 'handling-hot-keys'
            tid = f'hld.{area}.{slug}'
        pages.append(dict(page=path, subject=subj, group=group, slug=slug, id=tid, order=order, area=area, inv=p))
    return pages

def build(c):
    page, subj, slug = c['page'], c['subject'], c['slug']
    src = 'site:' + page
    tp = f'{ROOT}/src/content/topics/{subj}/{slug}.json'
    art, h1 = parse(page)
    ctx = {}; raw = []
    hb.convert(art, raw, ctx)
    blocks = post(raw, src)
    title = ctx.get('title') or h1 or c['inv']['h1']
    is_dsa = subj == 'dsa'
    site_codes = [x.rstrip('\n') for x in codes_of(art)]
    out_codes = []
    def gc(bs):
        for b in bs:
            if b['type'] == 'code' and b.get('lang') != 'mermaid':
                if is_dsa: b['code'] = reindent(b['code'])
                out_codes.append(b['code'])
            if b['type'] == 'expandable': gc(b['blocks'])
    gc(blocks)
    assert len(site_codes) == len(out_codes) and all(ws(a) == ws(b) for a, b in zip(site_codes, out_codes)), f'{slug}: code mismatch {len(site_codes)} vs {len(out_codes)}'
    decisions = [
        {'action': 'kept-all', 'items': [src + ' (whole page)'], 'reason': 'USER RULES v2: page reproduced 1:1, same order, headings/paragraphs/lists/tables/code/callouts as on the site'},
        {'action': 'dropped', 'items': ['page furniture: kicker, readmeta, bookmark/print buttons, TOC nav, pager/page-nav, footer links, qa-tools button text, section-number badges, index count badges ("N topics"), "source ↗" links, print toolbar/page headers'], 'reason': 'site UI, not content'},
    ]
    if any(b['type'] == 'code' and b.get('lang') == 'mermaid' for b in blocks):
        decisions.append({'action': 'kept-as-code', 'items': ['mermaid diagram source (rendered as a diagram on the site) kept verbatim as a `mermaid` code block with its caption'], 'reason': 'no diagram renderer; source text 1:1'})
    if '<svg' in open(f'{CACHE}/{page}', encoding='utf-8').read():
        decisions.append({'action': 'dropped', 'items': ['inline SVG drawings (box/arrow labels only); every figure caption kept'], 'reason': 'drawings, not prose; no SVG renderer for site CSS classes'})
    if is_dsa and out_codes:
        decisions.append({'action': 'code-reindented', 'items': [f'{len(out_codes)} code blocks'], 'reason': 'site HTML collapses indentation; indentation reconstructed from brace depth, identical ignoring whitespace'})
    pos = None
    if page in INTERACTIVES:
        comp, after, cap = INTERACTIVES[page]
        if cap is None:
            old = json.load(open(tp)); cap = next(b for b in old['learn'] if b['type'] == 'interactive').get('caption', '')
        ib = {'type': 'interactive', 'component': comp, 'props': {}, 'caption': cap, 'origin': 'authored'}
        pos = insert_after_section(blocks, after, ib)
        decisions.append({'action': 'added-interactive', 'items': [f'{comp} at learn[{pos}], after section #{after}'], 'reason': 'allowed addition (§0 rule 3a); content of that section is what the island shows'})
    nexp = sum(1 for b in blocks if b['type'] == 'expandable')
    if nexp: decisions.append({'action': 'qa-in-place', 'items': [f'{nexp} site Q&A <details> kept as expandable blocks inside learn, in page order'], 'reason': 'page has its own Interview questions section; kept in place, questions[] left empty to avoid duplicate'})
    parts = []; ftext(art, parts)
    frag = clean_text(parts)
    if title and title not in frag[:300]: frag = title + '\n\n' + frag
    wsrc = words(frag); wout = bwords(blocks)
    one = next((b['md'] for b in blocks if b['type'] == 'callout' and b.get('title') in ('In one line', 'One-line answer')), None)
    if is_dsa:
        rv = revise_dsa(blocks)
        h2 = [re.sub(r'^\d+\.\s*', '', b['text']) for b in blocks if b['type'] == 'heading' and b['level'] == 2]
        summary = (f'{title}: ' + ', '.join(h2[:8]) + (f' and {len(h2) - 8} more' if len(h2) > 8 else '') + '.') if h2 else first_sentence(next((b['md'] for b in blocks if b['type'] == 'markdown'), title), 200)
        diff = 'core' if int(page[4:6]) <= 6 else 'intermediate'
        tags = ['dsa', 'a2z', kebab(title)]
    else:
        rv = revise_hld(blocks, one, slug.endswith('index') or slug == 'fundamentals-video-topics')
        summary = strip_md(one) if one else first_sentence(first_point(blocks) or title, 220)
        diff = {'patterns': 'intermediate', 'questions': 'intermediate'}.get(c['area'], 'core')
        tags = ['hld', c['area']] + [w for w in slug.replace('q-', '').replace('p-', '').split('-') if len(w) > 2][:3]
    topic = {
        'id': c['id'], 'subject': subj, 'slug': slug, 'title': title, 'summary': summary,
        'group': c['group'], 'order': c['order'],
        'difficulty': diff, 'estMinutes': {'learn': max(1, math.ceil(wsrc / 200)), 'revise': 2},
        'origin': 'source', 'tags': tags,
        'sources': [{'id': src, 'title': c['inv'].get('title') or title, 'url': BASE + page}],
        'related': [], 'learn': blocks, 'questions': [], 'revise': rv,
    }
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    if os.path.isdir(fd): shutil.rmtree(fd)
    os.makedirs(fd)
    fname = 'site_' + page.replace('/', '_').replace('.html', '') + '.txt'
    open(f'{fd}/{fname}', 'w').write(frag)
    ledger = {'topic': c['id'], 'sourcesRead': [{'id': src, 'fragments': 1, 'words': wsrc, 'file': fname}], 'decisions': decisions,
              'verbatimCheck': f'fragment = full text of {src} (furniture removed), {wsrc} words; learn (excluding interactive) = {wout} words; code blocks {len(out_codes)} identical to site ignoring whitespace; node tools/coverage.mjs {slug}.',
              'revise': 'derived only from this page (section points / key takeaways / follow-ups / traps / trade-offs), by tools/migrate/m2/build_m2.py'}
    os.makedirs(os.path.dirname(tp), exist_ok=True)
    json.dump(topic, open(tp, 'w'), indent=2, ensure_ascii=False)
    json.dump(ledger, open(f'{ROOT}/content/_audit/ledger/{slug}.json', 'w'), indent=2, ensure_ascii=False)
    print(f'{slug}: blocks={len(blocks)} exp={nexp} codes={len(out_codes)} words src={wsrc} out={wout} must={len(rv["mustKnow"])}' + (f' interactive@{pos}' if pos is not None else ''))

def set_hotkeys(c):
    tp = f'{ROOT}/src/content/topics/hld/handling-hot-keys.json'
    d = json.load(open(tp))
    out = {}
    for k, v in d.items():
        if k in ('group', 'order'): continue
        out[k] = v
        if k == 'summary': out['group'] = c['group']; out['order'] = c['order']
    json.dump(out, open(tp, 'w'), indent=2, ensure_ascii=False)
    print('handling-hot-keys: group/order set', c['group'], c['order'])

if __name__ == '__main__':
    args = sys.argv[1:] or ['all']
    for c in page_list():
        sel = 'all' in args or (c['subject'] in args) or c['slug'] in args
        if not sel: continue
        if c['slug'] == 'handling-hot-keys': set_hotkeys(c); continue
        try: build(c)
        except Exception as e: print('FAIL', c['slug'], repr(e))
