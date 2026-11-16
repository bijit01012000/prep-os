import json, os, re, sys
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
SITE = 'https://bijit01012000.github.io/java-full-course-notes/'
A = {'origin': 'authored'}

def H(text, id, level=2): return {'type': 'heading', 'level': level, 'text': text, 'id': id, **A}
def M(md): return {'type': 'markdown', 'md': md.strip(), **A}
def C(lang, code, caption=None):
    b = {'type': 'code', 'lang': lang, 'code': code.strip('\n'), **A}
    if caption: b['caption'] = caption
    return b
def CO(variant, title, md): return {'type': 'callout', 'variant': variant, 'title': title, 'md': md.strip(), **A}
def TB(headers, rows): return {'type': 'table', 'headers': headers, 'rows': rows, **A}
def CMP(items, title=None):
    b = {'type': 'compare', 'items': [{'label': l, 'md': m.strip()} for l, m in items], **A}
    if title: b['title'] = title
    return b
def ST(items, title=None):
    b = {'type': 'steps', 'items': [{'title': t, 'md': m.strip()} for t, m in items], **A}
    if title: b['title'] = title
    return b
def EX(title, blocks): return {'type': 'expandable', 'title': title, 'blocks': blocks, **A}
def I(component, caption): return {'type': 'interactive', 'component': component, 'props': {}, 'caption': caption, **A}
def SEE(md): return M('See also: ' + md)

def Q(id, q, a, kw, hook, icon='list', fu=(), diff='core', code=None):
    d = {'id': id, 'q': q, 'a': a.strip(), 'followUps': list(fu), 'difficulty': diff, 'origin': 'authored',
         'cue': {'keywords': kw, 'hook': hook, 'icon': icon, 'origin': 'authored'}}
    if code: d['code'] = [{'lang': l, 'code': c.strip('\n')} for l, c in code]
    return d

def src(id, title, url=None):
    d = {'id': id, 'title': 'See also: ' + title + ' (linked, not copied)'}
    if url: d['url'] = url
    return d

def build(T, overlaps):
    errs = []
    for k in ('group', 'order'):
        if k not in T: errs.append('missing ' + k)
    qs = T['questions']
    if not 6 <= len(qs) <= 12: errs.append(f'{len(qs)} questions')
    ids = set()
    for q in qs:
        if q['id'] in ids: errs.append('dup id ' + q['id'])
        ids.add(q['id'])
        for kw in q['cue']['keywords']:
            if kw not in q['a']: errs.append(f"{q['id']}: kw '{kw}' not in answer")
        if len(q['cue']['hook'].split()) > 12: errs.append(f"{q['id']}: hook >12 words")
    mk = len(T['revise']['mustKnow'])
    if not 5 <= mk <= 12: errs.append(f'mustKnow {mk}')
    if not 3 <= len(T['revise']['sheet']) <= 6: errs.append('sheet size')
    if errs:
        print('ERRORS', T['slug'], errs); sys.exit(1)
    T.setdefault('revise', {})['origin'] = 'authored'
    p = f"{ROOT}/src/content/topics/{T['subject']}/{T['slug']}.json"
    with open(p, 'w') as f: json.dump(T, f, indent=2, ensure_ascii=False); f.write('\n')
    json.load(open(p))
    led = {'topic': T['id'], 'origin': 'authored', 'sourcesRead': [],
           'overlapChecks': [{'source': s, 'covers': c, 'action': a} for s, c, a in overlaps],
           'decisions': [{'action': 'linked', 'to': s, 'reason': 'source covers this; one-line See-also note, no text copied'} for s, c, a in overlaps if a.startswith('see-also')],
           'verbatimCheck': 'N/A — fully authored; no source text copied (overlaps linked via See-also notes).'}
    lp = f"{ROOT}/content/_audit/ledger/{T['slug']}.json"
    with open(lp, 'w') as f: json.dump(led, f, indent=2, ensure_ascii=False); f.write('\n')
    words = len(json.dumps(T['learn']).split())
    print(f"OK {T['slug']}: {len(T['learn'])} blocks, {len(qs)} Qs, ~{words} words")
    mark(T['slug'])

def mark(slug):
    p = f'{ROOT}/docs/migration/m7.md'
    s = open(p).read()
    s = re.sub(r'- \[ \] ([^\n]*\b' + re.escape(slug) + r'\b)', r'- [x] \1', s)
    open(p, 'w').write(s)

def base(subject, area, slug, title, summary, group, order, tags, sources, related, diff='intermediate', learn_min=20):
    return {'id': f'{subject}.{area}.{slug}', 'subject': subject, 'slug': slug, 'title': title, 'summary': summary,
            'difficulty': diff, 'estMinutes': {'learn': learn_min, 'revise': 2}, 'origin': 'authored',
            'group': group, 'order': order, 'tags': tags, 'sources': sources, 'related': related}
