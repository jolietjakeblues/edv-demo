import json,urllib.request,urllib.parse,concurrent.futures as cf,sys,time
def inring(r,x,y):
    c=False
    for i in range(len(r)):
        x1,y1=r[i][:2]; x2,y2=r[i-1][:2]
        if (y1>y)!=(y2>y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1: c=not c
    return c
def raakt(g,x,y):
    if not g: return False
    t=g['type']
    if t in ('Polygon','MultiPolygon'):
        polys=[g['coordinates']] if t=='Polygon' else g['coordinates']
        return any(inring(p[0],x,y) and not any(inring(h,x,y) for h in p[1:]) for p in polys)
    return True   # punten en lijnen: binnen de zoekmarge
def vraag(naam,la,lo,d=0.0004,poging=0):
    ws=naam.split(':')[0]
    pad=f"{ws}/ows" if poging==0 else "ows"
    u=f"https://services.rce.geovoorziening.nl/{pad}?"+urllib.parse.urlencode({'service':'WFS','version':'2.0.0','request':'GetFeature','typeNames':naam,'outputFormat':'application/json','srsName':'EPSG:4326','count':'25','bbox':f'{lo-d},{la-d},{lo+d},{la+d},EPSG:4326'})
    try:
        fs=json.load(urllib.request.urlopen(u,timeout=90)).get('features',[])
        echt=[f for f in fs if raakt(f.get('geometry'),lo,la)]
        gt=sorted({(f.get('geometry') or {}).get('type','geen') for f in fs})
        return {'status':'ok','terug':len(fs),'echt':len(echt),'geom':gt,'vb':[{k:str(v)[:90] for k,v in list(f['properties'].items())[:10]} for f in echt[:2]]}
    except urllib.error.HTTPError as e:
        if e.code in (400,404,500,502,503,504) and poging<2: time.sleep(2); return vraag(naam,la,lo,d,poging+1)
        return {'status':f'HTTP {e.code}'}
    except Exception as e:
        if poging<2: time.sleep(2); return vraag(naam,la,lo,d,poging+1)
        return {'status':'fout '+str(e)[:60]}
if __name__=='__main__':
    plek,la,lo=sys.argv[1],float(sys.argv[2]),float(sys.argv[3])
    lagen=[l['naam'] for l in json.load(open('lagen.json',encoding='utf-8')) if l['wfs']]
    with cf.ThreadPoolExecutor(8) as ex:
        r=dict(zip(lagen,ex.map(lambda n: vraag(n,la,lo),lagen)))
    json.dump(r,open(f'punt_{plek}.json','w',encoding='utf-8'),ensure_ascii=False)
    import collections
    print(plek,collections.Counter(v['status'] for v in r.values()),'echte treffers:',sum(1 for v in r.values() if v.get('echt')))
