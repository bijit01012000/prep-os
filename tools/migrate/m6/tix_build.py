import sys, json, re, subprocess
sys.path.insert(0, '.')
from styled import load, join, fix_md
from common6 import *
from pdd_build import qcue, first_sentence
PDF = "/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/INTERVIEW_QA_COMPLETE_260914_120630 (1)_261105_174741.pdf"
SRC = 'pdf:Tixolve-QA'; G = 'Tixolve Interview Prep'
L = [r for r in load(PDF, footer_y=800) if r['p'] >= 2]
paras = []
for r in L:
    if r['s'] >= 14: kind = 'title'
    elif r['s'] == 10.1: kind = 'sub'
    elif r['mono'] and not r.get('bullet') and abs(r['x'] - 51.4) > 30: kind = 'cont'
    elif r.get('bullet'): kind = 'num' if 'num' in r else 'bullet'
    else: kind = 'text'
    prev = paras[-1] if paras else None
    isq = r['t'].startswith('Q:')
    cont = False
    if prev and kind in ('text', 'cont') and not isq and prev['kind'] in ('text', 'bullet', 'num'):
        gap = r['y'] - prev['ly'] if r['p'] == prev['lp'] else None
        if gap is not None and (-2 < gap < 14.6) and not (abs(gap) < 2 and r['x'] < prev['x'] + 20): cont = True
        if gap is None and r['p'] == prev['lp'] + 1 and (not re.search(r'[.?!:"”)]$', prev['t']) or re.match(r'[a-z(`]', r['t'])): cont = True
    if cont:
        prev['t'] = join(prev['t'], r['t']); prev['md'] = join(prev['md'], r['md']); prev['ly'] = r['y']; prev['lp'] = r['p']
    else:
        paras.append(dict(kind='text' if kind == 'cont' else kind, t=r['t'], md=r['md'], p=r['p'], y=r['y'], x=r['x'], ly=r['y'], lp=r['p'], num=r.get('num'), s=r['s']))
for p in paras: p['md'] = fix_md(p['md']); p['t'] = re.sub(r'\s+', ' ', p['t']).strip()
# sections
secs = []; cur = {'title': 'intro', 'paras': []}; secs.append(cur)
for p in paras:
    if p['kind'] == 'sub' and re.match(r'\d+\. ', p['t']): cur = {'title': p['t'], 'paras': []}; secs.append(cur); continue
    cur['paras'].append(p)
intro = secs[0]; secs = secs[1:]
assert len(secs) == 21, len(secs)
plain = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout.replace('\x0c', '').split('\n')
def clean(lines): return '\n'.join(l for l in lines if not (re.fullmatch(r'\s*\d{1,2}\s*', l) or l.strip() == 'Tixolve — Interview Prep')).strip()
starts = [max(i for i, l in enumerate(plain) if l.strip() == s['title']) for s in secs] + [len(plain)]
i_toc = next(i for i, l in enumerate(plain) if l.strip() == 'Table of Contents')
old6 = json.load(open(f'{ROOT}/src/content/topics/tixolve/outbox-dual-write.json'))

def build(n, s):
    title = s['title']; name = title.split('. ', 1)[1]
    slug = 'outbox-dual-write' if n == 6 else f's{n:02d}-{kebab(name.replace("&", "and"))}'
    tid = old6['id'] if n == 6 else f'tixolve.qa.{slug}'
    src = f'{SRC}#s{n}'
    learn = [{'type': 'heading', 'level': 2, 'text': title, 'id': kebab(title), 'sources': [src]}]
    qs = []; pre = []; ps = s['paras']; i = 0
    while i < len(ps):
        p = ps[i]
        rf = (n == 21 and p['kind'] == 'bullet' and p['md'].startswith(('**', '`')))
        if p['md'].startswith('**Q:') or rf:
            m = re.match(r'^(?:\*\*(?:Q:\s*)?((?:[^*]|\*(?!\*))*?)\*\*)?((?:\s*`[^`]*`\s*(?:\*\*(?:[^*]|\*(?!\*))*?\*\*)?)*)\s*(.*)$', p['md'], re.S)
            q = ((m.group(1) or '') + ' ' + m.group(2).replace('**', '')).strip()
            q = re.sub(r'\s+([.,?;:])', r'\1', re.sub(r'\s+', ' ', q)); a = m.group(3).strip()
            if n == 21 and not a.strip(): pass
            j = i + 1; extra = []
            while j < len(ps) and not ps[j]['md'].startswith('**Q:') and not (n == 21 and ps[j]['kind'] == 'bullet' and ps[j]['md'].startswith(('**', '`'))) and not (ps[j]['md'].startswith('*Grounded')):
                extra.append(ps[j]); j += 1
            if extra: a = (a + '\n\n' if a else '') + '\n\n'.join(b['md'] for b in paras_to_blocks(extra, src))
            qq = {'id': f's{n}-q{len(qs) + 1:02d}', 'q': q, 'a': a, 'difficulty': 'intermediate', 'sources': [f'{src}-q{len(qs) + 1}'], 'origin': 'source'}
            c = qcue(a)
            if c: qq['cue'] = c
            qs.append(qq); i = j; continue
        if p['md'].startswith('*Grounded'):
            p = dict(p, md=re.sub(r'\s+([,.)])', r'\1', re.sub(r'(?<![*`])\*(?!\*)', '', p['md'])).replace('( `', '(`'))
        pre.append(p); i += 1
    if n == 1:
        learn = [{'type': 'markdown', 'sources': [f'{SRC}#intro'], 'md': '\n\n'.join(b['md'] for b in paras_to_blocks([p for p in intro['paras'] if p['kind'] != 'sub' and not (p['kind'] == 'num' and p['p'] == 2 and p['y'] > 240 and p['y'] < 560)], f'{SRC}#intro'))}] + learn
    learn += paras_to_blocks(pre, src)
    if n == 7:
        learn.append({'type': 'interactive', 'component': 'KafkaConsumerGroups', 'props': {}, 'origin': 'authored',
                      'caption': 'Partitions, one consumer group per consuming service, and ordering within a partition — the model behind the answers below.'})
    if n == 8:
        learn.append({'type': 'interactive', 'component': 'RagPipeline', 'props': {}, 'origin': 'authored',
                      'caption': 'The two RAG phases — ingest (parse → chunk → embed → store) and query (retrieve → prompt → generate with citations) — that §8–§10 walk through.'})
    if n == 6:
        learn.append(next(b for b in old6['learn'] if b.get('component') == 'OutboxAnimation'))
    must = [f"{q['q']} → {short_hook(first_sentence(q['a']), 14)}" for q in qs][:12]
    revise = old6['revise'] if n == 6 else {'mustKnow': must, 'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [],
              'topQuestions': [{'q': q['q'], 'a': first_sentence(q['a'])} for q in qs[:5]],
              'memoryCue': (qs[0]['cue']['hook'] if qs and qs[0].get('cue') else name),
              'sheet': [f"{q['q']} → {first_sentence(q['a'])}" for q in qs[:4]]}
    t = {'id': tid, 'subject': 'tixolve', 'slug': slug, 'title': f'{n}. {name}', 'group': G, 'order': n,
         'summary': f'Tixolve interview Q&A §{n} — {name}: {len(qs)} questions with spoken answers.' if n != 6 else old6['summary'],
         'difficulty': 'intermediate', 'estMinutes': {'learn': max(4, sum(words(q['a']) for q in qs) // 160), 'revise': 1},
         'origin': 'source', 'tags': ['tixolve', kebab(name.replace('&', 'and'))[:30]],
         'sources': [{'id': src, 'title': f'Tixolve Interview Q&A — {title}'}], 'related': (['tixolve.qa.s01-project-and-elevator-pitch', 'tixolve.qa.s07-kafka-and-event-driven', 'tixolve.qa.s08-ai-rag-ingestion'] + [r for r in old6['related'] if r.startswith('hld.')]) if n == 6 else [],
         'learn': learn, 'questions': qs, 'revise': revise}
    write_topic('tixolve', t)
    frag = clean(plain[starts[n - 1]:starts[n]])
    if n == 1: frag = clean(plain[next(i for i, l in enumerate(plain) if l.strip().startswith('A master list')):i_toc]) + '\n\n' + frag
    write_frag(slug, f'Tixolve-QA_s{n}.txt', frag, clear=True)
    dec = [{'action': 'moved', 'items': [f'{len(qs)} Q&As'], 'reason': 'Q&A PDF → questions[] (practice mode), verbatim; bullets/lists after a question stay in its answer'},
           {'action': 'dropped-furniture', 'items': ['page numbers', 'running footer "Tixolve — Interview Prep"'], 'reason': 'page furniture'}]
    if n == 1: dec.append({'action': 'included', 'items': ['page-2 preamble + "The system in one line"'], 'reason': 'document preamble lives with §1; Table of Contents dropped (each section is its own topic)'})
    if n == 6: dec.append({'action': 'rebuilt-v3', 'items': ['§6 only (removed §1 context — now in s01 topic)', 'kept id/slug, OutboxAnimation, approved revise'], 'reason': 'one topic per section'})
    if n in (7, 8): dec.append({'action': 'interactive', 'items': ['KafkaConsumerGroups' if n == 7 else 'RagPipeline'], 'reason': 'matches the section (consumer groups/partitions; RAG ingest + query pipeline)'})
    if n == 21: dec.append({'action': 'mapped', 'items': ['rapid-fire bullets → questions (bold term = q, rest = a)'], 'reason': 'each bullet is a question with its answer'})
    write_ledger(slug, {'topic': tid, 'sourcesRead': [{'id': src, 'fragments': 1, 'words': words(frag)}], 'decisions': dec,
                        'verbatimCheck': f'plain-mode fragment ({words(frag)} words) vs topic; coverage.mjs'})
    return slug, len(qs), sum('cue' in q for q in qs)
if __name__ == '__main__':
    for n, s in enumerate(secs, 1): print(build(n, s))
