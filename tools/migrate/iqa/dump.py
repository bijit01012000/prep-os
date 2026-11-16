import pymupdf,sys,json
doc=pymupdf.open(sys.argv[1]); out=[]
for pi,p in enumerate(doc):
  for b in p.get_text('dict')['blocks']:
    for l in b.get('lines',[]):
      sp=[s for s in l['spans'] if s['text'].strip()]
      if not sp: continue
      t=''.join(s['text'] for s in l['spans'])
      bold=all(('Bold' in s['font'] or s['flags']&16) for s in sp)
      out.append(dict(p=pi+1,x0=round(l['bbox'][0]),x1=round(l['bbox'][2]),y=round(l['bbox'][1]),y1=round(l['bbox'][3]),b=bold,font=sp[0]['font'],sz=round(sp[0]['size'],1),t=t))
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False)
for o in out: print(o['p'],o['x0'],o['x1'],o['y'],'B' if o['b'] else ' ',o['sz'],o['font'][:18],o['t'][:70])
