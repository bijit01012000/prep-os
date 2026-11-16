# M3 builder for all remaining Step-N / Common PDFs.  Usage: python3 build2.py <workdir> [key ...]
# workdir holds <key>.lines.json (dump.py) and <key>.raw.txt (pdftotext) per PDF.
import json, re, sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parse2 import parse, norm
from cfg2 import CFG
R = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
INV = R + '/content/_audit/inventory/pdf/'
CUES = os.path.dirname(os.path.abspath(__file__)) + '/cues'
W = sys.argv[1]; only = sys.argv[2:]
PFX = re.compile(r'^\s*(?:Q\s*\d+\s*[.:)]?|\d+\s*[.)]|Ques(?:tion)?\s*\d*\s*[:.)-])\s*', re.I)

def first_sentence(a):
    p = re.sub(r'\*\*', '', a.split('\n\n')[0]).lstrip('- ')
    m = re.match(r'(.+?[.!?])(\s|$)', p); s = m.group(1) if m else p
    return s if len(s) < 260 else s[:257].rsplit(' ', 1)[0] + ' …'
def words(s): return len([w for w in re.sub(r'(^|\n)\s*- |\*\*', ' ', s).split() if re.search(r'\w', w)])

for c in CFG:
    if only and c['key'] not in only: continue
    inv = json.load(open(INV + c['short'] + '.json'))
    L = json.load(open(f"{W}/{c['key']}.lines.json"))
    body = c.get('body') or collections.Counter(l['sz'] for l in L).most_common(1)[0][0]
    pc = dict(c.get('parse', {})); pc['body'] = body; pc.setdefault('lang', c.get('lang', 'java'))
    ptitle, sections, toc, items = parse(f"{W}/{c['key']}.lines.json", [x['title'] for x in inv['items']], pc)
    for fx in c.get('fix', []): fx(items)
    ptitle = c.get('ptitle', ptitle) or c['title']
    CU = {'cues': {}, 'top': [], 'sheet': []}
    cf = f"{CUES}/{c['key']}.txt"  # lines: n|kw1;kw2|hook|icon   and  top: 1,2,3   sheet: 1,2
    if os.path.exists(cf):
        for ln in open(cf, encoding='utf-8'):
            ln = ln.rstrip('\n')
            if not ln.strip() or ln.startswith('#'): continue
            if ln.startswith(('top:', 'sheet:')):
                k, v = ln.split(':', 1); CU[k] = [int(x) for x in v.split(',') if x.strip()]; continue
            n, kw, hook, icon = ln.split('|')
            CU['cues'][n.strip()] = ([k.strip() for k in kw.split(';')], hook.strip(), icon.strip())
    qs = []; bad = []
    for i, it in enumerate(items, 1):
        m = PFX.match(it['q']); q = PFX.sub('', it['q']) if m else it['q']
        Q = {'id': f'q{i:02d}', 'q': q, 'a': it['a']}
        if m and m.group(0).strip(): Q['printedNo'] = m.group(0).strip()
        if it.get('section'): Q['section'] = it['section']
        if it['code']: Q['code'] = [{'lang': c.get('lang', 'java'), 'code': it['code']}] if isinstance(it['code'], str) else it['code']
        Q.update(difficulty=c.get('difficulty', 'core'), sources=[f"pdf:{c['short']}#Q{i}"], origin='source')
        cu = CU['cues'].get(str(i))
        if cu:
            kw, hook, icon = cu
            hay = (re.sub(r'\\([*<_`\\])', r'\1', it['a']) + ' ' + (it['code'] if isinstance(it['code'], str) else '')).lower()
            for k in kw:
                if k.lower() not in hay: bad.append((i, k))
            if not (2 <= len(kw) <= 5 and len(hook.split()) <= 12): bad.append((i, 'LEN', hook))
            Q['cue'] = {'keywords': kw, 'hook': hook, 'icon': icon, 'origin': 'authored'}
        qs.append(Q)
    if bad: print('BAD CUES', c['key'], bad); continue
    def codes(Q): return ''.join('\n\n```' + x['lang'] + '\n' + x['code'] + '\n```' for x in Q.get('code', []))
    cards = [{'front': Q['q'], 'back': (Q['a'] + codes(Q)).strip()} for Q in qs]
    pid = f"pdf:{c['short']}#Q1-Q{len(qs)}"
    learn = [{'type': 'heading', 'level': 2, 'text': ptitle, 'id': re.sub(r'[^a-z0-9]+', '-', ptitle.lower()).strip('-')[:60], 'sources': [pid]}]
    pre = pc.get('_pre', [])
    if pre: learn.append({'type': 'markdown', 'md': '\n\n'.join(pre), 'sources': [pid]})
    if pc.get('_prerows'):
        from parse2 import render
        segs = [[None, []]]; hre = re.compile(pc.get('pre_h', r'^$'))
        for r in pc['_prerows']:
            if r.get('bold') and hre.match(r['t'].strip()): segs.append([r['t'].strip(), []])
            else: segs[-1][1].append(r)
        pblocks = []
        for h, rs in segs:
            if h: pblocks.append({'type': 'heading', 'level': 3, 'text': h, 'id': 'pre-' + re.sub(r'[^a-z0-9]+', '-', h.lower()).strip('-')[:50], 'sources': [pid]}); pre.append(h)
            if rs:
                md, cd = render(rs, body, pc); md = md + ('\n\n```' + pc['lang'] + '\n' + cd + '\n```' if cd else '')
                pblocks.append({'type': 'markdown', 'md': md, 'sources': [pid]}); pre.append(md)
        learn = (pblocks + learn) if pc.get('pre_first') else (learn + pblocks)
    if sections:
        rng = collections.OrderedDict()
        for Q in qs:
            if 'section' in Q: rng.setdefault(Q['section'], []).append(int(Q['id'][1:]))
        lines = [f"- {s} — Q{v[0]}–Q{v[-1]}" if len(v) > 1 else f"- {s} — Q{v[0]}" for s, v in rng.items()]
        learn.append({'type': 'heading', 'level': 3, 'text': 'Index', 'id': 'index', 'sources': [pid]})
        learn.append({'type': 'markdown', 'md': '\n'.join(lines), 'sources': [pid], 'note': 'PDF section headings in order; question ranges added for navigation'})
    learn.append({'type': 'interactive', 'component': 'Flashcards', 'props': {'cards': cards}, 'caption': 'Recall practice — every card is a verbatim question/answer from the PDF.', 'sources': [pid]})
    topic = {'id': f"interview-qa.{c['slug']}", 'subject': 'interview-qa', 'slug': c['slug'], 'title': c['title'],
             'summary': f"All {len(qs)} {'problems' if c['group']=='Coding' else 'questions'} of the {c['short']} PDF (\"{ptitle}\") with their original answers, verbatim and in PDF order.",
             'difficulty': c.get('difficulty', 'core'), 'group': c['group'], 'order': c['order'],
             'estMinutes': {'learn': max(10, len(qs) // 2), 'revise': 2 if len(qs) < 40 else 4}, 'origin': 'source', 'tags': c['tags'],
             'sources': [{'id': pid, 'title': f"{c['file']} — {ptitle}, {len(qs)} Qs"}], 'related': [], 'learn': learn, 'questions': qs}
    def bullet(Q):
        cu = Q.get('cue'); return f"{Q['q']} → {cu['hook']}" if cu else f"{Q['q']} → {first_sentence(Q['a']) if Q['a'] else '(see code)'}"
    top = CU.get('top') or [n for n in range(1, len(qs) + 1) if 'cue' in qs[n - 1]][:6]
    sheet = CU.get('sheet') or top[:5]
    topic['revise'] = {'mustKnow': [bullet(Q) for Q in qs if 'cue' in Q] or [bullet(Q) for Q in qs], 'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [],
                       'topQuestions': [{'q': qs[n - 1]['q'], 'a': first_sentence(qs[n - 1]['a']) if qs[n - 1]['a'] else 'See code.'} for n in top],
                       'memoryCue': 'Read the question → recall the hook → say the highlighted keywords → expand to the full answer.',
                       'sheet': [bullet(qs[n - 1]) for n in sheet], 'origin': 'authored'}
    json.dump(topic, open(f"{R}/src/content/topics/interview-qa/{c['slug']}.json", 'w'), indent=1, ensure_ascii=False)
    fd = f"{R}/content/_audit/fragments/{c['slug']}"; os.makedirs(fd, exist_ok=True)
    big = lambda r: r['sz'] >= body + 2.5
    rws = pc['_rows']
    raw = '\n'.join(('\n' if k and rws[k - 1].get('m') != r.get('m') else '') + ('\n' if (big(r) or r['b']) else '') + re.sub(r'^([•●▪◦]|o(?= ))\s*', '', r['t'].strip()) + ('\n' if (big(r) or r['b']) else '') for k, r in enumerate(rws))  # pymupdf rows in reading order (blank line around headings/question lines)
    open(f"{fd}/{c['file'][:-4]}.txt", 'w').write(raw)
    ncue = sum('cue' in Q for Q in qs)
    srcw = sum(len(re.sub(r'GenZ Career on YouTube|Subscribe for Interview Preparation', ' ', l['t']).split()) for l in L)
    outw = (len(ptitle.split()) if ptitle != c['title'] else 0) + sum(len(s.split()) for s in sections) + sum(len(t.split()) for t in toc) + sum(len(p.split()) for p in pre) \
        + sum(len(it['q'].split()) + words(it['a']) + (len(it['code'].split()) if isinstance(it['code'], str) else 0) for it in items) + c.get('index_words', 0)
    inv_q = len(inv['items'])
    if True:
        src = collections.Counter(w for r in pc['_rows'] for w in r['t'].split())
        out = collections.Counter(w for t in [ptitle] + sections + toc + pre + [it['q'] for it in items] + [re.sub(r'\\([*<_`\\])', r'\1', re.sub(r'(^|\n)\s*- |(?<!\\)\*\*', ' ', it['a'])) for it in items] + [it['code'] if isinstance(it['code'], str) else '' for it in items] for w in t.split())
        if sections or toc: out['Index'] += 1
        out.subtract({w: 1 for w in ptitle.split()} if ptitle == c['title'] else {})
        miss = dict((src - out).most_common(40)); extra = dict((out - src).most_common(40))
        if os.environ.get('WDIFF'): print('SRC-OUT', dict((src - out).most_common(30))); print('OUT-SRC', dict((out - src).most_common(30)))
    led = {'topic': topic['id'], 'sourcesRead': [{'id': pid, 'file': c['file'], 'pages': inv['pages'], 'words': srcw}],
           'questionCount': {'pdfInventory': inv_q, 'inventoryQuestions': sum(1 for x in inv['items'] if x['kind'] == 'question'), 'topic': len(qs), 'equal': inv_q == len(qs), 'explanation': c.get('countNote', '')},
           'decisions': [{'action': 'kept-verbatim', 'items': [f'q01–q{len(qs):02d}'], 'reason': 'USER RULES v2 §0.4: every question + answer 1:1 in PDF order'},
                         {'action': 'authored-cues', 'count': ncue, 'reason': '§0.3(b) memory cues; keywords are exact substrings of the answer'}],
           'extractionFixes': ['footer "GenZ Career on YouTube / Subscribe for Interview Preparation" removed', 'wrapped lines rejoined; wrapped questions rejoined',
                               'leading question numbers ("1)", "Q1.", "Ques:") moved to printedNo/id', 'section headings kept as question.section + Index block',
                               'paragraphs from PDF vertical gaps; bullets → markdown list; code blocks re-indented from PDF x-offsets'] + c.get('fixes', []),
           'verbatimCheck': f"PDF words (minus footers) {srcw} vs topic words {outw}; word-multiset diff PDF−topic {miss or 'none'}, topic−PDF {extra or 'none'}; tools/coverage.mjs sentence coverage",
           'notes': c.get('notes', []) + [f'two-line question joined (PDF prints both lines bold above one answer): {x}' for x in pc.get('_joined', [])]}
    if toc: led['coverageExplained'] = [{'sentence': ' '.join(toc), 'reason': 'PDF Index (table of contents) with dotted leaders + page numbers; the section names are kept as the Index block'}]
    if c.get('explained'): led.setdefault('coverageExplained', []).extend(c['explained'])
    json.dump(led, open(f"{R}/content/_audit/ledger/{c['slug']}.json", 'w'), indent=1, ensure_ascii=False)
    print(f"{c['slug']:48} qs {len(qs):3} inv {inv_q:3} cues {ncue:3} words {srcw}/{outw} miss {miss} extra {extra} code {sum('code' in Q for Q in qs)}")
