import json,sys
d=json.load(open(sys.argv[1]))
def show(bs,ind=''):
  for i,b in enumerate(bs):
    t=b['type']
    if t=='heading': print(f'{ind}[{i}] ## {b["text"]}  #{b["id"]}')
    elif t=='code': print(f'{ind}[{i}] ```{b["lang"]}\n{b["code"]}\n```')
    elif t=='callout': print(f'{ind}[{i}] >[{b["variant"]}|{b.get("title")}] {b["md"]}')
    elif t=='table': print(f'{ind}[{i}] TABLE {b["headers"]}'); [print(ind+'   |'+' | '.join(r)) for r in b['rows']]
    elif t=='markdown': print(f'{ind}[{i}] {b["md"]}')
    elif t=='steps': print(f'{ind}[{i}] STEPS', [x['title'] for x in b['items']])
    elif t=='_qa':
      for q in b['items']: print(f'{ind}[{i}] Q: {q["q"]}'); show(q['answerBlocks'],ind+'    ')
    elif t=='expandable': print(f'{ind}[{i}] EXP {b["title"]}'); show(b['blocks'],ind+'   ')
    else: print(ind,i,b)
show(d['blocks'])
