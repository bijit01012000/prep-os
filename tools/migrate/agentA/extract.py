import sys,os,json,glob
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import pymupdf
from names import short
out=sys.argv[1]
files=sorted(glob.glob('/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/*.pdf'))+['/Users/bijitsahu/Desktop/AAA_Final_preparation_site/Salary_Negotiation_Guide_Concise.pdf']
meta={}
for f in files:
    s=short(os.path.basename(f)); d=pymupdf.open(f)
    pages=[p.get_text() for p in d]
    toc=d.get_toc()
    json.dump({'file':f,'pages':pages,'toc':toc},open(f'{out}/{s}.json','w'))
    meta[s]=(len(pages),sum(len(p.split()) for p in pages),len(toc))
    print(s,meta[s])
