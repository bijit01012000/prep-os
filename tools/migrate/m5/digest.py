import json,sys,re
def fs(s):
    s=re.sub(r'\*\*|`|\\','',s).replace('\n',' ')
    m=re.match(r'(.+?[.!?])(\s|$)',s); return (m.group(1) if m else s)[:170]
for f in sys.argv[1:]:
    d=json.load(open(f)); print('=====',d['title'])
    last=None
    for b in d['learn']:
        t=b['type']
        if t=='heading': print('#',b['text']); last='h'
        elif t=='callout': print('  [%s] %s'%(b.get('title',''),fs(b['md'])))
        elif t=='markdown' and last=='h': print('  ',fs(b['md'])); last='m'
        elif t=='table' and last in('h','m'): print('   T',b['headers'],'|',' ; '.join(r[0][:40] for r in b['rows'][:6])); last='t'
        elif t in('steps','compare'): print('   S',' ; '.join((i.get('title') or i.get('label'))+': '+fs(i['md'])[:60] for i in b['items']))
    for q in d['questions'][:8]: print('  Q',q['q'][:90],'=>',fs(q['a'])[:120])
