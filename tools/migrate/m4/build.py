# build.py [hld|lld] [chapter-number ...] : build topic JSON + ledger + fragments for book chapters
import sys, os, re, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pymupdf
from chapter import *
import chapter as CH

ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
SHORT = {'hld': 'HLD-Book', 'lld': 'LLD-Book'}
GROUP = {'hld': 'HLD Interview Book', 'lld': 'LLD Interview Book'}
SKIP_P = {1, 2}
INTERACTIVE = {  # (book, chapter no): (heading regex after whose section to insert, component, caption)
    ('hld', 9): (r'kafka internals', 'KafkaConsumerGroups', 'Play with partitions and consumers in a group: see how assignment and rebalancing work.'),
    ('hld', 14): (r'hot key', 'HotKeySimulator', 'Simulate a hot key and try the mitigations from this section.'),
    ('hld', 10): (r'outbox', 'OutboxAnimation', 'Step through the transactional outbox: one DB transaction, then a relay publishes.'),
    ('hld', 5): (r'index', 'IndexScanVisual', 'Compare a full scan with an index lookup.'),
    ('lld', 6): (r'deadlock', 'DeadlockSim', 'Run two threads taking locks in opposite order, then fix the lock order.'),
}


def kebab(t, n=7):
    w = re.sub(r'[^a-z0-9]+', ' ', t.lower().replace('×', 'x')).split()
    return '-'.join(w[:n])


def chapters(book):
    doc = pymupdf.open(BOOKS[book])
    toc = doc.get_toc()
    l1 = [(i, t) for i, t in enumerate(toc) if t[0] == 1]
    out = []
    for j, (i, (l, title, p)) in enumerate(l1):
        if p in SKIP_P: continue
        e = (l1[j + 1][1][2] - 1) if j + 1 < len(l1) else doc.page_count
        kids = [t for t in toc[i + 1:(l1[j + 1][0] if j + 1 < len(l1) else len(toc))]]
        # chapter number from page label
        lab = ''.join(s['text'] for b in doc[p - 1].get_text('dict')['blocks'] for ln in b.get('lines', []) for s in ln['spans'] if 55 < s['bbox'][1] < 75).replace(' ', '')
        m = re.search(r'CHAPTER(\d+)', lab); d = re.search(r'DESIGN(\d+)', lab)
        no = int(m.group(1)) if m else (20 + int(d.group(1)) if d else 0)
        out.append({'book': book, 'no': no, 'title': title.strip(), 'p0': p, 'p1': e, 'kids': kids, 'label': lab})
    return out


def slug_of(c):
    if c['book'] == 'lld' and c['no'] == 15: return 'parking-lot'
    k = kebab(c['title'])
    return f"book-{c['no']:02d}-{k}" if c['book'] == 'hld' else f"{c['no']:02d}-{k}"


def unbold(m):
    m = m.strip()
    if m.startswith('**') and m.endswith('**') and m.count('**') == 2: return m[2:-2]
    return m


def plain(m):
    return re.sub(r'\\(.)', r'\1', re.sub(r'\*\*|`', '', m)).strip()


def hid(t, seen):
    b = kebab(plain(t), 8) or 'section'
    k, n = b, 2
    while k in seen: k = f'{b}-{n}'; n += 1
    seen.add(k); return k


def li_md(it):
    r0 = [s for s in it['rows'][0] if s.t.strip()]
    mk = r0[0].t.strip()
    body = item_md(it, strip_first=True) if mk != '☐' and not mk.startswith('☐ ') else item_md(it)
    if mk == '•': return '- ' + body
    if mk.startswith('☐'): return '- ' + body
    return f'{mk} {body}'


def items_to_md(items, ctx):
    """paragraph/list/label items -> markdown string (lists joined by newline)"""
    parts = []
    pend = None
    for it in items:
        k = it['kind']
        if k == 'li':
            s = li_md(it)
            if parts and parts[-1][0] == 'li': parts[-1][1].append(s)
            else: parts.append(['li', [s]])
            continue
        if k == 'label':
            t = label_title(it['rows'][0][0].t)
            body = item_md(it, strip_first=True)
            if body: parts.append(['p', [f'**{t}:** {body}']])
            else: pend = t
            continue
        if k == 'code':
            code = code_from_rows(it['rows'])
            parts.append(['p', ['```' + ctx.get('lang', 'java') + '\n' + code + '\n```']]); continue
        m = item_md(it)
        if k == 'cap': m = f'*{plain(m)}*'
        if pend: m = f'**{pend}:** {m}'; pend = None
        parts.append(['p', [m]])
    if pend: parts.append(['p', [f'**{pend}:**']])
    return '\n\n'.join('\n'.join(x[1]) for x in parts)


def code_lang(book, code, caption):
    if caption and caption.lower().startswith('output'): return 'text'
    if re.match(r'\s*(CREATE|SELECT|INSERT|UPDATE|ALTER|BEGIN|WITH)\b', code): return 'sql'
    if book == 'lld': return 'java'
    if re.search(r'\b(class|interface|public|void|import)\b.*[;{]', code): return 'java'
    return 'text'


def code_block(book, rows, src):
    head = [r for r in rows if any(s.font == 'DejaVu-Sans-Mono-Bold' for s in r)]
    body = [r for r in rows if r not in head and all((s.mono and s.size <= 7.25) or not s.t.strip() for s in r)]
    other = [r for r in rows if r not in head and r not in body]
    cap = None
    if head:
        h = head[0]
        bits = [s.t.strip() for s in h if s.mono and s.t.strip()]
        badge = [label_title(s.t) for s in h if not s.mono and s.t.strip()]
        name = bits[0] if bits else ''
        if name == 'OUTPUT': name = 'Output'
        cap = ' — '.join(bits[:1] and [name] + bits[1:] + badge)
    code = code_from_rows(body)
    return {'type': 'code', 'lang': code_lang(book, code, cap), **({'caption': cap} if cap else {}), 'code': code, 'sources': src}, other


def build(c):
    book, short = c['book'], SHORT[c['book']]
    CH.LOG.clear(); WRAPS.clear()
    els = chapter_elements(book, c['p0'], c['p1'])
    l2 = {re.sub(r'\W', '', t[1].lower()) for t in c['kids'] if t[0] == 2}
    slug = slug_of(c)
    learn, questions, seen = [], [], set()
    src = lambda p: [f'pdf:{short}#p{p}']
    meta, lead = [], []
    pend_md = []  # (items, page)
    decisions = []
    title_skipped = False

    def flush():
        if pend_md:
            md = items_to_md([i for i, _ in pend_md], {'lang': 'java' if book == 'lld' else 'text'})
            if md.strip(): learn.append({'type': 'markdown', 'md': md, 'sources': src(pend_md[0][1])})
            pend_md.clear()

    for e in els:
        pg = e['page']
        if e['el'] == 'item':
            it = e['item']; k = it['kind']
            if k == 'meta' and pg == c['p0']: meta.append(plain(item_md(it))); continue
            if k == 'lead' and pg == c['p0']: lead.append(item_md(it)); continue
            if k == 'h':
                txt = unbold(item_md(it))
                if not title_skipped and pg == c['p0'] and it['rows'][0][0].size >= 20:
                    title_skipped = True; continue
                flush()
                lvl = 2 if re.sub(r'\W', '', plain(txt).lower()) in l2 or it['rows'][0][0].font.startswith('Lora') else 3
                if book == 'hld' and lvl == 3 and it['rows'][0][0].font == 'Inter-Bold': lvl = 2
                learn.append({'type': 'heading', 'level': lvl, 'text': plain(txt), 'id': hid(txt, seen), 'sources': src(pg)}); continue
            if k == 'cap' and not pend_md and learn and learn[-1].get('_diagram'):
                learn[-1]['md'] += f'\n\n*{plain(item_md(it))}*'; continue
            if k == 'code':
                flush(); b, _ = code_block(book, it['rows'], src(pg)); learn.append(b); continue
            if k == 'diag':
                flush(); labels = diagram_labels([s for r in it['rows'] for s in r])
                learn.append({'type': 'markdown', 'md': '**Diagram** (labels as drawn): ' + ' · '.join(esc(l) for l in labels), 'sources': src(pg), '_diagram': True}); continue
            if k in ('qhead', 'qmeta'):
                LOG.append(('stray-q-item', pg, item_md(it)[:60]))
            pend_md.append((it, pg)); continue
        flush()
        if e['el'] == 'table':
            rows = e['rows']
            hdr = [plain(h) for h in e['headers']] if e['headers'] else []
            rows = [[unbold(x) if j == 0 else x for j, x in enumerate(r)] for r in rows]
            if c['title'].startswith('Index of interviewer') or c['title'].startswith('Master question bank'):
                for r in rows:
                    rec = dict(zip(hdr, r))
                    qid = plain(r[0])
                    q = {'id': 'q-' + kebab(qid or str(len(questions) + 1)), 'q': plain(r[1]) if len(r) > 1 else plain(r[0])}
                    rest = [f'**{h}:** {plain(v)}' for h, v in zip(hdr[2:], r[2:]) if v]
                    q['a'] = ' · '.join(rest)
                    if 'Level' in rec: q['difficulty'] = {'Basic': 'core', 'Intermediate': 'intermediate', 'Advanced': 'advanced'}.get(plain(rec['Level']), 'core')
                    if 'Pri' in rec and rec['Pri']: q['priority'] = plain(rec['Pri'])
                    q['number'] = qid; q['sources'] = src(pg); q['origin'] = 'source'
                    questions.append(q)
                continue
            if not hdr:
                hdr = [''] * len(rows[0]) if rows else []
            learn.append({'type': 'table', 'headers': hdr, 'rows': rows, 'sources': src(pg)}); continue
        if e['el'] == 'code':
            b, other = code_block(book, e['_rows'], src(pg)); learn.append(b)
            if other:
                md = items_to_md(items_from_rows(other), {})
                if md: learn.append({'type': 'markdown', 'md': md, 'sources': src(pg)})
            continue
        if e['el'] == 'diagram':
            md = '**Diagram** (labels as drawn): ' + ' · '.join(esc(l) for l in e['labels'])
            if e['extra']: md += '\n\n' + items_to_md(e['extra'], {})
            learn.append({'type': 'markdown', 'md': md, 'sources': src(pg), '_diagram': True}); continue
        items = e['items']
        if e['el'] == 'callout' and pg == c['p0'] and items and all(i['kind'] in ('lead', 'meta', 'h') for i in items):
            for i in items:
                if i['kind'] == 'lead': lead.append(item_md(i))
                elif i['kind'] == 'meta': meta.append(plain(item_md(i)))
            continue
        if e['el'] == 'hbox':
            h = items[0]
            txt = plain(md_inline(join_lines([[s for s in r if not (s.font == 'Inter-Bold' and s.size == 6.0)] for r in h['rows']])))
            pri = [s.t.strip() for r in h['rows'] for s in r if s.font == 'Inter-Bold' and s.size == 6.0 and s.t.strip()]
            learn.append({'type': 'heading', 'level': 2, 'text': txt + (f' · {pri[0]}' if pri else ''), 'id': hid(txt, seen), 'sources': src(pg)})
            if len(items) > 1:
                md = items_to_md(items[1:], {})
                if md: learn.append({'type': 'markdown', 'md': md, 'sources': src(pg)})
            continue
        if e['el'] == 'probe':
            qi = items[0]
            q = item_md(qi, strip_first=True)
            j = 1
            while j < len(items) and items[j]['kind'] == 'p' and all(s.color == 'ffffff' for s in items[j]['rows'][0] if s.t.strip()):
                q += ' ' + item_md(items[j]); j += 1
            ans = items[j:]
            if ans and ans[0]['kind'] == 'label' and ans[0]['rows'][0][0].t.strip() == 'YOU':
                first = item_md(ans[0], strip_first=True)
                rest = items_to_md(ans[1:], {'lang': 'text'})
                md = '**You:** ' + (first + '\n\n' + rest if first else rest)
            else:
                md = items_to_md(ans, {})
            learn.append({'type': 'callout', 'variant': 'interview', 'title': plain(q), 'md': md.strip(), 'sources': src(pg)}); continue
        if e['el'] == 'q':
            qi = items[0]
            qid = qi['rows'][0][0].t.strip()
            qt = plain(item_md(qi, strip_first=True))
            j = 1; pri = lvl = None
            parts = []
            while j < len(items) and items[j]['kind'] == 'qmeta':
                mt = plain(item_md(items[j])); m = re.match(r'(P\d)\s*·\s*(\w+)', mt)
                if m: pri, lvl = m.group(1), m.group(2).lower()
                j += 1
            rest = items[j:]
            # code header rows inside answer (classified p with Mono-Bold)
            md = items_to_md(rest, {'lang': 'java' if book == 'lld' else 'text'})
            questions.append({'id': f"q-{slug}-{qid.lower().replace('.', '-')}", 'number': qid, 'q': qt, 'a': md,
                              'difficulty': {'basic': 'core', 'intermediate': 'intermediate', 'advanced': 'advanced'}.get(lvl, 'intermediate'),
                              **({'priority': pri} if pri else {}), 'sources': [f'pdf:{short}#{qid}', f'pdf:{short}#p{pg}'], 'origin': 'source'})
            continue
        if e['el'] == 'callout':
            t = None
            if items and items[0]['kind'] == 'label' and not item_md(items[0], strip_first=True):
                t = label_title(items[0]['rows'][0][0].t); items = items[1:]
            elif items and items[0]['kind'] == 'label':
                t = label_title(items[0]['rows'][0][0].t)
                items = [dict(items[0], kind='p', rows=[[s for s in items[0]['rows'][0] if s is not items[0]['rows'][0][0]]] + items[0]['rows'][1:])] + items[1:]
            md = items_to_md(items, {'lang': 'java' if book == 'lld' else 'text'})
            v = VARIANT.get((t or '').lower(), 'note')
            b = {'type': 'callout', 'variant': v, **({'title': t} if t else {}), 'md': md, 'sources': src(pg)}
            learn.append(b); continue
    flush()
    # captions following diagrams already merged; strip helper keys
    for b in learn: b.pop('_diagram', None)
    # drop heading of a section that only held Q boxes (they move to questions[])
    out = []
    for i, b in enumerate(learn):
        nxt = learn[i + 1] if i + 1 < len(learn) else None
        if b['type'] == 'heading' and questions and (nxt is None or (nxt['type'] == 'heading' and nxt['level'] <= b['level'])) and re.search(r'question|follow-up', b['text'], re.I):
            decisions.append({'action': 'moved', 'item': f"heading “{b['text']}”", 'to': 'questions[]', 'reason': 'section held only numbered Q boxes; they are the topic questions (same as parking-lot)'})
            continue
        out.append(b)
    learn = out
    # chapter header callout
    mt = [m for m in meta]
    title = fmt_label(c['label'])
    head = {'type': 'callout', 'variant': 'note', 'title': title, 'md': ' '.join(lead), 'sources': src(c['p0'])}
    learn.insert(0, head)
    # interactive
    key = (book, c['no'])
    if key in INTERACTIVE:
        rx, comp, cap = INTERACTIVE[key]
        idx = None
        hs = [i for i, b in enumerate(learn) if b['type'] == 'heading']
        for i in hs:
            if re.search(rx, learn[i]['text'], re.I):
                nxt = next((j for j in hs if j > i and learn[j]['level'] <= learn[i]['level']), len(learn))
                idx = nxt; break
        if idx is not None:
            learn.insert(idx, {'type': 'interactive', 'component': comp, 'props': {}, 'caption': cap, 'origin': 'authored'})
        else:
            LOG.append(('interactive-not-placed', comp))
    return slug, learn, questions, decisions


def fmt_label(lab):
    s = lab.replace(' ', '')
    m = re.match(r'PART(\d+)·CHAPTER(\d+)', s)
    if m: return f'Part {m.group(1)} · Chapter {m.group(2)}'
    m = re.match(r'CHAPTER(\d+)(P\d)?(.*)$', s)
    if m:
        bits = [f'Chapter {m.group(1)}'] + ([m.group(2)] if m.group(2) else [])
        rest = m.group(3).replace('MIN', ' min').replace('INTERVIEWKIT', 'Interview kit').replace('ONGOING', 'ongoing')
        rest = re.sub(r'^([A-Z])([A-Z]+)', lambda x: x.group(1) + x.group(2).lower(), rest)
        if rest: bits.append(rest.replace('·', ' · '))
        return ' · '.join(bits)
    m = re.match(r'DESIGN(\d+)', s)
    if m: return f'Design {m.group(1)}'
    if s.startswith('STARTHERE'): return 'Start here'
    return lab


def words(t): return len(re.findall(r"[A-Za-z0-9]+", t))


def write(c, slug, learn, qs, dec):
    from revise import derive
    book, short = c['book'], SHORT[c['book']]
    subj = book
    path = f'{ROOT}/src/content/topics/{subj}/{slug}.json'
    pr = f"pp.{c['p0']}–{c['p1']}" if c['p1'] > c['p0'] else f"p.{c['p0']}"
    lab = fmt_label(c['label']).split(' · P')[0]
    srcs = [{'id': f"pdf:{short}#p{c['p0']}-{c['p1']}", 'title': f"{GROUP[book]} — {lab} {c['title']} ({pr})"}]
    if slug == 'parking-lot':
        t = json.load(open(path)); t['group'] = GROUP[book]; t['order'] = c['no']
        json.dump(t, open(path, 'w'), indent=2, ensure_ascii=False); return path
    head = learn[0]
    summ = re.sub(r'\s+', ' ', head['md']).strip()
    part = 1 if book == 'hld' and c['no'] <= 12 else 2 if book == 'hld' and c['no'] <= 19 else 3
    diff = ('core' if c['no'] <= 12 else 'intermediate' if c['no'] <= 20 else 'advanced') if book == 'hld' else ('core' if c['no'] <= 6 else 'intermediate')
    m = re.search(r'(\d+) min', head.get('title', ''))
    alltext = json.dumps(learn, ensure_ascii=False) + json.dumps(qs, ensure_ascii=False)
    est = int(m.group(1)) if m else max(5, round(words(alltext) / 180))
    tid = f"{book}.book.{slug.replace('book-', '')}"
    topic = {'id': tid, 'subject': subj, 'slug': slug, 'title': c['title'],
             'summary': summ.split('. ')[0].rstrip('.') + '.' if summ else c['title'], 'group': GROUP[book], 'order': c['no'],
             'difficulty': diff, 'estMinutes': {'learn': est, 'revise': 2}, 'origin': 'source',
             'tags': [book, 'book'] + ([f'part-{part}'] if book == 'hld' else []),
             'sources': srcs, 'related': [], 'learn': learn, 'questions': qs}
    topic['revise'] = derive(topic)
    json.dump(topic, open(path, 'w'), indent=2, ensure_ascii=False)
    # fragments: raw page text (pdftotext -layout) for the chapter page range
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    os.makedirs(fd, exist_ok=True)
    fn = f"pdf_{short}_p{c['p0']}-{c['p1']}.layout.txt"
    # page body only (running header y<38 and footer y>805 cropped away, as in the topic)
    raw = ''.join(subprocess.run(['pdftotext', '-layout', '-f', str(p), '-l', str(p), '-x', '0', '-y', '38', '-W', '596', '-H', '767', BOOKS[book], '-'], capture_output=True, text=True).stdout for p in range(c['p0'], c['p1'] + 1))
    open(f'{fd}/{fn}', 'w').write(raw)
    nb = len(learn); ncode = sum(1 for b in learn if b['type'] == 'code')
    led = {'topic': tid, 'unit': f"{GROUP[book]} level-1 outline chapter “{c['title']}” ({pr}), 1:1",
           'sourcesRead': [{'id': srcs[0]['id'], 'fragments': nb + len(qs), 'words': words(raw)}],
           'decisions': dec + [
               {'action': 'kept-structure', 'reason': 'level-2 outline entries → h2 headings; tables → table blocks; INTERVIEWER/YOU probe boxes → callout variant interview (exact text); labelled boxes → callouts titled with the box label; code rebuilt from glyph x-positions (indentation), page-width wraps rejoined; diagrams → their drawn text labels in drawing order + the printed caption'},
               {'action': 'removed', 'item': 'running page header/footer (book title, chapter name, page number)', 'reason': 'page furniture'},
           ] + ([{'action': 'added', 'item': b['component'], 'origin': 'authored', 'reason': 'existing island that fits this chapter'} for b in learn if b['type'] == 'interactive']),
           'coverageExplained': [],
           'verbatimCheck': f"words: PDF pages {words(raw)} vs topic learn+questions {words(alltext)}; {nb} blocks ({ncode} code), {len(qs)} questions; node tools/coverage.mjs {slug}"}
    lp = f'{ROOT}/content/_audit/ledger/{slug}.json'
    if os.path.exists(lp):
        old = json.load(open(lp)); led['coverageExplained'] = old.get('coverageExplained', [])
    json.dump(led, open(lp, 'w'), indent=2, ensure_ascii=False)
    return path


if __name__ == '__main__':
    book = sys.argv[1]
    want = [int(x) for x in sys.argv[2:]]
    for c in chapters(book):
        if want and c['no'] not in want: continue
        slug, learn, qs, dec = build(c)
        write(c, slug, learn, qs, dec)
        print(slug, len(learn), len(qs), [l for l in CH.LOG if l[0] != 'region-cont'], len(WRAPS))
