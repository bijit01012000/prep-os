import sys, json, re, subprocess
sys.path.insert(0, '.')
from pdd_parse import parse
from common6 import *
PDF = "/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/Bijit_Sahu_Project_Deep_Dive_dark (1)_261105_174740.pdf"
SRC = 'pdf:Project-Deep-Dive'
G = 'Project Deep Dive'
plain = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout.replace('\x0c', '').split('\n')
def clean(lines):
    return '\n'.join(l for l in lines if not (re.fullmatch(r'\s*\d{1,2}\s*', l) or l.strip() == 'Bijit Sahu')).strip()
idx = lambda s, start=0: next(i for i, l in enumerate(plain) if i >= start and l.strip() == s)
i_p = [idx(f'Part {n} — {t}', 270) for n, t in [(1, 'AutoRCA'), (2, 'Anomaly Detection v2'), (3, 'Distributed Tracing'), (4, 'Infrastructure Observability'), (5, 'Cross-Cutting')]] + [len(plain)]
i_contents = idx('Contents'); i_four = idx('Four systems, explained properly.')

P = parse(PDF, 3)
units = []; cur = {'title': 'How to use it', 'paras': []}; units.append(cur)
for p in P:
    if p['kind'] == 'part': cur = {'title': p['t'], 'paras': []}; units.append(cur); continue
    cur['paras'].append(p)
SL = {1: 'autorca', 2: 'part-2-anomaly-detection-v2', 3: 'part-3-distributed-tracing', 4: 'part-4-infrastructure-observability', 5: 'part-5-cross-cutting'}
IDS = {1: 'projects.work.autorca', 2: 'projects.deep-dive.part-2-anomaly-detection-v2', 3: 'projects.deep-dive.part-3-distributed-tracing', 4: 'projects.deep-dive.part-4-infrastructure-observability', 5: 'projects.deep-dive.part-5-cross-cutting', 0: 'projects.deep-dive.how-to-use'}
CUE = {1: 'Seven boxes, no agent: poll → group → gather → prepare → ask → check → save.',
       2: 'Detect (over-report) → group → verify → alarm: ~900 flags → 2–3 alarms.',
       3: 'Agent → spans → one trace ID → waterfall: the widest bar is the bottleneck.',
       4: 'Estate → cluster → node: "where do I look first?" — installs nothing new.',
       5: 'One platform, not four projects; name the component, the boundary, the dependency.'}
SENT = re.compile(r'(?<=[.?!])\s+(?=[A-Z"“*])')
def first_sentence(md):
    s = SENT.split(re.sub(r'\*\*', '', md))[0]
    return s.strip()
TOKEN = re.compile(r"[\w][\w.,%/+–-]*[\w%]|\w")
def qcue(a):
    kws = []
    for m in re.finditer(r'\*\*(.+?)\*\*', a):
        k = m.group(1).strip(' .:');
        if 1 <= len(k.split()) <= 5 and k not in kws: kws.append(k)
    plain_a = re.sub(r'[*_`]', '', a)
    for w in TOKEN.findall(plain_a):
        if (re.search(r'\d', w) and len(w) > 1 and not re.fullmatch(r'\d', w)) or re.search(r'[a-z][A-Z]|[A-Z]{2,}', w):
            w = w.rstrip('.,')
            if w not in kws and len(kws) < 4 and re.search(r'(?<![\w])' + re.escape(w) + r'(?![\w])', a): kws.append(w)
    if len(kws) < 3:
        for sent in SENT.split(plain_a)[:3]:
            tk = sent.split()
            for x, y in zip(tk, tk[1:]):
                x2, y2 = x.strip('.,;:"“”()'), y.strip('.,;:"“”()')
                if x2 != x.rstrip(',.;:') or not x2 or not y2: continue
                if len(x2) >= 4 and len(y2) >= 4 and x2.lower() not in STOP and y2.lower() not in STOP and x2.isalpha() and y2.isalpha():
                    g = f'{x2} {y2}'
                    if g in a and g not in kws and not any(g in k or k in g for k in kws): kws.append(g); break
            if len(kws) >= 3: break
    kws = [k for k in kws if k in a][:4]
    fs = first_sentence(a)
    hook = short_hook(fs)
    if len(kws) < 2: return None
    return {'keywords': kws, 'hook': hook, 'icon': 'list', 'origin': 'authored'}

def build(n, u):
    slug = SL[n]; src = f'{SRC}#part-{n}'
    paras = u['paras']; learn = []; questions = []; i = 0; sec = None; cat = None; cats = []
    body = []
    while i < len(paras):
        p = paras[i]
        if p['kind'] == 'sub': sec = p['t']; cat = None
        fu = sec and 'Follow-up questions' in sec
        if fu and p['kind'] == 'h3': cat = p['t']; cats.append(cat); i += 1; continue
        if fu and p['kind'] == 'text' and p['md'].startswith('**"'):
            m = re.match(r'\*\*"(.+?)"\*\*\s*(.*)$', p['md'], re.S) or re.match(r'\*\*"(.+?)\*\*\s*(.*)$', p['md'], re.S)
            q, a = m.group(1).rstrip('"'), m.group(2)
            j = i + 1; extra = []
            while j < len(paras) and paras[j]['kind'] not in ('sub', 'h3') and not (paras[j]['kind'] == 'text' and paras[j]['md'].startswith('**"')):
                extra.append(paras[j]); j += 1
            if extra: a = a + '\n\n' + '\n\n'.join(b['md'] for b in paras_to_blocks(extra, src))
            sec_no = sec.split()[0]
            qq = {'id': f'q{sec_no.replace(".", "-")}-{(cat[0].lower() + "-") if cat else ""}{len(questions) + 1:02d}', 'q': q, 'a': a,
                  'difficulty': 'intermediate', 'sources': [f'{SRC}#{sec_no}' + (f'-{cat[0]}' if cat else '')], 'origin': 'source'}
            c = qcue(a)
            if c: qq['cue'] = c
            questions.append(qq); i = j; continue
        body.append(p); i += 1
    # learn blocks; mark follow-up heading with its intro + category list
    blocks = paras_to_blocks(body, src)
    out = []
    for b in blocks:
        out.append(b)
        if b['type'] == 'heading' and 'Follow-up questions' in b['text']:
            fu_sec = b['text']
        if n == 1 and b['type'] == 'code' and 'Monitoring raises alarms' in b['code']:
            out.append({'type': 'interactive', 'component': 'AutoRcaWalkthrough', 'props': {}, 'origin': 'authored',
                        'caption': 'Walk one ticket through the seven boxes: poll → group → evidence → prepare → ask → check → save/post, including the FAILED and NO_DATA paths.'})
    for k, b in enumerate(out):
        if b['type'] == 'heading' and 'Follow-up questions' in b['text']:
            nq = sum(1 for q in questions if q['sources'][0].startswith(f"{SRC}#{b['text'].split()[0]}"))
            ins = [{'type': 'callout', 'variant': 'note', 'origin': 'authored', 'title': f'{nq} follow-up questions → Questions below',
                    'md': (' · '.join(f'**{c}**' for c in cats) + '\n\n' if cats else '') + 'Each question with its spoken answer is in the Questions section (practice mode: answers hidden, reveal, Got it / Again).'}]
            pos = k + 1
            while pos < len(out) and out[pos]['type'] == 'markdown' and out[pos]['md'].startswith('Answers are written'): pos += 1
            out[pos:pos] = ins
            break
    learn = out
    title = u['title']
    heads = [b for b in learn if b['type'] == 'heading' and b['level'] == 2]
    must = []; sheet = []
    def sec_blocks(word):
        for k, b in enumerate(learn):
            if b['type'] == 'heading' and b['level'] == 2 and word in b['text']:
                out = []
                for x in learn[k + 1:]:
                    if x['type'] == 'heading' and x['level'] == 2: break
                    out.append(x)
                return out
        return []
    q30 = [x for x in sec_blocks('30-second') if x['type'] == 'markdown']
    if q30:
        txt = re.sub(r'^>\s?', '', q30[0]['md'], flags=re.M).replace('\n', ' ')
        ss = [x for x in SENT.split(txt) if x.strip()]
        must += ss[:4]; sheet.append(ss[0])
    for b in learn:
        if b['type'] == 'markdown' and b['md'].startswith('**The line to remember:**'):
            must.append(re.sub(r'\*\*', '', b['md'])); sheet.append(re.sub(r'\*\*', '', b['md']))
    wb = [x for x in sec_blocks('whiteboard') if x['type'] == 'markdown']
    for x in wb:
        if re.match(r'^1\. ', x['md']):
            for line in x['md'].split('\n'):
                m = re.match(r'^\d+\. \*\*(.+?)\*\*\s*(.*)$', line)
                if m: must.append(f"{m.group(1).rstrip('.')} — {m.group(2)}" if m.group(2) else m.group(1))
                elif line.strip(): must.append(re.sub(r'^\d+\. ', '', line).replace('**', ''))
        elif x['md'].startswith('> '):
            sheet.append(re.sub(r'^>\s?', '', x['md'], flags=re.M).replace('\n', ' ').strip())
    if len(must) < 5:  # no 30-second / whiteboard: one bullet per section
        for k, b in enumerate(learn):
            if b['type'] == 'heading' and b['level'] == 2:
                nxt = next((x for x in learn[k + 1:] if x['type'] == 'markdown' or (x['type'] == 'heading' and x['level'] == 2)), None)
                if nxt and nxt['type'] == 'markdown':
                    must.append(f"{b['text']} — {first_sentence(nxt['md'].lstrip('> -0123456789.').replace(chr(10), ' '))}")
    sheet += [f"{q['q']} → {first_sentence(q['a'])}" for q in questions[:2]]
    if len(sheet) < 3: sheet += must[:3 - len(sheet)]
    revise = {'mustKnow': must[:12], 'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [],
              'topQuestions': [{'q': q['q'], 'a': first_sentence(q['a'])} for q in questions[:5]],
              'memoryCue': CUE[n], 'sheet': sheet[:6]}
    t = {'id': IDS[n], 'subject': 'projects', 'slug': slug, 'title': title, 'group': G, 'order': n,
         'summary': f'{title} — the whole Part {n} of the Project Deep Dive: ' + ', '.join(h['text'].split(' ', 1)[1] for h in heads[:4]).lower() + ('…' if len(heads) > 4 else '') + (f'; {len(questions)} follow-up questions.' if questions else '.'),
         'difficulty': 'intermediate', 'estMinutes': {'learn': max(10, sum(words(json.dumps(b, ensure_ascii=False)) for b in learn) // 180), 'revise': 2},
         'origin': 'source', 'tags': ['projects', 'deep-dive', kebab(title.split('—')[-1])],
         'sources': [{'id': src, 'title': f'Project Deep Dive — {title}'}],
         'related': ['behavioral.projects.biggest-technical-challenge', 'behavioral.projects.q06-proudest-project'] if n == 1 else [],
         'learn': learn, 'questions': questions, 'revise': revise}
    write_topic('projects', t)
    frag = clean(plain[i_p[n - 1]:i_p[n]])
    write_frag(slug, f'Project-Deep-Dive_part-{n}.txt', frag, clear=True)
    led = {'topic': t['id'], 'sourcesRead': [{'id': src, 'fragments': 1, 'words': words(frag)}],
           'decisions': [{'action': 'moved', 'items': [f'{len(questions)} follow-up Q&As'], 'reason': 'Q&A → questions[] (practice mode); category headings listed in a note under the follow-up heading; text verbatim'},
                         {'action': 'dropped-furniture', 'items': ['page numbers', 'footer name', 'Part heading (→ title)'], 'reason': 'page furniture'}] +
                        ([{'action': 'rebuilt-v3', 'items': ['autorca.json = whole Part 1 (was §1.1–1.3, 1.10, 13 Qs)'], 'reason': 'full migration v3; same id'},
                          {'action': 'kept-verbatim', 'items': ['§1.1 "30 to 90 minutes"'], 'reason': 'résumé says 90–120 min baseline — each source kept verbatim, not reconciled'}] if n == 1 else []),
           'coverageExplained': [{'sentence': c, 'reason': 'follow-up category heading — listed in the note callout'} for c in cats],
           'verbatimCheck': f'plain-mode fragment ({words(frag)} words) vs topic; coverage.mjs'}
    write_ledger(slug, led)
    return slug, len(questions), sum('cue' in q for q in questions)

def build_howto(u):
    slug = 'deep-dive-how-to-use'; src = f'{SRC}#how-to-use'
    learn = [{'type': 'markdown', 'sources': [src], 'md': '**Project Deep Dive** — AutoRCA · Anomaly Detection · Tracing · Infra Observability\n\nFour systems · architecture · trade-offs · 105 drilled follow-ups\n\nEnd-to-end design, plain-language explanations, and the questions an interviewer will use to test whether you understand it\n\nRead the explanation once. Then use the Q&A to practise reasoning, not recall.'}]
    learn += paras_to_blocks(u['paras'], src)
    t = {'id': IDS[0], 'subject': 'projects', 'slug': slug, 'title': 'Project Deep Dive — How to use it', 'group': G, 'order': 0,
         'summary': 'The three levels of each project (30-second, whiteboard, drilled) and the safe ownership framing: name the component, the boundary, the dependency.',
         'difficulty': 'core', 'estMinutes': {'learn': 3, 'revise': 1}, 'origin': 'source', 'tags': ['projects', 'deep-dive', 'method'],
         'sources': [{'id': src, 'title': 'Project Deep Dive — front matter, How to use it, A note on ownership'}], 'related': [IDS[1], IDS[5]],
         'learn': learn, 'questions': [],
         'revise': {'mustKnow': ['Three levels per project: the 30-second version, the whiteboard version, the drilled version.', "Read the explanations once for understanding, then use the Q&A for practice. Don't memorise the Q&A.", 'Documents say "we" — interviewers ask what *you* built.', 'Safe framing: name the component, name the boundary, name the dependency.'],
                    'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [], 'topQuestions': [], 'memoryCue': '30-second → whiteboard → drilled; component · boundary · dependency.',
                    'sheet': ['Name the component, name the boundary, name the dependency.', '30-second → whiteboard → drilled.', 'Fill in the Part 5 ownership table before you use this.']}}
    write_topic('projects', t)
    frag = clean(plain[:i_contents] + plain[i_four:i_p[0]])
    write_frag(slug, 'Project-Deep-Dive_how-to-use.txt', frag, clear=True)
    write_ledger(slug, {'topic': t['id'], 'sourcesRead': [{'id': src, 'fragments': 1, 'words': words(frag)}],
                        'decisions': [{'action': 'dropped-furniture', 'items': ['Contents page (page 2)'], 'reason': 'navigation'}], 'verbatimCheck': 'plain-mode p1 + p3 fragment; coverage.mjs'})

if __name__ == '__main__':
    build_howto(units[0])
    for n in range(1, 6): print(build(n, units[n]))
