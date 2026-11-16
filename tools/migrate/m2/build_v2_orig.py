import sys, json, re, os, shutil
sys.path.insert(0, '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/tools/migrate/agentA')
import html2blocks as hb
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
CACHE = '/private/tmp/claude-501/-Users-bijitsahu-Desktop-AAA-Final-preparation-site/71652bcb-9295-4e83-a0ca-9a698f7598f0/scratchpad/site-cache'
BASE = 'https://bijit01012000.github.io/java-full-course-notes/'
SKIPCLS = ('pager', 'doc-actions', 'kicker', 'readmeta', 'qa-tools', 'page-nav')
BLOCKTAGS = {'p','li','h1','h2','h3','h4','tr','td','th','dt','dd','summary','div','blockquote','pre','ul','ol','table','section','details','span'}

def words(s): return len(re.findall(r'[A-Za-z0-9_]+', s or ''))
def bwords(b):
    if isinstance(b, dict):
        if b.get('type') == 'interactive': return 0
        return sum(bwords(v) for k, v in b.items() if k not in ('type','lang','variant','id','sources','origin','component','level'))
    if isinstance(b, list): return sum(bwords(x) for x in b)
    return words(b) if isinstance(b, str) else 0

def ftext(n, out):
    """Plain text of page content, same furniture skipped as the converter."""
    if isinstance(n, str): out.append(n); return
    if n.tag in ('script','style','nav','footer','button'): return
    if any(c in n.cls() for c in SKIPCLS): return
    if n.tag == 'span' and ('flow-arrow' in n.cls() or n.cls() == 'n'): return
    if n.tag == 'pre': out.append('\n' + hb.text(n) + '\n'); return
    br = n.tag in BLOCKTAGS and not (n.tag == 'span' and 'flow-step' not in n.cls())
    if br: out.append('\n')
    for c in n.children: ftext(c, out)
    if br: out.append('\n')

def clean_text(parts):
    t = ''.join(parts)
    t = re.sub(r'[ \t]+\n', '\n', t); t = re.sub(r'\n\s*\n+', '\n\n', t)
    return t.strip() + '\n'

def fix(b, src):
    b = {k: v for k, v in b.items() if not k.startswith('_')}
    if b['type'] == '_qa': raise RuntimeError
    for k in ('md',):
        if k in b: b[k] = b[k].replace('****', '**')
    if b['type'] == 'expandable': b['blocks'] = [fix(x, src) for x in b['blocks']]
    if b['type'] == 'steps':
        for it in b['items']:
            if not it.get('md'): it.pop('md', None)
    if b['type'] == 'callout' and 'title' in b:
        b = {'type': 'callout', 'variant': b['variant'], 'title': b['title'], **{k: v for k, v in b.items() if k not in ('type', 'variant', 'title')}}
    b['sources'] = [src]
    return b

def post(blocks, src):
    out = []
    for b in blocks:
        if b['type'] == '_qa':
            for q in b['items']:
                out.append({'type': 'expandable', 'title': q['q'], 'blocks': [fix(x, src) for x in q['answerBlocks']], 'sources': [src]})
        else:
            out.append(fix(b, src))
    return out

def insert_after_section(blocks, heading_id, ib):
    i = next(i for i, b in enumerate(blocks) if b['type'] == 'heading' and b['id'] == heading_id)
    j = next((k for k in range(i + 1, len(blocks)) if blocks[k]['type'] == 'heading' and blocks[k]['level'] <= blocks[i]['level']), len(blocks))
    blocks.insert(j, ib); return j

def codes_of(container):
    res = []
    def walk(n):
        if isinstance(n, str): return
        if n.tag == 'pre': res.append(hb.text(n)); return
        for c in n.children: walk(c)
    walk(container); return res
ws = lambda s: re.sub(r'\s+', '', s)

def parse(page):
    p = hb.B(); p.feed(open(f'{CACHE}/{page}', encoding='utf-8').read())
    art = hb.find(p.root, lambda n: n.tag == 'article') or hb.find(p.root, lambda n: n.tag == 'main')
    h1 = hb.find(p.root, lambda n: n.tag == 'h1')
    return p, art, hb.text(h1).strip() if h1 else None

def build(cfg):
    subj, slug, page = cfg['subject'], cfg['slug'], cfg['page']
    src = 'site:' + page
    tp = f'{ROOT}/src/content/topics/{subj}/{slug}.json'
    old = json.load(open(tp))
    p, art, h1 = parse(page)
    container = art
    if cfg.get('slice'):  # keep only nodes from heading id .. next h2
        kids = [c for c in art.children]
        s = next(i for i, c in enumerate(kids) if not isinstance(c, str) and c.attrs.get('id') == cfg['slice'])
        e = next(i for i in range(s + 1, len(kids)) if not isinstance(kids[i], str) and kids[i].tag == 'h2')
        container = hb.Node('div', []); container.children = kids[s:e]
    ctx = {}; raw = []
    hb.convert(container, raw, ctx)
    blocks = post(raw, src)
    title = cfg.get('title') or ctx.get('title') or h1
    # code check vs site (whitespace-insensitive)
    site_codes = [c.rstrip('\n') for c in codes_of(container)]
    for b in blocks:
        if b['type'] == 'code' and cfg.get('code_override'):
            b['code'] = cfg['code_override']
    out_codes = []
    def gc(bs):
        for b in bs:
            if b['type'] == 'code': out_codes.append(b['code'])
            if b['type'] == 'expandable': gc(b['blocks'])
    gc(blocks)
    assert len(site_codes) == len(out_codes) and all(ws(a) == ws(b) for a, b in zip(site_codes, out_codes)), 'code mismatch'
    old_ib = next(b for b in old['learn'] if b['type'] == 'interactive')
    ib = {'type': 'interactive', 'component': old_ib['component'], 'props': {}, 'caption': old_ib.get('caption', ''), 'origin': 'authored'}
    pos = insert_after_section(blocks, cfg['after'], ib)
    if cfg.get('rename_ids'):
        for b in blocks:
            if b['type'] == 'heading' and b['id'] in cfg['rename_ids']: b['id'] = cfg['rename_ids'][b['id']]
    parts = []; ftext(container, parts)
    frag = clean_text(parts)
    if cfg.get('frag_title') and title: frag = title + '\n\n' + frag
    wsrc = words(frag); wout = bwords(blocks)
    topic = {
        'id': old['id'], 'subject': subj, 'slug': slug, 'title': title, 'summary': cfg['summary'],
        'difficulty': old.get('difficulty', 'core'), 'estMinutes': {'learn': cfg['minutes'], 'revise': 2},
        'origin': 'source', 'tags': old.get('tags', []),
        'sources': [{'id': src, 'title': cfg['srctitle'], 'url': BASE + page + cfg.get('anchor', '')}],
        'related': old.get('related', []), 'learn': blocks, 'questions': [], 'revise': cfg['revise'],
    }
    fd = f'{ROOT}/content/_audit/fragments/{slug}'
    if os.path.isdir(fd): shutil.rmtree(fd)
    os.makedirs(fd)
    fname = 'site_' + page.replace('/', '_').replace('.html', '') + (('_' + cfg['slice']) if cfg.get('slice') else '') + '.txt'
    open(f'{fd}/{fname}', 'w').write(frag)
    nexp = sum(1 for b in blocks if b['type'] == 'expandable')
    ledger = {
        'topic': old['id'],
        'sourcesRead': [{'id': src, 'fragments': 1, 'words': wsrc, 'file': fname}],
        'decisions': [
            {'action': 'kept-all', 'items': [src + (('#' + cfg['slice']) if cfg.get('slice') else ' (whole page)')], 'reason': 'USER RULES v2: page reproduced 1:1, same order, headings/paragraphs/lists/tables/code/callouts as on the site'},
            {'action': 'dropped', 'items': ['page furniture: kicker, readmeta, bookmark/print buttons, TOC nav, pager, qa-tools button text, section-number badges'], 'reason': 'site UI, not content'},
            {'action': 'removed-previous', 'items': cfg['removed'], 'reason': 'demo-v2: no other sources, no authored text inside the source topic'},
            {'action': 'added-interactive', 'items': [ib['component'] + f' at learn[{pos}], after section #' + cfg['after']], 'reason': 'allowed addition (§0 rule 3a)'},
        ] + ([{'action': 'qa-in-place', 'items': [f'{nexp} site Q&A <details> kept as expandable blocks inside learn, in page order'], 'reason': 'page has its own Interview questions section; kept in place, questions[] left empty to avoid duplicate'}] if nexp else [])
          + cfg.get('extra_decisions', []),
        'verbatimCheck': f'fragment = full text of {src}{" §"+cfg["slice"] if cfg.get("slice") else ""} (furniture removed), {wsrc} words; learn (excluding interactive) = {wout} words; code blocks {len(out_codes)} identical to site ignoring whitespace; node tools/coverage.mjs {slug}.',
    }
    json.dump(topic, open(tp, 'w'), indent=2, ensure_ascii=False)
    json.dump(ledger, open(f'{ROOT}/content/_audit/ledger/{slug}.json', 'w'), indent=2, ensure_ascii=False)
    json.loads(open(tp).read())
    print(f'{slug}: title="{title}" blocks={len(blocks)} expandables={nexp} codes={len(out_codes)} words src={wsrc} out={wout} interactive@{pos} after #{cfg["after"]}')
    return topic

if __name__ == '__main__':
    import importlib.util
    spec = importlib.util.spec_from_file_location('cfgs', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    for c in m.CFGS:
        if len(sys.argv) < 3 or c['slug'] in sys.argv[2:]: build(c)
