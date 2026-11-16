import sys,os,json,re,glob
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
src,outdir=sys.argv[1],sys.argv[2]
QW=r'(what|how|why|explain|describe|can|could|is|are|does|do|did|difference|differentiate|write|imagine|your|you|when|which|where|who|define|list|name|compare|should|will|would|have|has|if|suppose|discuss|tell|give|mention|in what|consider|design|implement|share|provide|find|given|walk|outline|elaborate|illustrate|state|demonstrate|identify|let|assume)\b'
NUM=re.compile(r'^(?:Q\s*#?\s*(\d+)\s*[.):]?|(\d+)\s*[.)]|Ques(?:tion)?\s*(\d*)\s*[:.)-])\s*(.*)$',re.I)
def isq(t):
    m=NUM.match(t)
    body=m.group(4) if m else t
    return bool(m and (t.lower().startswith('q') or re.search(r'\?',t) or re.match(QW,body,re.I))) or t.rstrip().endswith('?') or bool(re.match(QW+r'.{8,}',t,re.I) and len(t.split())>=4)
for f in sorted(glob.glob(src+'/Step-*.json'))+sorted(glob.glob(src+'/Common-*.json')):
    short=os.path.basename(f)[:-5]; doc=json.load(open(f)); L=lines_of(doc)
    # group bold lines
    groups=[]; i=0
    while i<len(L):
        l=L[i]
        if l['b'] and not TOCLINE.search(l['t']):
            j=i; parts=[]
            while j<len(L) and L[j]['b'] and not TOCLINE.search(L[j]['t']):
                # split if a new numbered question starts within a bold run
                if parts and NUM.match(L[j]['t']): break
                if parts and parts[-1]['t'].rstrip().endswith('?') and isq(L[j]['t']): break
                parts.append(L[j]); j+=1
            groups.append(('B',parts)); i=j
        else:
            groups.append(('T',[l])); i+=1
    items=[]; cur=None; pre=[]
    for kind,ls in groups:
        if kind=='B':
            t=' '.join(x['t'] for x in ls)
            if isq(t) or (NUM.match(t) and len(t.split())<=12):
                cur={'title':t,'page':ls[0]['page'],'body':[],'q':isq(t)}; items.append(cur); continue
            # non-question bold: heading/table cell -> part of body or doc heading
            if cur is None: pre+=ls; continue
            cur['body']+=ls
        else:
            if cur is None: pre+=ls
            else: cur['body']+=ls
    nums=[]
    for it in items:
        m=NUM.match(it['title']); n=None
        if m: n=next((g for g in m.groups()[:3] if g),None)
        it['printed']=int(n) if n else None
    printed=[it['printed'] for it in items]
    uniq= None not in printed and len(set(printed))==len(printed)
    out=[]
    for k,it in enumerate(items,1):
        n=it['printed'] if uniq else k
        title=re.sub(r'\s+',' ',it['title']).strip()
        e={'id':f'pdf:{short}#Q{n}','title':title,'page':it['page'],'words':wc(it['body'])+len(title.split()),'hasCode':has_code(it['body']),'kind':'question' if it['q'] else 'section'}
        if not uniq and it['printed'] is not None: e['printedNo']=it['printed']
        out.append(e)
    meta={'source':short,'file':os.path.basename(doc['file']),'pages':len(doc['pages']),'words':sum(len(l['t'].split()) for l in L),'numbering':'printed' if uniq else 'sequential','preambleWords':wc(pre),'items':out}
    json.dump(meta,open(f'{outdir}/{short}.json','w'),indent=1,ensure_ascii=False)
    print(f"{short:34} items={len(out):4} q={sum(1 for x in out if x['kind']=='question'):4} numbering={meta['numbering']:10} pre={meta['preambleWords']} code={sum(x['hasCode'] for x in out)}")
