import sys,os,json,re
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
src,outdir=sys.argv[1],sys.argv[2]
B=lambda s:(lambda l:l['s']==s and l['b'])
CFG={
 'AI-Guide':dict(mod=lambda l:l['s']==20.0 and not re.match(r'^[\d+]+$',l['t']) and l['page']>2, item=lambda l:(l['s']==12.2 or l['s']==10.4) and l['b']),
 'AI-Prod-QBank':dict(mod=B(20.0),item=B(12.0)),
 'Behavioral':dict(mod=lambda l:l['s']==21.0 and l['b'],item=lambda l:l['s']==13.0 and l['b'] and re.match(r'Q\d+',l['t'])),
 'Project-Deep-Dive':dict(mod=B(21.0),item=B(12.0)),
 'Tixolve-QA':dict(mod=lambda l:l['s']==10.1 and l['b'] and l['page']>2,item=lambda l:l['t'].startswith('Q:')),
 'Salary-Guide':dict(mod=lambda l:l['s']==10.0 and l['b'] and re.match(r'\d+\.',l['t']),item=lambda l:l['s']==8.8 and l['b'] and re.match(r'Q\d+',l['t'])),
 'Resume':dict(mod=lambda l:False,item=lambda l:l['s'] in(9.6,9.5) and l['b']),
}
START=re.compile(r'^(Q\d+|M\d+\.\d+|\d+(\.\d+)?\.?\s|Q:|A\d\.|Step \d)')
for short,cfg in CFG.items():
    doc=json.load(open(f'{src}/{short}.json')); L=lines_of(doc)
    for l in L: l['role']='mod' if cfg['mod'](l) else ('item' if cfg['item'](l) else 'body')
    # merge wrapped headings
    H=[]; i=0
    while i<len(L):
        l=L[i]
        if l['role']=='body': H.append(l); i+=1; continue
        t=l['t']; j=i+1
        while j<len(L) and L[j]['role']==l['role'] and L[j]['page']==l['page'] and not START.match(L[j]['t']) and not t.endswith('?') and len(t)<160 and l['role']!='body' and not (short=='Tixolve-QA'):
            t+=' '+L[j]['t']; j+=1
        if l['role']=='item' and re.match(r'^Q\d+\.?$',t) and j<len(L):  # AI-Prod: "Q1." then text
            tags=[]
            while j<len(L) and L[j]['s']<=7.5 and L[j]['b']: tags.append(L[j]['t']); j+=1
            q=''
            while j<len(L) and L[j]['s']==11.0 and not L[j]['b'] and len(q)<300: q+=' '+L[j]['t']; j+=1
            t=t+q+(' ['+' / '.join(tags)+']' if tags else '')
        H.append(dict(l,t=t)); i=j
    items=[]; mod=None; cur=None; mi=0
    for l in H:
        if l['role']=='mod':
            mi+=1; mod={'title':l['t'],'page':l['page'],'n':mi}; cur={'title':l['t'],'page':l['page'],'body':[],'synthetic':True,'mod':mod}; items.append(cur); continue
        if l['role']=='item':
            t=l['t']
            if short=='Tixolve-QA':
                m=re.match(r'(Q:.*?\?)',t); t=m.group(1) if m else t[:120]
            cur={'title':t,'page':l['page'],'body':[l] if short=='Tixolve-QA' else [],'mod':mod}; items.append(cur); continue
        if cur is None: cur={'title':'Front matter','page':l['page'],'body':[],'synthetic':True,'mod':None}; items.append(cur)
        cur['body'].append(l)
    out=[];seen={}
    for it in items:
        w=wc(it['body'])+(0 if short=='Tixolve-QA' else len(it['title'].split()))
        if it.get('synthetic') and wc(it['body'])<25: continue
        t=re.sub(r'\s+',' ',it['title']).strip()
        m=re.match(r'^(Q\d+|M\d+\.\d+|A\d+)\b',t)
        if m: loc=m.group(1) if m.group(1)[0]!='Q' else m.group(1)
        elif short=='Salary-Guide' and re.match(r'^(\d+)\.',t): loc='s'+re.match(r'^(\d+)\.',t).group(1)
        else: loc=f"p{it['page']}-{slug(t,40)}"
        if loc in seen: seen[loc]+=1; loc=f"{loc}-{seen[loc]}"
        else: seen[loc]=1
        e={'id':f'pdf:{short}#{loc}','title':t,'page':it['page'],'words':w,'hasCode':has_code(it['body']),'chapter':it['mod']['title'] if it['mod'] else None}
        out.append(e)
    tot=sum(len(l['t'].split()) for l in L)
    json.dump({'source':short,'file':os.path.basename(doc['file']),'pages':len(doc['pages']),'words':tot,'numbering':'headings','items':out},open(f'{outdir}/{short}.json','w'),indent=1,ensure_ascii=False)
    print(f"{short:20} items={len(out)} words_in_items={sum(x['words'] for x in out)}/{tot} code={sum(x['hasCode'] for x in out)}")
