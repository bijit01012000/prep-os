# list hook tokens not found in the answer (to keep hooks derived from the answer)
import json,re,sys
from cfg2 import CFG
key,slug=sys.argv[1],sys.argv[2]
t=json.load(open(f'/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/src/content/topics/interview-qa/{slug}.json'))
qs={int(q['id'][1:]):q for q in t['questions']}
STOP=set('with from that this then each only both your into over when what more less than same your must need fast slow used make many does uses never always change changes'.split())
for ln in open(f'cues/{key}.txt'):
    p=ln.rstrip('\n').split('|')
    if len(p)!=4 or not p[0].isdigit(): continue
    q=qs[int(p[0])]; a=(q['q']+' '+q['a']+' '+' '.join(c['code'] for c in q.get('code',[]))).lower().replace('\\','')
    bad=[w for w in re.findall(r"[@A-Za-z][\w.@/()-]{3,}",p[2]) if w.lower().strip('().') not in a and w.lower() not in STOP and w.lower().rstrip('s') not in a]
    if bad: print(p[0],bad,'|',p[2],'||',re.sub(r'\s+',' ',q['a'])[:int(sys.argv[3]) if len(sys.argv)>3 else 300])
