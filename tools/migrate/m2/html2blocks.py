"""Convert a site page (article/main) into Prep-OS blocks. Usage: html2blocks.py in.html out.json"""
import sys, json, re, html as htmlmod
from html.parser import HTMLParser

VOID = {'br', 'hr', 'img', 'input', 'meta', 'link', 'wbr', 'source'}

class Node:
    def __init__(self, tag, attrs, parent=None):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []
    def cls(self):
        return self.attrs.get('class', '') or ''

class B(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('root', []); self.cur = self.root
    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur); self.cur.children.append(n)
        if tag not in VOID: self.cur = n
    def handle_endtag(self, tag):
        c = self.cur
        while c is not None and c.tag != tag: c = c.parent
        if c is not None and c.parent is not None: self.cur = c.parent
    def handle_data(self, d):
        self.cur.children.append(d)

def find(n, pred):
    if isinstance(n, str): return None
    if pred(n): return n
    for c in n.children:
        r = find(c, pred)
        if r: return r
    return None

def text(n):
    if isinstance(n, str): return n
    return ''.join(text(c) for c in n.children)

def inline(n):
    if isinstance(n, str):
        return re.sub(r'\s+', ' ', n)
    t = n.tag
    inner = ''.join(inline(c) for c in n.children)
    if t == 'code':
        s = text(n)
        tick = '``' if '`' in s else '`'
        return f'{tick}{s}{tick}'
    if t in ('strong', 'b'):
        return f'**{inner.strip()}**' if inner.strip() else ''
    if t in ('em', 'i'):
        return f'*{inner.strip()}*' if inner.strip() else ''
    if t == 'a':
        href = n.attrs.get('href', '')
        return f'[{inner.strip()}]({href})' if href else inner
    if t == 'br':
        return '  \n'
    return inner

def guess_lang(code):
    c = code
    if re.search(r'^\s*(SELECT|CREATE|INSERT|UPDATE|DELETE|EXPLAIN|ALTER|WITH)\b', c, re.I | re.M) and not re.search(r'[{};]\s*$', c.split('\n')[0] if c else '') :
        if re.search(r'\b(SELECT|CREATE INDEX|EXPLAIN|FROM|WHERE)\b', c, re.I) and 'class ' not in c and 'public ' not in c:
            return 'sql'
    if re.search(r'<\?xml|<beans|<dependency>|<bean\s', c): return 'xml'
    if re.search(r'^\s*(spring|server|logging|management):', c, re.M) and '{' not in c: return 'yaml'
    if re.search(r'^\s*[a-z]+(\.[a-z-]+)+\s*=', c, re.M) and 'class' not in c and ';' not in c: return 'properties'
    if re.search(r'^\s*(mvn|gradle|java |curl|\$ )', c, re.M) and ';' not in c: return 'bash'
    if re.search(r'\b(class|interface|public|private|import|new |void|@Test|@Bean|System\.out|return\b|;\s*$)', c, re.M): return 'java'
    return 'text'

def list_md(n, depth=0):
    out = []
    ordered = n.tag == 'ol'
    i = 0
    for c in n.children:
        if isinstance(c, str) or c.tag != 'li': continue
        i += 1
        parts, subs = [], []
        for cc in c.children:
            if not isinstance(cc, str) and cc.tag in ('ul', 'ol'):
                subs.append(list_md(cc, depth + 1))
            elif not isinstance(cc, str) and cc.tag == 'p':
                parts.append(inline(cc).strip())
            else:
                parts.append(inline(cc))
        bullet = f'{i}.' if ordered else '-'
        line = '  ' * depth + bullet + ' ' + re.sub(r'\s+', ' ', ''.join(parts)).strip()
        out.append(line)
        out.extend(subs)
    return '\n'.join(out)

def table_block(n):
    headers, rows = [], []
    for tr in iter_tag(n, 'tr'):
        cells = [c for c in tr.children if not isinstance(c, str) and c.tag in ('th', 'td')]
        vals = [re.sub(r'\s+', ' ', inline(c)).strip().replace('|', '\\|') if False else re.sub(r'\s+', ' ', inline(c)).strip() for c in cells]
        if all(c.tag == 'th' for c in cells) and not headers:
            headers = vals
        else:
            rows.append(vals)
    return {'type': 'table', 'headers': headers, 'rows': rows}

def iter_tag(n, tag):
    if isinstance(n, str): return
    for c in n.children:
        if isinstance(c, str): continue
        if c.tag == tag: yield c
        else: yield from iter_tag(c, tag)

CALL = {'trap': 'mistake', 'note': 'note', 'important': 'warn', 'golden': 'tip', 'interviewer': 'interview', 'tip': 'tip', 'warning': 'warn', 'mistake': 'mistake'}

def callout(n):
    m = re.search(r'callout--(\w+)', n.cls())
    variant = CALL.get(m.group(1) if m else 'note', 'note')
    paras = []
    for c in n.children:
        if isinstance(c, str):
            if c.strip(): paras.append(c.strip())
            continue
        if c.tag in ('ul', 'ol'): paras.append(list_md(c))
        elif c.tag in ('div',) and 'highlight' in c.cls():
            paras.append('```' + '\n' + code_text(c).rstrip('\n') + '\n```')
        else: paras.append(re.sub(r'[ \t]+', ' ', ''.join(inline_keep_nl(x) for x in c.children)).strip())
    paras = [p for p in paras if p]
    title = None
    if paras and not paras[0].startswith('```'):
        first = paras[0]
        if '\n' in first and len(first.split('\n', 1)[0].strip()) <= 40 and not first.split('\n',1)[0].strip().startswith('Trap'):
            title, rest = first.split('\n', 1)
            title = title.strip(); paras[0] = rest.strip()
        else:
            mm = re.match(r'^(Important|Golden rule|Note|Tip|Warning|Memory aid):\s*(.*)', first, re.S)
            if mm: title, paras[0] = mm.group(1), mm.group(2).strip()
    out = []
    for p in paras:
        if '\n' in p and not p.startswith('```') and not re.match(r'^\s*(-|\d+\.)\s', p):
            head, rest = p.split('\n', 1)
            p = '**' + head.strip() + '**  \n' + re.sub(r'\s*\n\s*', ' ', rest.strip())
        out.append(p)
    md = '\n\n'.join(out)
    b = {'type': 'callout', 'variant': variant, 'md': md}
    if title: b['title'] = title
    return b

def inline_keep_nl(n):
    if isinstance(n, str): return n
    return inline(n)

def code_text(n):
    pre = find(n, lambda x: x.tag == 'pre') or n
    return htmlmod.unescape(text(pre)) if False else text(pre)

def convert(container, blocks, ctx):
    for c in container.children:
        if isinstance(c, str):
            if c.strip(): blocks.append({'type': 'markdown', 'md': c.strip()})
            continue
        t, cl = c.tag, c.cls()
        if t in ('script', 'style', 'nav', 'footer', 'button', 'hr'): continue
        if 'pager' in cl or 'doc-actions' in cl or 'kicker' in cl or 'readmeta' in cl or 'qa-tools' in cl or 'page-nav' in cl: continue
        if t == 'h1':
            ctx['title'] = text(c).strip(); continue
        if t in ('h2', 'h3', 'h4'):
            num = find(c, lambda x: x.tag == 'span' and x.cls() == 'n')
            txt = text(c).strip()
            if num is not None:
                txt = txt[len(text(num)):].strip() if txt.startswith(text(num)) else txt
            lvl = 2 if t == 'h2' else 3
            hid = c.attrs.get('id') or ctx.get('section_id') or re.sub(r'[^a-z0-9]+', '-', txt.lower()).strip('-')
            blocks.append({'type': 'heading', 'level': lvl, 'text': txt, 'id': hid})
            continue
        if t == 'p' and find(c, lambda x: x.tag == 'span' and x.cls() == 'core-label'):
            lab = find(c, lambda x: x.tag == 'span' and x.cls() == 'core-label')
            blocks.append({'type': 'markdown', 'md': '**' + text(lab).strip() + ':** ' + ''.join(inline(x) for x in c.children if x is not lab).strip()}); continue
        if t == 'p':
            md = inline(c).strip()
            if md: blocks.append({'type': 'markdown', 'md': md})
            continue
        if t in ('ul', 'ol'):
            blocks.append({'type': 'markdown', 'md': list_md(c)}); continue
        if t == 'table':
            blocks.append(table_block(c)); continue
        if t == 'pre' or (t == 'div' and 'highlight' in cl):
            code = code_text(c)
            code = code.rstrip('\n')
            blocks.append({'type': 'code', 'lang': guess_lang(code), 'code': code}); continue
        if t == 'blockquote':
            blocks.append(callout(c)); continue
        if t == 'div' and 'one-liner' in cl:
            lab = find(c, lambda x: x.tag == 'span' and 'label' in x.cls())
            md = ''.join(inline(x) for x in c.children if x is not lab).strip()
            blocks.append({'type': 'callout', 'variant': 'note', 'title': text(lab).strip() if lab else 'In one line', 'md': md}); continue
        if t == 'dl':
            rows = []
            for term in iter_tag(c, 'div'):
                dt = find(term, lambda x: x.tag == 'dt'); dd = find(term, lambda x: x.tag == 'dd')
                if dt and dd: rows.append([inline(dt).strip(), inline(dd).strip()])
            blocks.append({'type': 'table', 'headers': ['Term', 'Meaning'], 'rows': rows, '_kind': 'key-terms'}); continue
        if t == 'div' and cl == 'flow':
            steps = [inline(s).strip() for s in iter_tag(c, 'span') if s.cls() == 'flow-step']
            blocks.append({'type': 'steps', 'items': [{'title': s, 'md': ''} for s in steps], '_kind': 'flow'}); continue
        # --- m2 additions (HLD questions / basics pages) ---
        if t == 'svg': continue  # drawing; its figcaption is kept
        if t == 'div' and cl == 'req-grid':
            items = []
            for card in [x for x in c.children if not isinstance(x, str) and 'req-card' in x.cls()]:
                tag = find(card, lambda x: x.tag == 'span' and 'tag' in x.cls())
                ul = find(card, lambda x: x.tag in ('ul', 'ol'))
                items.append({'label': text(tag).strip() if tag else '', 'md': list_md(ul) if ul else ''})
            blocks.append({'type': 'compare', 'items': items}); continue
        if t == 'div' and cl in ('entity-grid', 'block-grid'):
            lines = []
            for e in [x for x in c.children if not isinstance(x, str)]:
                sp = [x for x in e.children if not isinstance(x, str)]
                if len(sp) >= 2: lines.append(f'- **{inline(sp[0]).strip()}**: ' + ' '.join(inline(x).strip() for x in sp[1:]))
                else: lines.append('- ' + inline(e).strip())
            blocks.append({'type': 'markdown', 'md': '\n'.join(lines)}); continue
        if t == 'div' and cl == 'diagram-card':
            mer = find(c, lambda x: 'mermaid' in x.cls()); cap = find(c, lambda x: 'diagram-caption' in x.cls())
            if mer is not None:
                code = text(mer).strip('\n')
                lines = code.split('\n'); ind = min((len(l) - len(l.lstrip()) for l in lines if l.strip()), default=0)
                b = {'type': 'code', 'lang': 'mermaid', 'code': '\n'.join(l[ind:] for l in lines).strip('\n')}
                if cap is not None: b['caption'] = re.sub(r'\s+', ' ', text(cap)).strip()
                blocks.append(b)
                rest = [x for x in c.children if x is not mer and x is not cap]
                tmp = Node('div', []); tmp.children = rest; convert(tmp, blocks, ctx); continue
        if t == 'a' and any(k in cl.split() for k in ('topic-card', 'card-link', 'q-card')):
            num = find(c, lambda x: x.tag == 'span' and x.cls() in ('tnum', 'num', 'n'))
            st = find(c, lambda x: x.tag == 'strong')
            body = find(c, lambda x: x.tag == 'span' and x.cls() in ('tbody', 'body'))
            desc = ' '.join(inline(x).strip() for x in (body.children if body else []) if x is not st and (isinstance(x, str) and x.strip() or not isinstance(x, str)))
            line = '- ' + (text(num).strip() + '. ' if num is not None else '') + '**' + inline(st).strip() + '**' + (' — ' + desc.strip() if desc.strip() else '')
            if blocks and blocks[-1].get('_cards'): blocks[-1]['md'] += '\n' + line
            else: blocks.append({'type': 'markdown', 'md': line, '_cards': True})
            continue
        if t == 'div' and cl == 'toc':
            blocks.append({'type': 'markdown', 'md': '\n'.join('- ' + re.sub(r'\s+', ' ', text(x)).strip() for x in c.children if not isinstance(x, str))}); continue
        if t == 'div' and cl in ('formula', 'meta'):
            parts = [inline(x).strip() for x in c.children if not isinstance(x, str) or x.strip()]
            blocks.append({'type': 'markdown', 'md': ' · '.join(p for p in parts if p) if cl == 'meta' else inline(c).strip()}); continue
        kids = [x for x in c.children if not isinstance(x, str)]
        if t == 'div' and kids and len(kids) <= 4 and all(x.tag == 'div' and 'card' in x.cls().split() for x in kids):
            items, ok = [], True
            for card in kids:
                tag = next((x for x in card.children if not isinstance(x, str) and x.tag == 'span' and 'tag' in x.cls()), None)
                h3 = next((x for x in card.children if not isinstance(x, str) and x.tag in ('h3', 'h4')), None)
                tmp = Node('div', []); tmp.children = [x for x in card.children if x is not tag and x is not h3]
                sub = []; convert(tmp, sub, ctx)
                if not all(b['type'] == 'markdown' for b in sub): ok = False; break
                label = ' — '.join(text(x).strip() for x in (tag, h3) if x is not None)
                items.append({'label': label, 'md': '\n\n'.join(b['md'] for b in sub)})
            if ok: blocks.append({'type': 'compare', 'items': items}); continue
        if t == 'div' and cl == 'followup':
            blocks.append({'type': 'markdown', 'md': inline(c).strip()}); continue
        if t == 'div' and cl == 'chips':
            blocks.append({'type': 'markdown', 'md': ' · '.join(inline(x).strip() for x in c.children if not isinstance(x, str))}); continue
        if t == 'figure':
            cap = find(c, lambda x: x.tag == 'figcaption')
            if cap is not None: blocks.append({'type': 'markdown', 'md': inline(cap).strip()})
            continue
        if t == 'div' and (cl.startswith('callout ') or cl == 'callout' or cl.startswith('note ')):
            kind = cl.split()[1] if len(cl.split()) > 1 else 'note'
            variant = {'model': 'note', 'say': 'interview', 'note': 'note', 'trap': 'mistake', 'tip': 'tip', 'warn': 'warn'}.get(kind, 'note')
            lab = next((x for x in c.children if not isinstance(x, str) and x.tag == 'span' and 'label' in x.cls()), None)
            tmp = Node('div', []); tmp.children = [x for x in c.children if x is not lab]
            sub = []; convert(tmp, sub, ctx)
            if all(b['type'] == 'markdown' for b in sub):
                b = {'type': 'callout', 'variant': variant, 'md': '\n\n'.join(b['md'] for b in sub)}
                if lab is not None: b['title'] = text(lab).strip()
                blocks.append(b)
            else:
                if lab is not None: blocks.append({'type': 'callout', 'variant': variant, 'title': text(lab).strip(), 'md': ''})
                blocks.extend(sub)
            continue
        if t == 'div' and cl == 'note':
            blocks.append({'type': 'callout', 'variant': 'note', 'md': inline(c).strip()}); continue
        if t == 'div' and cl == 'traps':
            ul = find(c, lambda x: x.tag == 'ul')
            blocks.append({'type': 'callout', 'variant': 'mistake', 'title': 'Traps', 'md': list_md(ul)}); continue
        if t == 'div' and cl == 'qa':
            qs = []
            for d in iter_tag(c, 'details'):
                s = find(d, lambda x: x.tag == 'summary'); a = find(d, lambda x: x.tag == 'div' and 'answer' in x.cls())
                sub = []
                convert(a, sub, ctx)
                qs.append({'q': inline(s).strip(), 'answerBlocks': sub})
            blocks.append({'type': '_qa', 'items': qs}); continue
        if t == 'section':
            ctx['section_id'] = c.attrs.get('id')
            convert(c, blocks, ctx); ctx['section_id'] = None; continue
        if t == 'details':
            s = find(c, lambda x: x.tag == 'summary'); sub = []
            convert(c, sub, ctx)
            blocks.append({'type': 'expandable', 'title': text(s).strip() if s else 'Details', 'blocks': sub}); continue
        if t == 'summary': continue
        # generic container
        convert(c, blocks, ctx)

def main(inp, out):
    p = B(); p.feed(open(inp, encoding='utf-8').read())
    art = find(p.root, lambda n: n.tag == 'article') or find(p.root, lambda n: n.tag == 'main')
    ctx = {}
    blocks = []
    convert(art, blocks, ctx)
    json.dump({'title': ctx.get('title'), 'blocks': blocks}, open(out, 'w'), indent=1, ensure_ascii=False)
    words = len(re.findall(r"\S+", text(art)))
    print(inp, 'blocks', len(blocks), 'article words', words)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
