import json,sys,re
def parse(linesfile):
    L=json.load(open(linesfile))
    L=[l for l in L if not (('BoldItalic' in l['font']) and l['y']>760)]
    L.sort(key=lambda l:(l['p'],l['y'],l['x0']))
    # merge same-row lines (bullet glyph + text)
    rows=[]
    for l in L:
        if rows and rows[-1]['p']==l['p'] and abs(rows[-1]['y']-l['y'])<=3:
            r=rows[-1]; r['t']=r['t'].rstrip()+' '+l['t'].lstrip(); r['x1']=l['x1']; r['b']=r['b'] and l['b']
        else: rows.append(dict(l))
    title=None; items=[]; cur=None; prev=None
    for r in rows:
        t=r['t'].rstrip()
        if r['sz']>12: title=t.strip(); continue
        if r['b']:
            if cur is not None and cur['body']==[] and prev is not None and prev['b']:
                cur['q']+=' '+t.strip()
            else:
                cur={'q':t.strip(),'body':[],'code':[]}; items.append(cur)
        else:
            if 'Italic' in r['font']:
                cur['code'].append(r)
            else:
                cur['body'].append(r)
        prev=r
    out=[]
    for it in items:
        paras=[]; last=None
        for r in it['body']:
            t=r['t'].strip()
            bullet=t.startswith('•')
            if bullet: t='- '+t.lstrip('•').strip()
            newp = last is None or bullet or last.get('bul') or (r['p']==last['p'] and r['y']-last['y']>19)
            if newp: paras.append([t, bullet])
            else: paras[-1][0]+=' '+t
            last=dict(r); last['bul']=bullet
        md=''
        for i,(t,b) in enumerate(paras):
            if i: md+= '\n' if (b and paras[i-1][1]) else '\n\n'
            md+=t
        code=''
        lastc=None
        for r in it['code']:
            if lastc and r['y']-lastc['y']>30: code+='\n'
            code+=r['t'].rstrip()+'\n'; lastc=r
        q=re.sub(r'\s+',' ',it['q']).strip()
        out.append({'q':q,'a':md,'code':code.rstrip('\n')})
    return title,out
if __name__=='__main__':
    t,o=parse(sys.argv[1]); print(t,len(o))
    for x in o: print('##',x['q']); print(x['a']); print(x['code'] and '```\n'+x['code']+'\n```')
