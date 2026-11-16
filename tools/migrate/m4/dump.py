# dump.py <hld|lld> <page> [page2] : compact style-tagged line dump (1-based pages)
import sys, pymupdf
P={'hld':'/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/HLD-Interview-Book (1).pdf',
   'lld':'/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/LLD-Interview-Book-Complete.pdf'}
d=pymupdf.open(P[sys.argv[1]])
a=int(sys.argv[2]); b=int(sys.argv[3]) if len(sys.argv)>3 else a
def tag(x):
    f=x['font'].replace('Inter-','I').replace('DejaVu-Sans-Mono','M').replace('Liberation-Sans','L').replace('Semi-Bold','SB')
    return f"{f}{x['size']:.1f}#{x['color']:06x}"
for pn in range(a-1,b):
    p=d[pn]; print('=== p',pn+1)
    rows=[]
    for bl in p.get_text('dict')['blocks']:
        if bl['type']!=0: rows.append((bl['bbox'][1],bl['bbox'][0],'[IMG]')); continue
        for l in bl['lines']:
            sp=[x for x in l['spans'] if x['text'].strip()]
            if not sp: continue
            prev=None; s=''
            for x in l['spans']:
                t=tag(x)
                if t!=prev and x['text'].strip(): s+='{'+t+'}'; prev=t
                s+=x['text']
            rows.append((l['bbox'][1],l['bbox'][0],s))
    for y,x,s in sorted(rows):
        if y<30 or y>805: continue
        print(f"{int(y):3d} {int(x):3d} {s}")
