import sys, json, re
sys.path.insert(0, '.')
from styled import load, join, fix_md
ACC = 16765066
def parse(pdf, first_page=1, skip_pages=(), sizes=None):
    L = [r for r in load(pdf) if r['p'] >= first_page and r['p'] not in skip_pages]
    paras = []
    for r in L:
        if r['mono']: kind = 'code'
        elif r['s'] >= 20: kind = 'part'
        elif r['s'] in (12.0, 13.0): kind = 'sub'
        elif r['s'] == 11.0: kind = 'h3'
        elif r['s'] < 9.5: kind = 'cell'
        elif r.get('bullet'): kind = 'num' if 'num' in r else 'bullet'
        elif abs(r['x'] - 62.4) < 1: kind = 'quote'
        else: kind = 'text'
        prev = paras[-1] if paras else None
        cont = False
        if prev and kind in ('text', 'quote') and prev['kind'] in ('text', 'quote', 'bullet', 'num'):
            gap = r['y'] - prev['ly'] if r['p'] == prev['lp'] else None
            samex = abs(r['x'] - prev['lx']) < 1 or (prev['kind'] in ('bullet', 'num') and abs(r['x'] - prev['lx']) < 1)
            newlead = r['md'].startswith('**') and kind == 'text' and r['c'] == ACC
            if gap is not None and 0 < gap < 19 and samex and not newlead: cont = True
            if gap is None and r['p'] == prev['lp'] + 1 and abs(r['x'] - prev['lx']) < 1 and not newlead and (not re.search(r'[.?!:"”)]$', prev['t']) or re.match(r'[a-z]', r['t'])): cont = True
        if kind in ('sub', 'h3') and prev and prev['kind'] == kind and r['p'] == prev['lp'] and 0 < r['y'] - prev['ly'] < 20: cont = True
        if kind == 'code' and prev and prev['kind'] == 'code' and (r['p'] != prev['lp'] or r['y'] - prev['ly'] < 16):
            prev['code'].append(r); prev['ly'] = r['y']; prev['lp'] = r['p']; continue
        if cont:
            prev['t'] = join(prev['t'], r['t']); prev['md'] = join(prev['md'], r['md']); prev['ly'] = r['y']; prev['lp'] = r['p']; prev['lx'] = r['x']
        else:
            d = dict(kind=kind, t=r['t'], md=r['md'], p=r['p'], y=r['y'], x=r['x'], ly=r['y'], lp=r['p'], lx=r['x'], s=r['s'], c=r['c'], num=r.get('num'))
            if kind == 'code': d['code'] = [r]
            paras.append(d)
    for p in paras:
        if p['kind'] == 'code':
            mx = min(len(c['raw']) - len(c['raw'].lstrip()) for c in p['code'])
            lines = [c['raw'][mx:].rstrip() for c in p['code']]
            p['codetext'] = '\n'.join(lines); p['md'] = p['t'] = p['codetext']
        else:
            p['md'] = fix_md(p['md']); p['t'] = re.sub(r'\s+', ' ', p['t']).strip()
    return paras
if __name__ == '__main__':
    P = parse(sys.argv[1], int(sys.argv[2]))
    for p in P: print(p['p'], p['kind'], p['x'], (p['md'][:100]).replace('\n', '⏎'))
