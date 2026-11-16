#!/usr/bin/env python3 -I
"""Print a topic as readable text for review: python3 -I tools/qa/dump_topic.py hld/slug [--revise]"""
import json,sys,os
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
d=json.load(open(os.path.join(root,'src/content/topics',sys.argv[1]+'.json')))
def blk(b,ind=''):
    t=b['type']
    if t=='heading': print(f"\n{ind}{'#'*b.get('level',2)} {b['text']}")
    elif t=='markdown': print(ind+b['md'])
    elif t=='code': print(f"{ind}```{b.get('lang','')}\n{b['code'][:1200]}\n```")
    elif t=='callout': print(f"{ind}[{b.get('variant')}] {b.get('title','')}: {b['md']}")
    elif t=='table': print(ind+' | '.join(b['headers'])); [print(ind+' | '.join(r)) for r in b['rows'][:25]]
    elif t=='compare': [print(f"{ind}* {i['label']}: {i['md']}") for i in b['items']]
    elif t=='steps': [print(f"{ind}{n+1}. {i.get('title','')}: {i.get('md',i.get('text',''))}") for n,i in enumerate(b['items'])]
    elif t=='expandable': print(f"{ind}>> {b['title']}"); [blk(x,ind+'  ') for x in b['blocks']]
    elif t=='interactive': print(f"{ind}[interactive {b['component']}]")
print('TITLE:',d['title'],'| group:',d.get('group'))
for b in d.get('learn',[]): blk(b)
for q in d.get('questions',[]): print(f"\nQ: {q['q']}\nA: {q.get('a','')[:1500]}")
if '--revise' in sys.argv: print('\nCURRENT REVISE:',json.dumps(d.get('revise'),indent=1,ensure_ascii=False))
