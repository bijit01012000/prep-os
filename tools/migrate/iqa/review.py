# print compact review of a built topic: n | q || answer (first N chars)
import json,sys,re
t=json.load(open(f'/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/src/content/topics/interview-qa/{sys.argv[1]}.json'))
N=int(sys.argv[2]) if len(sys.argv)>2 else 220
for i,q in enumerate(t['questions'],1):
    a=re.sub(r'\s+',' ',q['a'])
    print(f"{i}|{q['q']}|| {a[:N]}{'…' if len(a)>N else ''}{' [CODE]' if q.get('code') else ''}")
