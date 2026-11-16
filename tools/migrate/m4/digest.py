# digest.py slug... : compact digest for writing revise bullets
import sys, json, re, glob
R = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/src/content/topics/'
def pl(m): return re.sub(r'\s+', ' ', re.sub(r'```.*?```', '[code]', re.sub(r'\*\*|`|\\', '', m), flags=re.S)).strip()
for s in sys.argv[1:]:
    f = glob.glob(R + f'*/{s}*.json')[0]; t = json.load(open(f))
    print('=====', t['slug'])
    for b in t['learn']:
        k = b['type']
        if k == 'heading': print('#' * b['level'], b['text'])
        elif k == 'callout': print(' [%s] %s' % (b.get('title') or b['variant'], pl(b['md'])[:150]))
        elif k == 'markdown' and not b['md'].startswith('**Diagram'):
            for l in b['md'].split('\n'):
                if re.match(r'^(- |\d+\. )?\*\*', l): print('  ·', pl(l)[:120])
        elif k == 'table': print('  T', b['headers'][:4], '|', ' / '.join(pl(r[0])[:25] + '=' + pl(r[1] if len(r) > 1 else '')[:45] for r in b['rows'][:5])[:230])
    for q in t['questions'][:12]:
        m = re.search(r'Trick to remember:\*\*\s*(.+)', q['a'])
        print('  Q', q['q'][:70], '→', pl(m.group(1))[:90] if m else '')
