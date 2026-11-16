import sys,os,json,re
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
src,outdir,short=sys.argv[1],sys.argv[2],sys.argv[3]
doc=json.load(open(f'{src}/{short}.json')); L=lines_of(doc)
toc=[t for t in doc['toc'] if t[0]<=3]
norm=lambda s: re.sub(r'[^a-z0-9]','',s.lower())
pos=[]; start_by_page={}
for i,l in enumerate(L): start_by_page.setdefault(l['page'],i)
last=0
for lvl,title,pg in toc:
    nt=norm(title)[:25]; idx=None
    for i in range(max(last,start_by_page.get(pg,last)),len(L)):
        if L[i]['page']>pg+1: break
        cand=norm(L[i]['t']+(L[i+1]['t'] if i+1<len(L) else ''))
        if nt and cand.startswith(nt): idx=i;break
    if idx is None: idx=start_by_page.get(pg,last)
    idx=max(idx,last); pos.append(idx); last=idx
items=[]
for k,(lvl,title,pg) in enumerate(toc):
    if lvl==3: continue
    # end = next entry with level<=lvl (for lvl2) or next entry of any level (for lvl1 -> intro only)
    if lvl==2:
        e=next((pos[j] for j in range(k+1,len(toc)) if toc[j][0]<=2),len(L))
    else:
        e=pos[k+1] if k+1<len(toc) else len(L)
        haskids=k+1<len(toc) and toc[k+1][0]>1
    body=L[pos[k]:e]; w=wc(body)
    if lvl==1 and haskids and w<40 and k>0:
        items.append({'_chapter':title}); continue
    items.append({'id':f'pdf:{short}#p{pg}-{slug(title,40)}','title':title,'page':pg,'words':w,'hasCode':has_code(body),'level':lvl})
chap=None; out=[]; seen=set()
for it in items:
    if '_chapter' in it: chap=it['_chapter']; continue
    if it['level']==1: chap=it['title']
    it['chapter']=chap
    if it['id'] in seen: it['id']+=f'-{len(seen)}'
    seen.add(it['id']); out.append(it)
json.dump({'source':short,'file':os.path.basename(doc['file']),'pages':len(doc['pages']),'words':sum(len(l['t'].split()) for l in L),'numbering':'toc','items':out},open(f'{outdir}/{short}.json','w'),indent=1,ensure_ascii=False)
print(short,len(out),sum(x['words'] for x in out),sum(len(l['t'].split()) for l in L),sum(x['hasCode'] for x in out))
