# M5: AI in Production Q-bank PDF -> 6 topics (one per section), questions[] verbatim + auto cues, ledger, fragments.
# Usage: python3 -I prod_build.py <pdf>
import sys, json, re, os
import pymupdf

PDF = sys.argv[1]
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
doc = pymupdf.open(PDF)
SRC = 'pdf:AI-Prod-QBank'

L = []
for pn, p in enumerate(doc, 1):
    for b in p.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            sp = [s for s in l['spans'] if s['text'].strip()]
            if not sp: continue
            y = l['bbox'][1]
            if y > 745: continue                       # footer
            L.append({'p': pn, 'y': y, 'x': l['bbox'][0], 'sz': round(sp[0]['size'], 1), 'f': sp[0]['font'],
                      'c': '%06x' % sp[0]['color'], 'spans': l['spans'], 't': ''.join(s['text'] for s in l['spans']).strip()})
L.sort(key=lambda l: (l['p'], l['y'], l['x']))

def join(lines):
    out = ''
    for l in lines:
        t = ''
        for s in l['spans']:
            tx = s['text']
            if 'Bold' in s['font'] and tx.strip() and l['sz'] in (10.0, 11.0):
                lead = tx[:len(tx) - len(tx.lstrip())]; tr = tx[len(tx.rstrip()):]
                tx = lead + '**' + tx.strip() + '**' + tr
            t += tx
        t = t.strip()
        if not out: out = t
        elif out.endswith('-') and t[:1].islower(): out += t
        else: out += ' ' + t
    return re.sub(r'\s+', ' ', out).replace('<', '\\<')

def paras(lines):
    ps, cur, prev = [], [], None
    for l in lines:
        if prev and (l['p'] == prev['p'] and l['y'] - prev['y'] > l['sz'] * 2.2):
            ps.append(cur); cur = []
        cur.append(l); prev = l
    if cur: ps.append(cur)
    return '\n\n'.join(join(c) for c in ps)

# ---- walk
sections = []   # {title, intro_lines, items: [('h', text) | ('q', {...})]}
front = []
cur = None; mode = None; q = None
i = 0
while i < len(L):
    l = L[i]
    if l['sz'] == 20.0:
        t = l['t']; j = i + 1
        while j < len(L) and L[j]['sz'] == 20.0 and L[j]['p'] == l['p']: t += ' ' + L[j]['t']; j += 1
        cur = {'title': t, 'page': l['p'], 'intro': [], 'items': []}; sections.append(cur); mode = 'intro'; i = j; continue
    if cur is None: front.append(l); i += 1; continue
    if l['sz'] == 12.0 and 'Bold' in l['f'] and re.fullmatch(r'Q\d+\.', l['t']):
        q = {'label': l['t'].rstrip('.'), 'diff': '', 'tag': '', 'q': [], 'a': [], 'page': l['p']}
        cur['items'].append(('q', q)); mode = 'qhead'; i += 1; continue
    if l['sz'] == 12.0 and 'Bold' in l['f']:
        cur['items'].append(('h', l['t'])); mode = 'sub'; i += 1; continue
    if mode == 'qhead' and l['sz'] == 7.0:
        if l['t'] in ('EASY', 'MEDIUM', 'HARD'): q['diff'] = l['t']
        else: q['tag'] = l['t']
        i += 1; continue
    if mode in ('qhead', 'qtext') and l['sz'] == 11.0 and l['c'] == '1a1a1a':
        q['q'].append(l); mode = 'qtext'; i += 1; continue
    if l['t'] == 'Answer' and l['sz'] == 9.0:
        mode = 'ans'; i += 1; continue
    if mode == 'ans': q['a'].append(l); i += 1; continue
    if mode in ('intro', 'sub'): cur['intro' if mode == 'intro' else 'items'].append(l if mode == 'intro' else ('p', l)); i += 1; continue
    cur['intro'].append(l); i += 1

DIFF = {'EASY': 'core', 'MEDIUM': 'intermediate', 'HARD': 'advanced'}
STOP = {'and', 'or', 'the', 'a', 'an', 'plus'}

def auto_cue(a):
    """enumeration in the first sentence -> keywords (exact substrings) + hook"""
    first = re.split(r'(?<=[.!?])\s', a, 1)[0]
    m = re.search(r'(?:are|is|include|includes|covers?|:)\s+(.+?)[.;]$', first)
    if not m: return None
    seg = m.group(1)
    parts = re.split(r',\s*(?:and\s+|or\s+)?|\s+and\s+', seg)
    parts = [p.strip(' *') for p in parts if p.strip()]
    if not (3 <= len(parts) <= 6) or any(len(p.split()) > 5 for p in parts): return None
    kws = [p for p in parts if p in a and p.lower() not in STOP]
    if len(kws) < 3: return None
    return {'keywords': kws, 'hook': ' · '.join(kws)[:90], 'icon': 'list', 'origin': 'authored'}

def slug_of(t):
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')

SLUGS = ['prod-s1-observability', 'prod-s2-traceability', 'prod-s3-monitoring', 'prod-s4-evals', 'prod-s5-deployment', 'prod-s6-math-case-studies-design']
secs = [s for s in sections if s['title'].startswith('Section')]
quick = next(s for s in sections if s['title'].startswith('Quick Reference'))
howto = next(s for s in sections if s['title'].startswith('How to Use'))
total_q = 0; report = []
ptext = {pn: doc[pn - 1].get_text('text', clip=pymupdf.Rect(0, 0, doc[pn - 1].rect.width, 745)) for pn in range(1, len(doc) + 1)}
for k, s in enumerate(secs):
    n = k + 1
    slug = SLUGS[k]
    learn = []
    if n == 1:
        learn.append({'type': 'expandable', 'title': 'How to Use This Guide', 'sources': [f'{SRC}#p2-how-to-use-this-guide'],
                      'blocks': [{'type': 'markdown', 'md': paras(front)},
                                 {'type': 'markdown', 'md': paras(howto['intro'][:4])},
                                 {'type': 'table', 'headers': ['Badge', 'Meaning'], 'rows': [[x['t'], ''] for x in []]}]})
        # badge table: EASY/MEDIUM/HARD rows
        rows = []; hl = howto['intro']
        badges = [x for x in hl if x['t'] in ('EASY', 'MEDIUM', 'HARD') and x['sz'] == 7.0]
        for bdg in badges:
            desc = [x for x in hl if x['p'] == bdg['p'] and abs(x['y'] - bdg['y']) < 6 and x is not bdg]
            rows.append([bdg['t'], join(desc)])
        rest = [x for x in hl if x not in badges and not any(x in [d for d in hl if abs(d['y'] - b['y']) < 6] for b in badges)]
        learn[0]['blocks'] = [{'type': 'markdown', 'md': paras(front)}, {'type': 'markdown', 'md': paras([x for x in rest if x['y'] < badges[0]['y']])},
                              {'type': 'table', 'headers': ['Badge', 'Meaning'], 'rows': rows},
                              {'type': 'markdown', 'md': paras([x for x in rest if x['y'] > badges[-1]['y']])}]
    learn.append({'type': 'markdown', 'md': paras(s['intro']), 'sources': [f'{SRC}#S{n}']})
    qs = []; sub = None; subs = []
    for kind, it in s['items']:
        if kind == 'h':
            sub = it; subs.append(it); continue
        if kind == 'p':
            continue
        a = paras(it['a'])
        qd = {'id': f"q-s{n}-{it['label'].lower()}", 'label': it['label'], 'q': join(it['q']), 'a': a, 'followUps': [],
              'difficulty': DIFF.get(it['diff'], 'core'), 'tag': it['tag'], 'badge': it['diff'],
              'sources': [f"{SRC}#S{n}-{it['label']}"], 'origin': 'source'}
        if sub: qd['group'] = sub
        c = auto_cue(a)
        if c: qd['cue'] = c
        qs.append(qd)
    if subs:
        learn.append({'type': 'markdown', 'md': 'Sub-themes in this section (questions are grouped in this order):\n\n' + '\n'.join(f'- {x}' for x in subs), 'origin': 'authored'})
    if n == 6:
        ql = quick['intro']
        hdr = [x for x in ql if x['c'] == 'ffffff']
        body = [x for x in ql if x['c'] != 'ffffff']
        cols = sorted({round(x['x']) for x in hdr})
        rows = {}
        for x in body: rows.setdefault(round(x['y']), {})[min(cols, key=lambda c: abs(c - x['x']))] = x['t']
        trs = [[r.get(c, '') for c in cols] for _, r in sorted(rows.items())]
        learn.append({'type': 'heading', 'level': 2, 'text': quick['title'], 'id': 'quick-reference', 'sources': [f"{SRC}#p42"]})
        learn.append({'type': 'table', 'headers': [x['t'] for x in sorted(hdr, key=lambda z: z['x'])], 'rows': trs, 'sources': [f"{SRC}#p42"]})
    pages = sorted({it['page'] for _, it in s['items'] if _ == 'q'} | {s['page']})
    if n < 6: pages = list(range(s['page'], secs[k + 1]['page']))
    else: pages = list(range(s['page'], quick['page'] + 1))
    title = s['title'].split(': ', 1)[1]
    rv_keys = []
    for q in qs:
        first = re.split(r'(?<=[.!?])\s', q['a'], 1)[0]
        rv_keys.append(f"{q['label']} {q['q']} → {first}")
    topic = {'id': f'ai.prod.s{n}', 'subject': 'ai', 'slug': slug, 'title': f'Q-Bank S{n} · {title}',
             'summary': re.split(r'(?<=[.!?])\s', learn[-1 if n == 1 and False else (1 if n == 1 else 0)]['md'], 1)[0][:220],
             'difficulty': 'intermediate', 'group': 'AI in Production Q-Bank', 'order': n,
             'estMinutes': {'learn': max(10, round(sum(len(q['a'].split()) for q in qs) / 150)), 'revise': 3},
             'origin': 'source', 'tags': ['ai-production', 'q-bank', slug_of(title)[:30]],
             'sources': [{'id': f'{SRC}#S{n}', 'title': f"AI in Production Interview Prep — {s['title']} (pp. {pages[0]}–{pages[-1]})"}],
             'related': [f'ai.prod.s{x}' for x in (n - 1, n + 1) if 1 <= x <= 6],
             'learn': learn, 'questions': qs}
    json.dump(topic, open(f'{ROOT}/src/content/topics/ai/{slug}.json', 'w'), ensure_ascii=False, indent=1)
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    os.makedirs(fd, exist_ok=True)
    for f in os.listdir(fd): os.remove(os.path.join(fd, f))
    fr = '\n'.join(ptext[p] for p in pages)
    if n == 1: fr = ptext[1] + '\n' + ptext[2] + '\n' + fr
    fr = re.sub(r'AI in Production: Observability, Evals, Deployment and Design\s*\n\s*Page \d+', '', fr)
    open(f'{fd}/AI-Prod-QBank_p{pages[0]}-{pages[-1]}.txt', 'w').write(fr)
    cues = sum(1 for q in qs if 'cue' in q)
    ledger = {'topic': topic['id'], 'unit': f"{SRC} {s['title']}",
              'sourcesRead': [{'id': f'{SRC}#S{n}', 'pages': f'{pages[0]}-{pages[-1]}', 'fragments': 1, 'words': len(fr.split())}],
              'decisions': [{'action': 'kept-source', 'items': [f'{len(qs)} questions verbatim in PDF order → questions[] (label Qn, difficulty badge EASY/MEDIUM/HARD → core/intermediate/advanced, company tag → `tag`, sub-theme → `group`)']},
                            {'action': 'added', 'items': [f'{cues} authored cues (keywords = enumerated items of the answer\'s first sentence, exact substrings)'], 'reason': '§0 memory cues'}]
                           + ([{'action': 'kept-both', 'items': ['front matter + How to Use This Guide (pp. 1–2)'], 'reason': 'placed as a collapsed expandable at the top of Section 1'}] if n == 1 else [])
                           + ([{'action': 'kept-both', 'items': ['Quick Reference table (p. 42)'], 'reason': 'appended after Section 6 (book order)'}] if n == 6 else []),
              'verbatimCheck': f'PyMuPDF plain text of pp. {pages[0]}–{pages[-1]} as fragment; node tools/coverage.mjs {slug}'}
    if n == 6:
        ledger['coverageExplained'] = [{'sentence': 'System Design Case Studies (10) Q16.',
                                        'reason': 'PDF sub-section header ("System Design Case Studies (10)") and the next question label ("Q16.") are adjacent in the fragment; in the topic the header lives in the sub-themes list and Q16 is its own question entry'}]
    json.dump(ledger, open(f'{ROOT}/content/_audit/ledger/{slug}.json', 'w'), ensure_ascii=False, indent=1)
    total_q += len(qs)
    report.append((slug, len(qs), cues, [q['badge'] for q in qs].count('')))
print(report, 'total', total_q)
