import sys, json, re
sys.path.insert(0, '.')
from styled import load, join, fix_md
PDF = "/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/Bijit_Sahu_Behavioral_Interview_dark (1)_261105_174741.pdf"
ACC = 16765066
def parse():
    L = [r for r in load(PDF) if r['p'] >= 3]
    units = []; cur = None; part = None
    # paragraph grouping
    paras = []
    for r in L:
        kind = None
        if r['s'] == 21.0: kind = 'part'
        elif r['s'] == 13.0: kind = 'qhead' if re.match(r'Q\d+\.', r['t']) or (paras and paras[-1]['kind'] == 'qhead' and r['p'] == paras[-1]['p'] and r['y'] - paras[-1]['y1'] < 12) else 'sub'
        elif r['t'].replace(' ', '') == 'THEANSWER': kind = 'label'
        elif r['s'] in (8.7, 8.9): kind = 'cell'
        elif r.get('bullet'): kind = 'bullet'
        elif r['t'].startswith('In one line:'): kind = 'oneline'
        elif r['t'].startswith('Remember:'): kind = 'remember'
        else: kind = 'text'
        prev = paras[-1] if paras else None
        cont = False
        if prev and kind in ('text',) and prev['kind'] in ('text', 'oneline', 'remember', 'bullet') :
            gap = r['y'] - prev['ly'] if r['p'] == prev['lp'] else None
            samex = abs(r['x'] - prev['lx']) < 1 or (prev['kind'] in ('oneline','remember') and abs(r['x']-48.2)<1) or (prev['kind']=='bullet' and abs(r['x']-prev['lx'])<1)
            if gap is not None and 0 < gap < 19 and samex: cont = True
            # page break continuation: previous paragraph didn't end with sentence end
            if gap is None and r['p'] == prev['lp'] + 1 and abs(r['x'] - prev['lx']) < 1 and prev['kind'] == 'text' and (not re.search(r'[.?!:"”)]$', prev['t']) or re.match(r'[a-z]', r['t'])): cont = True
        if kind == 'qhead' and prev and prev['kind'] == 'qhead' and not re.match(r'Q\d+\.', r['t']): cont = True
        if cont:
            prev['t'] = join(prev['t'], r['t']); prev['md'] = join(prev['md'], r['md']); prev['ly'] = r['y']; prev['lp'] = r['p']; prev['lx'] = r['x']
        else:
            paras.append(dict(kind=kind, t=r['t'], md=r['md'], p=r['p'], y=r['y'], y1=r['y1'], x=r['x'], ly=r['y'], lp=r['p'], lx=r['x'], s=r['s']))
    for p in paras: p['md'] = fix_md(p['md']); p['t'] = re.sub(r'\s+', ' ', p['t']).strip()
    return paras
if __name__ == '__main__':
    P = parse()
    json.dump(P, open(sys.argv[1], 'w'), ensure_ascii=False, indent=0)
    for p in P: print(p['p'], p['kind'], p['x'], p['md'][:110])
