"""Compact digest of a converted topic for writing revise bullets: h2 list + key sections."""
import json, sys, re, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pages
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
KEY = ('points to remember', 'trap', 'myth', 'final summary', 'key takeaways', 'summary', 'cheat', 'remember')
def flat(b):
    t = b['type']
    if t == 'markdown': return b['md']
    if t == 'callout': return (b.get('title', '') + ': ' if b.get('title') else '') + b['md']
    if t == 'table': return ' / '.join(b.get('headers', [])) + '\n' + '\n'.join(' | '.join(r) for r in b['rows'])
    if t == 'steps': return ' → '.join(i['title'] for i in b['items'])
    if t == 'code': return ''
    if t == 'expandable': return 'Q: ' + b['title'] + '\n' + '\n'.join(flat(x) for x in b['blocks'])
    return ''
lim = int(os.environ.get('LIM', '2200'))
for arg in sys.argv[1:]:
    u = next(u for u in pages.units() if arg in (u['slug'], u['page'][:-5]))
    t = json.load(open(f"{ROOT}/src/content/topics/{u['subject']}/{u['slug']}.json"))
    L = t['learn']; hs = [b for b in L if b['type'] == 'heading' and b['level'] == 2]
    print(f"=== {u['slug']} | {t['title']}\nH2: " + ' ; '.join(re.sub(r'^\d+\.\s*', '', h['text']) for h in hs))
    sec = {}; cur = None
    for b in L:
        if b['type'] == 'heading' and b['level'] == 2: cur = b['text'].lower(); continue
        if cur: sec.setdefault(cur, []).append(flat(b).strip())
    def pick(k): return [v for kk, v in sec.items() if k in kk]
    out = []
    for v in pick('points to remember'): out.append('## PTR\n' + '\n'.join(v))
    for v in pick('common trap'):
        lines = [l[:120] for l in '\n'.join(v).split('\n') if l.strip()]
        out.append('## TRAPS\n' + '\n'.join(lines))
    if not out:
        for v in pick('summary') + pick('remember') + pick('cheat') + pick('takeaway'): out.append('## SUM\n' + '\n'.join(v))
    s = re.sub(r'\n{2,}', '\n', '\n'.join(out))
    print(s[:lim]); print()
