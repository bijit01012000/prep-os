# revise.py: derive revise bullets ONLY from the topic's own text — its own revision boxes first
# ("60-second revision", "Points to remember", "The rule", "Memory trick", "How to recall this design",
# "Numbers to quote", wrap-up), then section lead sentences. Manual overrides: revise_overrides.json.
import re, json, os
OV = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'revise_overrides.json')
SKIP_SEC = re.compile(r'interview questions|interviewer (probes|follow-ups)|follow-ups$|^index|question bank', re.I)


def plain(m):
    m = re.sub(r'```.*?```', ' ', m, flags=re.S)
    m = re.sub(r'\\(.)', r'\1', re.sub(r'\*\*|`|(?<!\w)\*|\*(?!\w)', '', m))
    return re.sub(r'\s+', ' ', m).replace(' ,', ',').replace(' .', '.').replace('( ', '(').replace(' )', ')').strip()


def sentences(t):
    return [s for s in re.split(r'(?<=[.!?])\s+(?=[A-Z“"(0-9])', plain(t)) if s]


def clip(s, n=160):
    s = s.strip()
    if len(s) <= n: return s
    cut = s[:n].rsplit(' ', 1)[0].rstrip(',;:—-(')
    return cut + '…'


def first_sentence(t, n=160):
    ss = sentences(t)
    s = ss[0] if ss else plain(t)
    if len(s) < 30 and len(ss) > 1: s = s + ' ' + ss[1]
    return clip(s, n)


def bullets(md):
    return [plain(l[2:]) for l in md.split('\n') if l.startswith('- ')]


def title(b): return (b.get('title') or '').lower()


def derive(topic):
    learn = topic['learn']
    secs = []
    for b in learn[1:]:
        if b['type'] == 'heading' and b['level'] == 2: secs.append([b['text'], []])
        elif secs: secs[-1][1].append(b)
        else: secs.append(['', [b]])
    must = []
    for h, bl in secs:
        if SKIP_SEC.search(h): continue
        name = re.sub(r'^\d+\.\s*', '', re.sub(r' · P\d$', '', h))
        picked = []
        trick = next((b for b in bl if b['type'] == 'callout' and title(b) == 'memory trick'), None)
        ptr = next((b for b in bl if b['type'] == 'callout' and title(b) == 'points to remember'), None)
        rule = next((b for b in bl if b['type'] == 'callout' and title(b) in ('the rule', 'escalate in this order')), None)
        esc_ = next((b for b in bl if b['type'] == 'callout' and title(b) == 'escalate in this order'), None)
        if esc_:
            steps = [plain(m) for m in re.findall(r'^\d+\. \*\*(.+?)\*\*', esc_['md'], re.M)]
            if steps: picked.append(clip(f"{name}: " + ' → '.join(steps), 200))
        if esc_ and picked: pass
        elif trick and ptr:  # pattern section: name — trick; first point
            picked.append(f"{name} — {first_sentence(trick['md'], 120)}")
            bs = bullets(ptr['md'])
            if bs: picked.append(f"{name}: {clip(bs[0], 140)}")
        elif rule:
            picked.append(f"{name}: {first_sentence(rule['md'], 150)}")
        else:
            for b in bl:
                if b['type'] == 'markdown' and not b['md'].startswith('**Diagram'):
                    lines = [l for l in b['md'].split('\n') if l.strip() and not l.startswith('```')]
                    bl_ = [l for l in lines if re.match(r'^(- |\d+\. )?\*\*[^*]{3,70}\*\*', l)]
                    cand = (bl_ or lines or [None])[0]
                    if cand and len(plain(cand)) > 25:
                        s = first_sentence(re.sub(r'^(- |\d+\. )', '', cand), 150)
                        s = re.sub(r'^\d+\.\s+', '', s)
                        picked.append(s if name.lower()[:15] in s.lower() or len(name) > 40 else f'{name}: {s}'); break
                if b['type'] == 'callout' and b['variant'] != 'interview' and title(b) not in ('memory trick',):
                    picked.append(f"{name}: {first_sentence(b['md'], 150)}"); break
                if b['type'] == 'table' and b['rows'] and len(b['rows'][0]) >= 2:
                    r = b['rows'][:3]
                    picked.append(clip(f"{name}: " + '; '.join(f'{clip(plain(x[0]), 40)} → {clip(plain(x[1]), 50)}' for x in r), 150)); break
        must.extend(picked)
    if topic['title'].startswith('Design '):
        must = []
        plan = next((b for b in learn if b['type'] == 'callout' and title(b) == '45-minute plan'), None)
        if plan: must.append(first_sentence(plan['md'], 200))
        for h, bl in secs:
            if re.search(r'capacity', h, re.I):
                for b in bl:
                    if b['type'] == 'markdown' and 'What the numbers tell us' in b['md']:
                        must.append(first_sentence(b['md'][b['md'].index('What the numbers'):], 180)); break
        cur = None
        for b in learn:
            if b['type'] == 'heading' and b['level'] == 3: cur = re.sub(r'^\d+(\.\d+)*\s*', '', b['text']); got = False; continue
            if b['type'] == 'heading' and b['level'] == 2: cur = None; continue
            if cur and not got and b['type'] in ('markdown', 'callout'):
                md = b['md']; m = re.search(r'\*\*Choice:\*\*\s*(.+)', md)
                md = md.split('\n')[0]
                txt = m.group(1) if m else md
                if txt.startswith('**Diagram**'): continue
                must.append(f"{cur}: {first_sentence(re.sub(r'^(- |\d+\. )', '', txt), 140)}"); got = True
            if cur and not got and b['type'] == 'table' and b['rows']:
                ch = [r for r in b['rows'] if 'choice' in plain(' '.join(r)).lower()]
        for h, bl in secs:
            if re.search(r'wrap-up', h, re.I):
                for b in bl:
                    if b['type'] == 'markdown': must += [clip(x, 160) for x in sentences(b['md'])[1:3]]; break
    # pad from any 'points to remember'
    if len(must) < 5:
        for b in learn:
            if b['type'] == 'callout' and title(b) == 'points to remember':
                must += [clip(x, 150) for x in bullets(b['md'])[:5 - len(must)]]
    if len(must) < 5:
        for b in learn:
            if b['type'] == 'callout' and title(b) == '60-second revision':
                must += [clip(x, 150) for x in sentences(b['md'])]
    if len(must) < 5:
        for b in learn:
            if b['type'] == 'callout' and b['variant'] == 'interview' and b['md'].startswith('**You:**') and len(must) < 8:
                must.append(f"{clip(b['title'], 70)} → {first_sentence(b['md'][8:], 110)}")
    if len(must) < 5:
        for q in topic['questions']:
            m = re.search(r'\*\*Trick to remember:\*\*\s*(.+)', q['a'])
            if m and len(must) < 6: must.append(f"{clip(q['q'], 60)} → {first_sentence(m.group(1), 110)}")
    must = [re.sub(r'^: ', '', m) for m in must if len(m) > 20]
    seen = set(); must = [m for m in must if not (m in seen or seen.add(m))][:12]

    sheet, cue = [], None
    for b in learn:
        t = title(b)
        if b['type'] != 'callout': continue
        if t == '60-second revision':
            sheet = [clip(s, 170) for s in sentences(b['md'])][:5] + sheet
            cue = cue or first_sentence(b['md'], 140)
        elif t == 'how to recall this design':
            sheet.append(clip(plain(b['md']), 200)); cue = clip(plain(b['md']), 160)
        elif t in ('numbers to quote', 'the rule'):
            sheet.append(first_sentence(b['md'], 180))
    lead = plain(learn[0]['md'])
    if lead.startswith('Signature moves:') or 'Signature moves:' in lead:
        sheet.insert(0, clip(lead[lead.index('Signature moves:'):], 200))
    for h, bl in secs:
        if re.search(r'wrap-up', h, re.I):
            for b in bl:
                if b['type'] == 'markdown': sheet.append(first_sentence(b['md'], 180)); break
    if not cue:
        tricks = [b for b in learn if b['type'] == 'callout' and title(b) == 'memory trick']
        if tricks: cue = first_sentence(tricks[0]['md'], 140)
    for q in topic['questions']:
        m = re.search(r'\*\*Trick to remember:\*\*\s*(.+)', q['a'])
        if m and len(sheet) < 4: sheet.append(f"{clip(q['q'], 60)} → {first_sentence(m.group(1), 120)}")
        if m and not cue: cue = first_sentence(m.group(1), 140)
    if len(sheet) < 3: sheet += [m for m in must if m not in sheet][:3 - len(sheet)]
    seen = set(); sheet = [s for s in sheet if not (s in seen or seen.add(s))][:6]
    if not cue:
        hs = [re.sub(r'^\d+\.\s*', '', h) for h, _ in secs if h and not SKIP_SEC.search(h)][:6]
        cue = ' → '.join(hs)
    top = []
    for b in learn:
        if b['type'] == 'callout' and b['variant'] == 'interview' and b.get('title') and b['md'].startswith('**You:**'):
            top.append({'q': b['title'], 'a': first_sentence(b['md'][8:], 200)})
    for q in topic['questions']:
        m = re.search(r'\*\*Model answer:\*\*\s*(.+?)(\n\n\*\*|$)', q['a'], re.S)
        if m: top.append({'q': q['q'], 'a': first_sentence(m.group(1), 200)})
    rv = {'mustKnow': must, 'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [],
          'topQuestions': top[:5], 'memoryCue': cue, 'sheet': sheet, 'origin': 'authored',
          'note': "Derived only from this chapter: its own revision boxes (60-second revision, points to remember, the rule, memory tricks, how to recall) and the lead sentence of each section."}
    ov = json.load(open(OV)).get(topic['slug'], {}) if os.path.exists(OV) else {}
    rv.update(ov)
    return rv
