"""M1: site lecture-NN / spring-NN pages -> topic JSON + ledger + fragments (1:1). Adapted from site-v2/build_v2.py."""
import sys, json, re, os, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'site-v2')); sys.path.insert(0, HERE)
import build_v2 as v2
from build_v2 import hb, words, bwords, ftext, clean_text, post, insert_after_section, codes_of, ws, parse, ROOT, BASE
import pages

STOP = {'and', 'the', 'of', 'to', 'in', 'a', 'from', 'vs', 'n', 'plus', '1'}

def first_sentence(md):
    s = re.sub(r'\s+', ' ', md).strip()
    s = re.sub(r'^\*\*[^*]{1,40}:\*\*\s*', '', s)
    m = re.match(r'(.+?[.!?])(\s|$)', s)
    s = m.group(1) if m else s
    s = s[:1].upper() + s[1:]
    return s if len(s) <= 300 else s[:297].rsplit(' ', 1)[0] + '…'

def summary_of(blocks):
    for i, b in enumerate(blocks):
        if b['type'] == 'heading' and 'final summary' in b['text'].lower():
            for x in blocks[i + 1:]:
                if x['type'] == 'markdown' and not x['md'].lstrip().startswith(('-', '1.')): return first_sentence(x['md'])
                if x['type'] == 'heading': break
    for b in blocks:
        if b['type'] == 'markdown' and len(b['md']) > 80: return first_sentence(b['md'])
    return ''

def empty_revise():
    return {'mustKnow': [], 'traps': [], 'compare': [], 'complexity': [], 'codePatterns': [], 'topQuestions': [], 'memoryCue': '', 'sheet': []}

def set_group_order(u):
    tp = f"{ROOT}/src/content/topics/{u['subject']}/{u['slug']}.json"
    t = json.load(open(tp))
    out = {}
    for k, v in t.items():
        out[k] = v
        if k == 'difficulty': out['group'] = u['group']; out['order'] = u['n']
    out['group'] = u['group']; out['order'] = u['n']
    json.dump(out, open(tp, 'w'), indent=2, ensure_ascii=False)
    print(f"{u['slug']}: group/order set ({u['group']}, {u['n']})")

def build(u):
    if u['existing']: return set_group_order(u)
    subj, slug, page = u['subject'], u['slug'], u['page']
    src = 'site:' + page
    tp = f'{ROOT}/src/content/topics/{subj}/{slug}.json'
    p, art, h1 = parse(page)
    ctx = {}; raw = []
    hb.convert(art, raw, ctx)
    blocks = post(raw, src)
    title = ctx.get('title') or h1
    site_codes = [c.rstrip('\n') for c in codes_of(art)]
    out_codes = []
    def gc(bs):
        for b in bs:
            if b['type'] == 'code': out_codes.append(b['code'])
            if b['type'] == 'expandable': gc(b['blocks'])
    gc(blocks)
    assert len(site_codes) == len(out_codes) and all(ws(a) == ws(b) for a, b in zip(site_codes, out_codes)), f'{slug}: code mismatch'
    summary = summary_of(blocks)
    ia = pages.INTERACTIVE.get((subj, u['n'])); pos = None
    if ia:
        ib = {'type': 'interactive', 'component': ia['component'], 'props': {}, 'caption': ia['caption'], 'origin': 'authored'}
        pos = insert_after_section(blocks, ia['after'], ib)
    parts = []; ftext(art, parts)
    frag = clean_text(parts)
    if title: frag = title + '\n\n' + frag
    wsrc = words(frag); wout = bwords(blocks) + words(title)
    rp = os.path.join(HERE, 'revise', slug + '.json')
    revise = json.load(open(rp)) if os.path.exists(rp) else empty_revise()
    for k, v in empty_revise().items(): revise.setdefault(k, v)
    label = (f"Lecture {u['n']:02d}" if subj == 'java' else f"Spring Lecture {u['n']:02d}")
    topic = {
        'id': u['id'], 'subject': subj, 'slug': slug, 'title': title, 'summary': summary,
        'difficulty': 'core', 'group': u['group'], 'order': u['n'],
        'estMinutes': {'learn': max(3, round(wsrc / 200)), 'revise': 2},
        'origin': 'source', 'tags': [w for w in u['short'].split('-') if w not in STOP][:5],
        'sources': [{'id': src, 'title': f'{label} · {title}', 'url': BASE + page}],
        'related': [], 'learn': blocks, 'questions': [], 'revise': revise,
    }
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    if os.path.isdir(fd): shutil.rmtree(fd)
    os.makedirs(fd)
    fname = 'site_' + page.replace('.html', '') + '.txt'
    open(f'{fd}/{fname}', 'w').write(frag)
    nexp = sum(1 for b in blocks if b['type'] == 'expandable')
    dec = [
        {'action': 'kept-all', 'items': [src + ' (whole page)'], 'reason': 'USER RULES v2: page reproduced 1:1, same order, headings/paragraphs/lists/tables/code/callouts as on the site'},
        {'action': 'dropped', 'items': ['page furniture: kicker, readmeta, bookmark/print buttons, TOC nav, pager, qa-tools button text, section-number badges'], 'reason': 'site UI, not content'},
    ]
    if ia: dec.append({'action': 'added-interactive', 'items': [ia['component'] + f' at learn[{pos}], after section #' + ia['after']], 'reason': 'allowed addition (§0 rule 3a)'})
    if nexp: dec.append({'action': 'qa-in-place', 'items': [f'{nexp} site Q&A <details> kept as expandable blocks inside learn, in page order'], 'reason': 'page has its own Interview questions section; kept in place, questions[] left empty to avoid duplicate'})
    dec.append({'action': 'summary', 'items': ['topic.summary = first sentence of the page\'s Final Summary (or intro) — verbatim'], 'reason': 'listing text'})
    dec.append({'action': 'revise-authored', 'items': ['revise bullets derived only from this page'], 'reason': '§0 rule 6 / §0b'})
    ledger = {
        'topic': u['id'],
        'sourcesRead': [{'id': src, 'fragments': 1, 'words': wsrc, 'file': fname}],
        'decisions': dec,
        **({'coverageExplained': pages.EXPLAIN[slug]} if slug in pages.EXPLAIN else {}),
        'verbatimCheck': f'fragment = full text of {src} (furniture removed), {wsrc} words; learn (excluding interactive) + title = {wout} words; code blocks {len(out_codes)} identical to site ignoring whitespace; node tools/coverage.mjs {slug}.',
    }
    json.dump(topic, open(tp, 'w'), indent=2, ensure_ascii=False)
    json.dump(ledger, open(f'{ROOT}/content/_audit/ledger/{slug}.json', 'w'), indent=2, ensure_ascii=False)
    json.loads(open(tp).read())
    print(f'{slug}: blocks={len(blocks)} exp={nexp} codes={len(out_codes)} words src={wsrc} out={wout}' + (f' {ia["component"]}@{pos}' if ia else '') + (' revise' if os.path.exists(rp) else ' NO-REVISE'))

if __name__ == '__main__':
    sel = sys.argv[1:]
    for u in pages.units():
        if not sel or u['slug'] in sel or u['page'].replace('.html', '') in sel:
            try: build(u)
            except Exception as e: print('FAIL', u['slug'], repr(e))
