# M5: built/<slug>.json (guide_build.py) -> src/content/topics/ai/<slug>.json + ledger + fragments
# Usage: python3 -I finalize.py <pdf> <builtdir> <units.json> <overrides.json> [slug ...]
import sys, json, re, os
import pymupdf

PDF, BUILT, UNITS, OVR = sys.argv[1:5]
ONLY = sys.argv[5:]
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
units = json.load(open(UNITS))
ovr = json.load(open(OVR)) if os.path.exists(OVR) else {}
doc = pymupdf.open(PDF)

def tid(u):
    if u['slug'] == 'rag-end-to-end': return 'ai.knowledge.rag'
    l = u['loc']
    if re.fullmatch(r'M\d+', l): return f"ai.guide.m{int(l[1:]):02d}"
    if re.fullmatch(r'A\d', l): return f"ai.guide.a{l[1:]}"
    return 'ai.guide.' + u['slug'].replace('ai-guide-', '')

def strip_md(s):
    s = re.sub(r'\*\*|`|\\(?=[<*#\-+.])', '', s)
    s = re.sub(r'(?<!\w)\*(?!\s)([^*]+)\*', r'\1', s)
    return s.strip()

def first_sentence(s):
    s = strip_md(s).replace('\n', ' ')
    m = re.match(r'(.+?[.!?])(\s|$)', s)
    return (m.group(1) if m else s)[:240]

def frag_text(a, b):
    out = []
    for pn in range(a, b + 1):
        p = doc[pn - 1]
        r = p.rect
        t = p.get_text('text', clip=pymupdf.Rect(0, 45, r.width, 795))
        t = '\n'.join(l for l in t.split('\n') if not re.fullmatch(r'\s*\d{1,3}\s*', l))   # code line numbers
        out.append(t)
    return '\n'.join(out)

def table_after(learn, pat):
    for i, b in enumerate(learn):
        if b['type'] == 'heading' and re.search(pat, b['text'], re.I):
            for x in learn[i + 1:i + 4]:
                if x['type'] == 'table': return x
    return None

def make_revise(u, t):
    learn, qs = t['learn'], t['questions']
    o = ovr.get(u['slug'], {})
    must = []
    cyu = table_after(learn, r'check your understanding')
    if cyu:
        must = [f"{strip_md(r[0])} → {strip_md(r[1])}" for r in cyu['rows'] if len(r) >= 2][:12]
    traps = []
    cm = table_after(learn, r'misunderstandings|mistakes')
    if cm and len(cm['headers']) >= 2:
        traps = [f"{strip_md(r[0])} → {strip_md(r[1])}" for r in cm['rows'] if len(r) >= 2][:8]
    for b in learn:
        if b['type'] == 'callout' and re.search(r'TRAP|DO NOT|NEVER', b.get('title', '')):
            traps.append(f"{b['title'].capitalize()}: {first_sentence(b['md'])}")
    idea = None
    for b in learn:
        if b['type'] == 'callout' and b.get('title', '').strip() in ('THE IDEA', 'THE RULE', 'THE ONE-SENTENCE MAP'):
            idea = first_sentence(b['md']); break
    tq = []
    order = sorted(qs, key=lambda q: (q.get('tag', '').find('P0') < 0, 0))
    for q in order[:5]:
        tq.append({'q': q['q'], 'a': first_sentence(q['a']), 'followUps': [strip_md(f)[:200] for f in q.get('followUps', [])[:1]]})
    sheet = ([idea] if idea else []) + must[:4]
    rv = {'mustKnow': must, 'traps': traps, 'compare': [], 'complexity': [], 'codePatterns': [], 'topQuestions': tq,
          'memoryCue': idea or '', 'sheet': sheet[:6]}
    if u['slug'] == 'ai-guide-appendix-53-core-drills':
        tk = [(q['label'], strip_md(q['a'].split('**Takeaway:**', 1)[1]).strip()) for q in qs if '**Takeaway:**' in q['a'] and ' P0 ' in q.get('tag', '') + ' ']
        rv['mustKnow'] = [f"{l}: {t}" for l, t in tk[:12]]
        rv['memoryCue'] = 'Cover the answer, say it out loud in 60–90 seconds, then check the follow-ups.'
        rv['sheet'] = rv['mustKnow'][:5]
    rv.update(o.get('revise', {}))
    rv['sheet'] = rv['sheet'][:6]
    return rv

def words(x):
    if isinstance(x, str): return len(x.split())
    if isinstance(x, list): return sum(words(i) for i in x)
    if isinstance(x, dict): return sum(words(v) for k, v in x.items() if k not in ('type', 'id', 'sources', 'origin', 'lang', 'variant', 'level', 'difficulty', 'tag'))
    return 0

slugs = [u['slug'] for u in units]
for k, u in enumerate(units):
    if ONLY and u['slug'] not in ONLY: continue
    b = json.load(open(f"{BUILT}/{u['slug']}.json"))
    learn, qs = b['learn'], b['questions']
    decisions = []
    # A-chapters: question tables -> questions[]
    if u['loc'].startswith('A') and u['loc'][1:].isdigit():
        nl = []; n = 0
        for i, blk in enumerate(learn):
            if blk['type'] == 'table' and blk['headers'][:1] == ['Question'] and 'skeleton' in ' '.join(blk['headers']).lower():
                sect = next((x['text'] for x in reversed(nl) if x['type'] == 'heading'), '')
                for r in blk['rows']:
                    n += 1
                    qs.append({'id': f"q-{u['loc'].lower()}-{n}", 'q': r[0], 'a': r[1], 'followUps': [], 'difficulty': 'advanced',
                               'tag': f"{u['loc']} · {sect}", 'sources': [u['src']], 'origin': 'source'})
                if nl and nl[-1]['type'] == 'heading': nl.pop()
                continue
            nl.append(blk)
        if n: decisions.append({'action': 'moved', 'items': [f'{n} rows of the "Question | Answer skeleton" tables'], 'to': 'questions[]', 'reason': "chapter's own interview questions; answer skeleton kept verbatim as the answer"})
        learn = nl
    title = b['title'] or u['titleText']
    disp = title
    if re.fullmatch(r'M\d+', u['loc']): disp = f"M{u['module']} · {title}"
    # summary: "After this module…" sentence or first paragraph
    summ = ''
    for blk in learn:
        if blk['type'] == 'markdown' and not blk['md'].startswith('*') and not blk['md'].startswith('>'):
            summ = first_sentence(blk['md']); break
        if blk['type'] == 'markdown' and blk['md'].startswith('*') and '\n\n' in blk['md']:
            summ = first_sentence(blk['md'].split('\n\n', 1)[1]); break
    prio = b.get('prio')
    diff = {'P0': 'core', 'P1': 'intermediate', 'P2': 'advanced'}.get(prio, 'advanced' if u['loc'].startswith('A') and u['loc'][1:].isdigit() else 'core')
    wl = words(learn) + words(qs)
    if u['slug'] == 'rag-end-to-end':
        for i, blk in enumerate(learn):
            if blk['type'] == 'compare' and any(it['label'] == 'Ingestion' for it in blk['items']):
                j = i + 1
                if j < len(learn) and learn[j]['type'] == 'markdown': j += 1
                learn.insert(j, {'type': 'interactive', 'component': 'RagPipeline', 'props': {}, 'origin': 'authored',
                                 'caption': 'Step through ingestion and query: watch a document become chunks, then a question become a cited answer — or a refusal when nothing clears the threshold.'})
                decisions.append({'action': 'added', 'items': ['RagPipeline interactive after §2 The two pipelines'], 'reason': 'same two-pipeline flow as the module (§0b allowed island)'})
                break
    prev_id = tid(units[k - 1]) if k > 0 else None
    next_id = tid(units[k + 1]) if k + 1 < len(units) else None
    o = ovr.get(u['slug'], {})
    topic = {
        'id': tid(u), 'subject': 'ai', 'slug': u['slug'], 'title': disp, 'summary': o.get('summary', summ),
        'difficulty': diff, 'group': 'Applied AI Guide', 'order': u['order'],
        'estMinutes': {'learn': b.get('min') or max(5, round(wl / 180)), 'revise': 2},
        'origin': 'source', 'tags': o.get('tags', ['applied-ai-guide'] + ([f"module-{u['module']}"] if u['module'] else [u['loc'].lower()])),
        'sources': [{'id': u['src'], 'title': f"Applied AI Engineering Interview Guide, Ed. 4 — {title} (pp. {u['from']}–{u['to']})"}],
        'related': [x for x in (prev_id, next_id) if x],
        'learn': learn, 'questions': qs,
    }
    topic['revise'] = make_revise(u, topic)
    os.makedirs(f'{ROOT}/src/content/topics/ai', exist_ok=True)
    json.dump(topic, open(f"{ROOT}/src/content/topics/ai/{u['slug']}.json", 'w'), ensure_ascii=False, indent=1)
    # fragments
    fd = f"{ROOT}/content/_audit/fragments/{u['slug']}"
    os.makedirs(fd, exist_ok=True)
    for f in os.listdir(fd): os.remove(os.path.join(fd, f))
    ft = frag_text(u['from'], u['to'])
    fn = f"AI-Guide_p{u['from']}-{u['to']}.txt"
    open(f'{fd}/{fn}', 'w').write(ft)
    divider = [p for p in range(u['from'], u['to'] + 1) if any(s['size'] >= 60 for bl in doc[p - 1].get_text('dict')['blocks'] for l in bl.get('lines', []) for s in l['spans'])]
    if divider:
        decisions.append({'action': 'kept-both', 'items': [f'Part divider page p{divider[0]}'], 'reason': 'Part divider kept as a collapsed "Part overview" expandable at the top of the first unit of that part (book order preserved)'})
    decisions.append({'action': 'kept-source', 'items': [f"{len(qs)} interview drills/questions → questions[] (verbatim; FOLLOW-UP → followUps, TRAPS/TAKEAWAY appended to the answer; tag = label · priority · level · § refs)"] , 'reason': 'contract §0b: module Qs live in questions[]'})
    decisions += o.get('decisions', [])
    decisions.append({'action': 'artefacts-fixed', 'items': ['running header/footer removed', 'U+2010 renderer hyphenation joined', 'real hyphens at line ends kept (pdftotext drops them)', 'code line numbers removed, indentation rebuilt from glyph x-positions', 'letter-spaced kickers de-spaced']})
    ledger = {'topic': topic['id'], 'unit': f"{u['src']} pp. {u['from']}–{u['to']}",
              'sourcesRead': [{'id': u['src'], 'pages': f"{u['from']}-{u['to']}", 'fragments': 1, 'words': len(ft.split())}],
              'wordsOut': {'learn': words(learn), 'questions': words(qs)},
              'decisions': decisions,
              'verbatimCheck': 'Fragment = PyMuPDF plain text of the page range (independent of the styled-span builder); node tools/coverage.mjs ' + u['slug']}
    if o.get('coverageExplained'): ledger['coverageExplained'] = o['coverageExplained']
    json.dump(ledger, open(f"{ROOT}/content/_audit/ledger/{u['slug']}.json", 'w'), ensure_ascii=False, indent=1)
    print('wrote', u['slug'], len(learn), 'blocks', len(qs), 'qs', 'words in/out', len(ft.split()), wl)
