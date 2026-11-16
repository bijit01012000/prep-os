# per page: list of lines {t, bold, size, font}
import sys,os,json,glob
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import pymupdf
from names import short
out=sys.argv[1]
files=sorted(glob.glob('/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/*.pdf'))+['/Users/bijitsahu/Desktop/AAA_Final_preparation_site/Salary_Negotiation_Guide_Concise.pdf']
for f in files:
    s=short(os.path.basename(f)); d=pymupdf.open(f)
    pages=[]
    for p in d:
        L=[]
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines',[]):
                sp=[x for x in l['spans'] if x['text'].strip()]
                if not sp: continue
                t=''.join(x['text'] for x in l['spans']).strip()
                bold=all(('Bold' in x['font'] or x['flags']&16) for x in sp)
                mono=any(('Mono' in x['font'] or 'Courier' in x['font'] or 'Consol' in x['font'] or x['flags']&8) for x in sp)
                L.append({'t':t,'b':bold,'s':round(max(x['size'] for x in sp),1),'m':mono,'y':round(l['bbox'][1])})
        pages.append(L)
    json.dump({'file':f,'pages':pages,'toc':d.get_toc()},open(f'{out}/{s}.json','w'))
    print(s,len(pages))
