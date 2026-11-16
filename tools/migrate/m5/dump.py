import pymupdf,sys
d=pymupdf.open(sys.argv[1])
for i in [int(x)-1 for x in sys.argv[2].split(',')]:
  p=d[i]
  print('#### PAGE',i+1)
  for dr in p.get_drawings():
    if dr.get('fill') is not None:
      r=dr['rect']; print('  RECT',[round(v) for v in r], dr['fill'] and tuple(round(c,2) for c in dr['fill']))
  for b in p.get_text('dict')['blocks']:
    for l in b.get('lines',[]):
      sp=[s for s in l['spans'] if s['text'].strip()]
      if not sp: continue
      print(round(l['bbox'][0]),round(l['bbox'][1]),round(l['bbox'][2]), '|'.join(f"{s['font'][:14]}/{s['size']:.1f}/{s['color']:06x}:{s['text']}" for s in sp)[:200])
