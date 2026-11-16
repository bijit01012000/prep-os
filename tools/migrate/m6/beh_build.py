import sys, json, re, subprocess
sys.path.insert(0, '.')
from beh_parse import parse, PDF
from common6 import *
SRC = 'pdf:Behavioral'
PARTS = {'Part I — Motivation and Fit': 'motivation', 'Part II — Projects and Technical Judgment': 'projects',
         'Part III — Collaboration and Conflict': 'collaboration', 'Part IV — Problem Solving and Incidents': 'incidents',
         'Part V — Ownership, Learning and Change': 'ownership', 'Part VI — Failure, Feedback and Pressure': 'failure',
         'Part VII — Communication and Judgment': 'communication', 'Part VIII — Reference': 'reference'}
PLAIN = {1, 2, 3, 4, 5, 7, 30, 31, 33, 38, 45, 52, 53, 55}
# R = paragraph (1-based) where Result starts; tstart = sentence of P1 where Task starts (default: last); textra = whole paragraphs in Task
SPEC = {6: 3, 8: 4, 10: 4, 11: 5, 12: 5, 13: 4, 14: 5, 15: 4, 16: 5, 17: 5, 18: 5, 19: 6, 20: 4, 21: 4, 22: 5, 23: 5, 24: 5,
        25: 5, 26: 4, 27: 5, 28: 5, 29: 6, 32: 4, 34: 4, 35: 6, 36: 4, 37: 5, 39: 5, 41: 5, 42: 5, 43: 5, 44: 5, 46: 4,
        47: 5, 48: 6, 50: 4, 51: 4, 54: 5}
SPECIAL = {9: dict(tstart=3, textra=[2], R=6), 40: dict(tstart=None, textra=[2], R=6), 49: dict(tstart=1, textra=[2], R=7)}
SENT = re.compile(r'(?<=[.?!])\s+(?=[A-Z"“\[])')

# ---- plain-text fragments (independent extraction: pdftotext default mode) ----
plain = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout.split('\n')
def clean_frag(lines):
    out = []
    for l in lines:
        s = l.strip()
        if re.fullmatch(r'\d{1,2}', s) or s == 'Bijit Sahu' or s.replace(' ', '') == 'THEANSWER' or s in PARTS or s == '\x0c': continue
        out.append(l.replace('\x0c', ''))
    return '\n'.join(out).strip()
qstart = {int(m.group(1)): i for i, l in enumerate(plain) for m in [re.match(r'^\x0c?Q(\d+)\. ', l)] if m}
howto_i = next(i for i, l in enumerate(plain) if l.startswith('2') and False) if False else None
def plain_slice(a, b): return clean_frag(plain[a:b])
i_howto = next(i for i, l in enumerate(plain) if l.strip().replace('\x0c','') == 'How to Use This Book' and i > 20)
i_ref = max(i for i, l in enumerate(plain) if l.strip().replace('\x0c','') == 'Part VIII — Reference')
i_contents = next(i for i, l in enumerate(plain) if l.strip() == 'Contents')

P = parse()
# TOC short titles
toc = {}
raw = subprocess.run(['pdftotext', '-raw', PDF, '-'], capture_output=True, text=True).stdout
for m in re.finditer(r'^Q(\d+) — (.+?) \d+$', raw, re.M): toc[int(m.group(1))] = m.group(2)

# ---- split paras into units ----
units = []; part = None; cur = None
for p in P:
    if p['kind'] == 'part':
        part = p['t']
        if part in ('How to Use This Book', 'Part VIII — Reference'):
            cur = {'kind': 'doc', 'title': part, 'paras': [], 'part': part}; units.append(cur)
        continue
    if p['kind'] == 'qhead':
        n = int(re.match(r'Q(\d+)', p['t']).group(1))
        cur = {'kind': 'q', 'n': n, 'title': p['t'], 'paras': [], 'part': part}; units.append(cur); continue
    cur['paras'].append(p)

def slug_of(n): return 'biggest-technical-challenge' if n == 9 else f'q{n:02d}-{kebab(toc[n].replace("→", "to"))}'
def id_of(u): return f'behavioral.{PARTS[u["part"]]}.{slug_of(u["n"])}'
# story map -> related
story = {}
for u in units:
    if u['kind'] == 'doc' and u['title'].startswith('Part VIII'):
        cells = [p for p in u['paras'] if p['kind'] == 'cell' and p['p'] == 51]
        h, rows = table_from_cells(cells)
        for r in rows:
            qs = [int(x) for x in re.findall(r'Q(\d+)', r[1])]
            for q in qs: story.setdefault(q, []).append((r[0], qs))
qunits = {u['n']: u for u in units if u['kind'] == 'q'}

def star(n, ans):
    sp = SPECIAL.get(n, dict(tstart=-1, textra=[], R=SPEC.get(n)))
    s1 = SENT.split(ans[0])
    ts = sp['tstart']
    if ts is None: S, T0 = ans[0], ''
    else:
        ts = len(s1) - 1 if ts == -1 else ts
        S, T0 = ' '.join(s1[:ts]), ' '.join(s1[ts:])
    R = sp['R']; tx = sp['textra']
    T = '\n\n'.join([x for x in [T0] + [ans[k - 1] for k in tx] if x])
    A = '\n\n'.join(ans[k - 1] for k in range(2 + len(tx), R))
    Rr = '\n\n'.join(ans[R - 1:])
    assert S and T and A and Rr, n
    return dict(situation=S, task=T, action=A, result=Rr)

def build_q(u):
    n = u['n']; slug = slug_of(n); ps = u['paras']
    one = next(p for p in ps if p['kind'] == 'oneline')['md'].replace('**In one line:**', '').strip()
    ri = next(i for i, p in enumerate(ps) if p['kind'] == 'remember')
    hook = ps[ri]['md'].replace('**Remember:**', '').strip()
    ans = [p['md'] for p in ps[:ri] if p['kind'] == 'text' and abs(p['x'] - 62.4) < 1]
    j = ri + 1; bullets = []
    while j < len(ps) and ps[j]['kind'] == 'bullet': bullets.append(ps[j]['md']); j += 1
    extra = ps[j:]
    qtext = re.sub(r'^\*\*|\*\*$', '', u['title']).strip()
    qtext = re.sub(r'^Q\d+\.\s*', '', u['title'])
    src = f'{SRC}#Q{n}'
    learn = [
        {'type': 'callout', 'variant': 'interview', 'title': 'In one line', 'md': one, 'sources': [src]},
        {'type': 'callout', 'variant': 'tip', 'title': f'Remember: {hook}', 'md': '\n'.join('- ' + b for b in bullets), 'sources': [src]},
        {'type': 'heading', 'level': 2, 'text': 'The answer', 'id': 'the-answer', 'sources': [src]},
    ]
    mode = 'plain'
    if n not in PLAIN:
        mode = 'star'
        learn.append({'type': 'interactive', 'component': 'StarToggle', 'props': star(n, ans),
                      'caption': 'Toggle between the full answer and its Situation / Task / Action / Result beats. The book writes every answer in three beats — the situation, what I did, what changed; the text is split here at sentence/paragraph boundaries onto STAR, unchanged.',
                      'origin': 'authored', 'sources': [src]})
    else:
        learn.append({'type': 'markdown', 'md': '\n\n'.join(ans), 'sources': [src]})
    if extra: learn += paras_to_blocks(extra, src)
    full = '\n\n'.join(ans)
    kws = cue_keywords(full, bullets)
    q = {'id': f'q{n:02d}', 'q': qtext, 'a': f'*In one line:* {one}\n\n{full}', 'difficulty': 'core', 'sources': [src], 'origin': 'source'}
    if len(kws) >= 2: q['cue'] = {'keywords': kws, 'hook': short_hook(hook), 'icon': 'flow' if '→' in hook else 'list', 'origin': 'authored'}
    rel = []
    for name, qs in story.get(n, []):
        rel += [id_of(qunits[k]) for k in qs if k != n]
    sheet = [f'Q{n}: {one}', f'Hook: {hook}'] + bullets[:2]
    revise = {'mustKnow': [f'In one line: {one}', f'Remember: {hook}'] + bullets,
              'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [],
              'topQuestions': [{'q': qtext, 'a': one}],
              'memoryCue': hook, 'sheet': sheet[:6]}
    storynote = '; '.join(f'story “{nm}” also used in ' + ', '.join(f'Q{k}' for k in qs if k != n) for nm, qs in story.get(n, []))
    t = {'id': id_of(u), 'subject': 'behavioral', 'slug': slug, 'title': f'Q{n}. {qtext}', 'group': u['part'], 'order': n,
         'summary': one, 'difficulty': 'core', 'estMinutes': {'learn': 5, 'revise': 1}, 'origin': 'source',
         'tags': ['behavioral', PARTS[u['part']], 'star' if mode == 'star' else 'spoken-answer'],
         'sources': [{'id': src, 'title': f'Behavioral Interview — Q{n} {toc[n]}'}],
         'related': list(dict.fromkeys(rel)), 'learn': learn, 'questions': [q], 'revise': revise}
    write_topic('behavioral', t)
    end = min([v for k, v in qstart.items() if k > n] + [i_ref])
    frag = plain_slice(qstart[n], end)
    write_frag(slug, f'Behavioral_Q{n}.txt', frag, clear=True)
    led = {'topic': t['id'], 'sourcesRead': [{'id': src, 'fragments': 1, 'words': words(frag)}],
           'decisions': [{'action': 'ordered', 'items': ['In one line', 'Remember + bullets', 'The answer'], 'reason': 'user rule §0b: Remember / In one line points first, then the answer; source order is In one line → answer → Remember'},
                         {'action': 'kept-both', 'items': ['learn answer', 'questions[0].a'], 'reason': 'same Q text: learn for reading, questions[] for practice mode (as in approved Q9 demo)'},
                         {'action': 'mapped' if mode == 'star' else 'plain', 'items': [f'Q{n} answer'], 'reason': ('three-beat answer split verbatim onto S/T/A/R at sentence/paragraph boundaries: ' + json.dumps({k: words(v) for k, v in star(n, ans).items()}) + ' words') if mode == 'star' else 'answer is not a single S/T/A/R story (framing / hypothetical / playbook) — shown as plain paragraphs'},
                         {'action': 'dropped-furniture', 'items': ['THE ANSWER label', 'page numbers', 'footer name', 'Part heading (→ group)'], 'reason': 'page furniture'}] +
                        ([{'action': 'related', 'items': [storynote], 'reason': 'Part VIII story map — do not reuse the same story twice in one loop'}] if storynote else []) +
                        ([{'action': 'removed-v3', 'items': ['expandable "The rules behind every answer"', 'revise compare (authored STAR table)', 'StarToggle oneLiner prop (one-liner now at top)'], 'reason': 'rules now live in their own how-to-use topic; no authored compare'}] if n == 9 else []),
           'verbatimCheck': f'words fragment {words(frag)} vs learn answer+one-liner+remember {words(full) + words(one) + words(hook) + sum(words(b) for b in bullets) + sum(words(json.dumps(b)) for b in []) }; coverage.mjs'}
    write_ledger(slug, led)
    return slug, mode, q.get('cue')

def build_doc(u, slug, order, title, summary, a, b, extra_front=None):
    src = f'{SRC}#{slug}'
    learn = []
    if extra_front: learn += extra_front
    learn += paras_to_blocks(u['paras'], src)
    t = {'id': f'behavioral.{"method" if slug == "how-to-use" else "reference"}.{slug}', 'subject': 'behavioral', 'slug': slug,
         'title': title, 'group': u['part'], 'order': order, 'summary': summary, 'difficulty': 'core',
         'estMinutes': {'learn': 5, 'revise': 1}, 'origin': 'source', 'tags': ['behavioral', 'method' if order == 0 else 'reference'],
         'sources': [{'id': src, 'title': f'Behavioral Interview — {u["title"]}'}], 'related': [], 'learn': learn, 'questions': []}
    frag = plain_slice(a, b)
    write_frag(slug, f'Behavioral_{slug}.txt', frag, clear=True)
    return t, frag

if __name__ == '__main__':
    res = [build_q(qunits[n]) for n in sorted(qunits)]
    print(len(res), 'Qs; star', sum(r[1] == 'star' for r in res), 'cues', sum(bool(r[2]) for r in res))
    json.dump({'units': [{k: v for k, v in u.items() if k != 'paras'} for u in units]}, open('/private/tmp/claude-501/-Users-bijitsahu-Desktop-AAA-Final-preparation-site/71652bcb-9295-4e83-a0ca-9a698f7598f0/scratchpad/m6/beh_units.json', 'w'))
    # ---- how-to-use (front matter + How to Use This Book) and Part VIII reference ----
    U = {u['title']: u for u in units if u['kind'] == 'doc'}
    front = [{'type': 'markdown', 'sources': [f'{SRC}#how-to-use'], 'md': "**Behavioral Interview** — Answers & Revision Guide\n\nTarget: Senior Software Engineer · Backend / AI — product companies, India\n\n55 answers · spoken voice · one hook each\n\nGrounded in your own project documentation\n\nEvery answer is written to be said out loud. Where a fact still needs confirming, it is marked."}]
    t, frag = build_doc(U['How to Use This Book'], 'how-to-use', 0, 'How to Use This Book', 'How the 55 answers are built (In one line · The answer · Remember), the rules behind every answer, which earlier-draft numbers were removed, and what to do if you blank.', 0, qstart[1], front)
    # fragment: page 1 + page 3 (skip Contents page)
    frag = clean_frag(plain[0:i_contents] + plain[i_howto:qstart[1]]); write_frag('how-to-use', 'Behavioral_how-to-use.txt', frag, clear=True)
    t['revise'] = {'mustKnow': ['Each answer: In one line (the idea to remember) · The answer (60–90 s of speech) · Remember (one hook + a few bullets).',
                                'One idea per sentence.', 'Three beats: the situation, what I did, what changed.', 'One number, maybe two.',
                                'No slogans — no "passionate", "leverage", "synergy".', "If something didn't work, it stays in.",
                                'Earlier-draft numbers are gone: no 500+ tickets/day, no <5 min root cause, no $ per ticket, no agent, no 60%→85% accuracy.',
                                'If you blank: pause, "Let me think for a moment", closest story, three beats.'],
                   'traps': [], 'compare': [{'title': 'What changed from the earlier draft', 'headers': ['Earlier draft', 'Your documentation'], 'rows': [r for b in t['learn'] if b['type'] == 'table' for r in b['rows']]}],
                   'complexity': [], 'codePatterns': [], 'topQuestions': [],
                   'memoryCue': 'One idea · three beats · one number · no slogans · failures stay in.',
                   'sheet': ['Three beats: the situation, what I did, what changed.', "Reconstruct it, don't recite it.", '50 tickets in ~23 min (10 parallel); 15–30 min to first analysis; 9-ticket review 5/2/2.', 'If you blank: pause, breathe, pick the closest story, three beats.']}
    write_topic('behavioral', t)
    write_ledger('how-to-use', {'topic': t['id'], 'sourcesRead': [{'id': f'{SRC}#how-to-use', 'fragments': 1, 'words': words(frag)}],
        'decisions': [{'action': 'included', 'items': ['front matter (page 1)'], 'reason': 'title page text is part of the how-to unit'},
                      {'action': 'dropped-furniture', 'items': ['Contents page (page 2)', 'page numbers', 'footer name'], 'reason': 'table of contents = navigation; each Q is its own topic'},
                      {'action': 'linked', 'to': 'behavioral.projects.biggest-technical-challenge', 'reason': 'the rules were inside the Q9 demo; now only here'}],
        'verbatimCheck': 'plain-mode fragment (p1 + p3) vs topic; coverage.mjs'})
    ref = U['Part VIII — Reference']
    t, frag = build_doc(ref, 'part-viii-reference', 56, 'Part VIII — Reference', 'Numbers you can say out loud, numbers to leave out, the pre-interview check list, the story map, questions to ask them, the night before and the one thing to remember.', i_ref, len(plain))
    # story-map table: link question numbers to their topics
    for b in t['learn']:
        if b['type'] == 'table' and b['headers'][0] == 'Story':
            b['rows'] = [[r[0], ', '.join(f'[{q}](/learn/behavioral/{slug_of(int(q[1:]))}/)' for q in r[1].split(', '))] for r in b['rows']]
    nums = next(b for b in t['learn'] if b['type'] == 'table' and b['headers'][0] == 'Number')
    t['revise'] = {'mustKnow': [f'{r[0]} — {r[1]}' for r in nums['rows']][:12],
                   'traps': ['Never say: 500+ tickets/day, root cause under 5 minutes, $0.02–$0.40 per ticket, MTTD −35%, alert noise −40%, accuracy 60% → 85%, Isolation Forest, RAG over historical incidents.',
                             "No number? \"I don't want to quote something I can't defend — I'd pull it from the logs.\""],
                   'compare': [], 'complexity': [], 'codePatterns': [], 'topQuestions': [],
                   'memoryCue': 'An engineer who built a system that admits when it doesn\'t know, records what it saw, and can be checked.',
                   'sheet': ["Don't use the same story twice in one loop.", 'Re-read the "in one line" lines only. They\'re the anchors.', 'Resolve every CONFIRM before the interview.',
                             "You're selling an engineer who built a system that admits when it doesn't know, records what it saw, and can be checked."]}
    write_topic('behavioral', t)
    write_ledger('part-viii-reference', {'topic': t['id'], 'sourcesRead': [{'id': f'{SRC}#part-viii-reference', 'fragments': 1, 'words': words(frag)}],
        'decisions': [{'action': 'formatted', 'items': ['Story map question numbers → links to the question topics'], 'reason': 'navigation only; text unchanged'},
                      {'action': 'kept', 'items': ['~~strikethrough~~ markers in "Numbers to leave out"'], 'reason': 'the PDF text itself carries ~~ ~~ (rendered as strikethrough)'}],
        'coverageExplained': [{'sentence': 'Q6, Q9, Q24, Q44, Q48, Q49, Q53', 'reason': 'story-map Questions cells are rendered as links ([Q6](/learn/…)); the link URLs break the contiguous match, the text is unchanged'}],
        'verbatimCheck': 'plain-mode fragment p50–52 vs topic; coverage.mjs'})
    print('docs ok')
