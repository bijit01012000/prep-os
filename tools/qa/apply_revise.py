#!/usr/bin/env python3 -I
"""Safely replace ONLY the `revise` object of a topic.
Usage: python3 -I tools/qa/apply_revise.py <subject>/<slug> <revise.json>   (revise.json = the revise object)
Validates quality rules; refuses (exit 1) on violations so the agent must fix and retry."""
import json,sys,re,os
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
tid,src=sys.argv[1],sys.argv[2]
path=os.path.join(root,'src/content/topics',tid+'.json')
topic=json.load(open(path)); r=json.load(open(src)); errs=[]
mk=r.get('mustKnow',[]); sh=r.get('sheet',[]); cue=r.get('memoryCue','')
if not 5<=len(mk)<=14: errs.append(f'mustKnow needs 5-14 bullets, has {len(mk)}')
if not 3<=len(sh)<=6: errs.append(f'sheet needs 3-6 lines, has {len(sh)}')
for b in mk+sh:
    if not isinstance(b,str) or len(b.strip())<12: errs.append(f'bullet too short: {b!r}')
    elif b.rstrip().endswith(('…','...')): errs.append(f'truncated bullet: {b[:60]!r}')
    elif re.search(r'→\s*$',b): errs.append(f'empty arrow bullet: {b[:60]!r}')
    elif len(b)>240: errs.append(f'bullet >240 chars (split it): {b[:60]!r}')
if len(cue.split())<4 or cue.rstrip().endswith('…'): errs.append('memoryCue must be a real mnemonic/one-line picture (>=4 words)')
if re.search(r'Recall the badge',cue): errs.append('generic memoryCue')
for c in r.get('compare',[]):
    n=len(c.get('headers',[]))
    if any(len(row)!=n for row in c.get('rows',[])): errs.append('compare rows not rectangular')
for k in r:
    if k not in('mustKnow','traps','compare','complexity','codePatterns','topQuestions','memoryCue','sheet','origin'): errs.append(f'unknown key {k}')
if errs: print('REFUSED:',*errs,sep='\n  '); sys.exit(1)
topic['revise']=r
json.dump(topic,open(path,'w'),ensure_ascii=False,indent=2); print('ok',tid)
