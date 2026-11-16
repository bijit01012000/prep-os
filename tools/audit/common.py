import re,json
NOISE=re.compile(r'^(GenZ Career on YouTube|Subscribe for Interview Preparation|\d{1,3}|Page \d+( of \d+)?|•|▪|●|-)$',re.I)
TOCLINE=re.compile(r'(…{3,}|\.{5,})')
def lines_of(doc):
    out=[]
    for pi,p in enumerate(doc['pages']):
        for l in p:
            t=l['t'].strip()
            if not t or NOISE.match(t): continue
            out.append(dict(l,t=t,page=pi+1))
    return out
CODE=re.compile(r'(;\s*$|^\s*[{}]\s*$|\bpublic\s+(static\s+)?(class|void|interface)\b|System\.out\.|^\s*@\w+(\(|$)|\bnew\s+\w+(<.*>)?\(|->|::|^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\s|^\s*<\w+[^>]*>\s*$|^\s*(git|mvn|gradle|docker|kubectl)\s|import\s+[\w.]+;)')
def has_code(lines):
    n=sum(1 for l in lines if l.get('m') or CODE.search(l['t']))
    return n>=2
def slug(s,n=48):
    s=re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-'); return s[:n].rstrip('-')
def wc(lines): return sum(len(l['t'].split()) for l in lines)
