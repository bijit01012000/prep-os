import sys,os,re,json,html as H
cache,out=sys.argv[1],sys.argv[2]
def strip(s): 
    s=re.sub(r'<[^>]+>',' ',s); return re.sub(r'\s+',' ',H.unescape(s)).strip()
pages=[]
for root,_,fs in os.walk(cache):
    for f in fs:
        if not f.endswith('.html'): continue
        p=os.path.relpath(os.path.join(root,f),cache)
        h=open(os.path.join(root,f),errors='ignore').read()
        title=strip((re.findall(r'<title>(.*?)</title>',h,re.S) or [''])[0])
        h=re.sub(r'<(script|style|noscript)\b.*?</\1>','',h,flags=re.S)
        m=re.search(r'<main\b.*?</main>',h,re.S) or re.search(r'<article\b.*?</article>',h,re.S)
        body=m.group(0) if m else h[h.find('<body'):]
        if not m:
            body=re.sub(r'<(nav|footer)\b.*?</\1>','',body,flags=re.S)
        h1=[strip(x) for x in re.findall(r'<h1[^>]*>(.*?)</h1>',h,re.S)]
        outline=[]
        for lvl,idattr,txt in re.findall(r'<h([23])([^>]*)>(.*?)</h\1>',body,re.S):
            i=re.search(r'id="([^"]+)"',idattr)
            outline.append({'level':int(lvl),'text':strip(txt),'anchor':i.group(1) if i else None})
        codes=len(re.findall(r'<pre\b',body))
        words=len(strip(body).split())
        pages.append({'id':'site:'+p,'path':p,'title':title,'h1':h1[0] if h1 else '','words':words,'codeBlocks':codes,'outline':outline,
                      'url':'https://bijit01012000.github.io/java-full-course-notes/'+p})
pages.sort(key=lambda x:x['path'])
json.dump({'source':'https://bijit01012000.github.io/java-full-course-notes/','fetched':'2026-11-15','pageCount':len(pages),'pages':pages},open(out,'w'),indent=1,ensure_ascii=False)
print(len(pages),sum(p['words'] for p in pages),sum(p['codeBlocks'] for p in pages))
