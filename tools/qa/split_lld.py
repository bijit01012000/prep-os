#!/usr/bin/env python3 -I
"""Split LLD pattern chapters (06 concurrency, 08-11) into one topic per pattern/section + attach Step-5 questions.
Idempotent: reads originals from content/_audit/lld-originals/ (created on first run)."""
import json,os,re,glob,shutil,copy
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
T=os.path.join(root,'src/content/topics'); LLD=os.path.join(T,'lld'); ORIG=os.path.join(root,'content/_audit/lld-originals')
os.makedirs(ORIG,exist_ok=True)
CH={'06':'06-concurrency-for-lld','08':'08-creational-patterns','09':'09-structural-patterns','10':'10-behavioural-patterns','11':'11-enterprise-patterns-that-show-up-in-lld'}
for k,v in CH.items():
    dst=os.path.join(ORIG,v+'.json')
    if not os.path.exists(dst): shutil.copy(os.path.join(LLD,v+'.json'),dst)
O={k:json.load(open(os.path.join(ORIG,v+'.json'))) for k,v in CH.items()}
S5=json.load(open(os.path.join(T,'interview-qa/step-05-java-design-patterns.json')))['questions']
def slugify(s): return re.sub(r'-+','-',re.sub(r'[^a-z0-9]+','-',s.lower())).strip('-')
def plain(s): return re.sub(r'\s+',' ',re.sub(r'[*_`>#]|\[([^\]]*)\]\([^)]*\)',lambda m:m.group(1) or '',s)).strip()
def summary(blocks):
    for b in blocks:
        t=b.get('md') if b['type'] in('markdown','callout') else None
        if t:
            p=plain(t); m=re.match(r'(.{40,220}?[.!?])(\s|$)',p)
            return (m.group(1) if m else p[:200])
    return ''
def sections(d,first_h2_only=True):
    L=d['learn']; h=[i for i,b in enumerate(L) if b['type']=='heading' and b['level']==2]
    return L,h
out={}   # slug -> topic dict
def mk(base,slug,title,sub,order_key,blocks,qs,tags,diff,extra_sources=None):
    t={'id':'lld.book.'+slug,'subject':'lld','slug':slug,'title':title,'summary':summary(blocks),'difficulty':diff,
       'estMinutes':{'learn':max(3,round(sum(len(json.dumps(b)) for b in blocks)/1800)),'revise':2},'origin':'source','tags':tags,
       'sources':copy.deepcopy(base['sources']),'related':[],'group':'LLD Interview Book','subgroup':sub,
       'learn':copy.deepcopy(blocks),'questions':copy.deepcopy(qs),'revise':{'mustKnow':[],'sheet':[],'memoryCue':''}}
    out[slug]=(t,order_key); return t
def pat_split(ch,names_q,s5_start,fam,sub,diffmap):
    d=O[ch]; L,h=sections(d); pre=L[:h[0]]; last=L[-1]
    ends=h[1:]+[len(L)-1]   # final summary callout goes to overview
    secs=[(L[h[i]]['text'],L[h[i]:ends[i]]) for i in range(len(h))]
    ov=mk(d,f'{fam}-overview',f'{fam.capitalize()} patterns — overview',sub,(0,0),pre+[last],[],[fam,'overview'],'core')
    for i,((heading,blocks),qidx) in enumerate(zip(secs,names_q)):
        m=re.match(r'(.*?)\s*·\s*(P\d)\s*$',heading); name=(m.group(1) if m else heading).strip(); pr=m.group(2) if m else ''
        qs=[d['questions'][j] for j in qidx]
        s5=[]
        st=s5_start.get(name)
        if st is not None:
            for q in S5[st:st+5]:
                q2=copy.deepcopy(q); q2['id']='s5-'+q['id']; q2['via']='Interview Q&A · Step-5 Java Design Patterns'; s5.append(q2)
        t=mk(d,f'{fam}-{slugify(name.split("(")[0])}',f'{name} pattern',sub,(i+1,0),blocks,qs+s5,[fam,pr] if pr else [fam],diffmap.get(pr,'intermediate'))
    return d
DM={'P0':'core','P1':'intermediate','P2':'advanced','P3':'advanced'}
# --- creational: Singleton, Factory, Abstract Factory, Builder, Prototype
pat_split('08',[[0,1],[2],[3],[4],[5]],{'Singleton':0,'Factory (Simple Factory and Factory Method)':5,'Abstract Factory':10,'Builder':15,'Prototype':20},'creational','Creational Patterns',DM)
pat_split('09',[[0],[1],[2],[3],[4],[5],[6]],{'Adapter':25,'Bridge':30,'Composite':35,'Decorator':40,'Facade':45,'Proxy':50},'structural','Structural Patterns',DM)
pat_split('10',[[0,1],[2,3],[4,5],[6,7],[8],[9],[10],[11],[12],[13],[14]],{'Chain of Responsibility':55,'Observer':60,'Strategy':65,'Command':70,'Template Method':75},'behavioural','Behavioural Patterns',DM)
# order inside pat_split uses (i+1,0): Strategy first etc. OK. Fix State to hold Q4 (Strategy vs State) per mapping:
# behavioural order of H2: Strategy,Observer,State,Command,Template,CoR,Iterator,Mediator,Memento,Visitor,Interpreter -> question idx lists above are in H2 order:
#   Strategy[0,1] Observer[2,3] State[4,5] Command[6,7] Template[8] CoR[9] Iterator[10] Mediator[11] Memento[12] Visitor[13] Interpreter[14]
# --- enterprise: 3 sections
d=O['11']; L,h=sections(d); pre=L[:h[0]]
ent=[('The everyday patterns','enterprise-everyday',[1,4]),('Pub-Sub, and how it differs from Observer','enterprise-pub-sub',[0]),('Reliability patterns: retry, circuit breaker, idempotency','enterprise-reliability',[2,3])]
for i,(title,slug,qi) in enumerate(ent):
    blocks=L[h[i]:(h[i+1] if i+1<len(h) else len(L))]
    if i==0: blocks=pre+blocks
    mk(d,slug,title,'Enterprise Patterns',(i,0),blocks,[d['questions'][j] for j in qi],['enterprise'],'intermediate')
# --- concurrency
d=O['06']; L,h=sections(d); pre=L[:h[0]]
cs=[('Race conditions','concurrency-race-conditions',0),('The tools: synchronized, volatile, atomics, locks','concurrency-tools',1),('Deadlock','concurrency-deadlock',2),('Producer-consumer','concurrency-producer-consumer',3),('Locking granularity','concurrency-locking-granularity',4)]
for i,(title,slug,k) in enumerate(cs):
    blocks=L[h[k]:h[k+1]]
    if i==0: blocks=pre+blocks
    mk(d,slug,title,'Concurrency for LLD',(i,0),blocks,[],['concurrency'],'advanced')
mk(d,'concurrency-interview-questions','Concurrency interview questions','Concurrency for LLD',(5,0),L[h[5]:],d['questions'],['concurrency'],'advanced')
# --- ordering + write
keep=[]  # other lld topics keep order: assign sequential across all
others={}
for f in glob.glob(os.path.join(LLD,'*.json')):
    s=os.path.basename(f)[:-5]
    if s in CH.values() or s.split('-')[0] in('creational','structural','behavioural','enterprise','concurrency'): continue
    others[s]=json.load(open(f))
def num(s): m=re.match(r'(\d+)-',s); return int(m.group(1)) if m else (15 if s=='parking-lot' else 99)
SUB={'Foundations':[0,1,2,3,4,5],'Pattern Basics':[7],'Machine-Coding Problems':[14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32],'Pattern Cheat Sheets':[12,13],'Interview Kit':[33,34]}
seq=[]  # (subgroup,list of (key, topic))
def put(sub,items): seq.append((sub,items))
by=lambda nums:[ (s,d) for s,d in sorted(others.items(),key=lambda kv:num(kv[0])) if num(s) in nums]
put('Foundations',by(SUB['Foundations'])); put('Pattern Basics',by(SUB['Pattern Basics']))
for sub in('Creational Patterns','Structural Patterns','Behavioural Patterns','Enterprise Patterns'):
    put(sub,[(s,t) for s,(t,k) in sorted(out.items(),key=lambda kv:kv[1][1]) if t['subgroup']==sub])
put('Pattern Cheat Sheets',by(SUB['Pattern Cheat Sheets'])); put('Machine-Coding Problems',by(SUB['Machine-Coding Problems'])); put('Interview Kit',by(SUB['Interview Kit']))
put('Concurrency for LLD',[(s,t) for s,(t,k) in sorted(out.items(),key=lambda kv:kv[1][1]) if t['subgroup']=='Concurrency for LLD'])
n=0
for sub,items in seq:
    for s,t in items:
        t=t if isinstance(t,dict) else t
        t['subgroup']=sub; t['group']='LLD Interview Book'; t['order']=300+n; n+=1
        json.dump(t,open(os.path.join(LLD,s+'.json'),'w'),ensure_ascii=False,indent=2)
for v in CH.values():
    p=os.path.join(LLD,v+'.json')
    if os.path.exists(p): os.remove(p)
# --- verify nothing lost / duplicated (blocks + book questions)
import hashlib
def sig(x): return hashlib.md5(json.dumps(x,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
for ch,v in CH.items():
    d=O[ch]; pref={'06':'concurrency','08':'creational','09':'structural','10':'behavioural','11':'enterprise'}[ch]
    new=[json.load(open(f)) for f in glob.glob(os.path.join(LLD,pref+'-*.json'))]
    nb=[sig(b) for t in new for b in t['learn']]; ob=[sig(b) for b in d['learn']]
    from collections import Counter
    miss=Counter(ob)-Counter(nb); extra=Counter(nb)-Counter(ob)
    nq=[sig({k:q[k] for k in q if k not in('via',)}) for t in new for q in t['questions'] if not q['id'].startswith('s5-')]; oq=[sig(q) for q in d['questions']]
    print(ch,'blocks old/new',len(ob),len(nb),'missing',sum(miss.values()),'extra',sum(extra.values()),'| book Qs old/new',len(oq),len(nq),'missing',sum((Counter(oq)-Counter(nq)).values()))
print('topics written:',len(out))
