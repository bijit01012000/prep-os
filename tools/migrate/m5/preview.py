import json,sys
def blk(b,ind=''):
    t=b['type']
    if t=='heading': return f"{'#'*b['level']} {b['text']}"
    if t=='markdown': return b['md']
    if t=='code': return f"```{b['lang']}\n{b['code']}\n```"
    if t=='callout': return f"[{b['variant']}: {b.get('title','')}]\n{b['md']}"
    if t=='table': return '| '+' | '.join(b['headers'])+' |\n'+'\n'.join('| '+' | '.join(r)+' |' for r in b['rows'])
    if t in('steps','compare'): return f"[{t}]\n"+'\n'.join(f"  * {i.get('title',i.get('label'))} :: {i['md']}" for i in b['items'])
    if t=='expandable': return f"[expandable {b['title']}]\n"+'\n'.join(blk(x) for x in b['blocks'])+'\n[/expandable]'
    return json.dumps(b)[:200]
d=json.load(open(sys.argv[1]))
print('TITLE',d['title'])
for b in d['learn']: print(blk(b)); print()
for q in d['questions']: print('Q',q['id'],q.get('tag'),'|',q['q']); print('A',q['a']); print('F',q['followUps']); print()
