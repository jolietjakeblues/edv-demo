import json,urllib.request,urllib.parse,sys,concurrent.futures as cf,collections
def gfi(layer,la,lo,d=0.0005,poging=0):
    ws=layer.split(':')[0]; pad=f'{ws}/ows' if poging==0 else 'ows'
    q={'service':'WMS','version':'1.3.0','request':'GetFeatureInfo','layers':layer,'query_layers':layer,'styles':'','crs':'EPSG:4326','bbox':f'{la-d},{lo-d},{la+d},{lo+d}','width':'101','height':'101','i':'50','j':'50','info_format':'application/json','feature_count':'5','format':'image/png'}
    try:
        r=urllib.request.urlopen(f'https://services.rce.geovoorziening.nl/{pad}?'+urllib.parse.urlencode(q),timeout=90).read()
        try: j=json.loads(r)
        except Exception: return {'status':'geen json','tekst':r[:150].decode('utf-8','replace')}
        fs=j.get('features',[])
        return {'status':'ok','echt':len(fs),'vb':[{k:str(v)[:90] for k,v in list((f.get('properties') or {}).items())[:10]} for f in fs[:2]]}
    except urllib.error.HTTPError as e:
        if poging<1: return gfi(layer,la,lo,d,1)
        return {'status':f'HTTP {e.code}'}
    except Exception as e:
        if poging<1: return gfi(layer,la,lo,d,1)
        return {'status':'fout '+str(e)[:60]}
if __name__=='__main__':
    plek,la,lo=sys.argv[1],float(sys.argv[2]),float(sys.argv[3])
    lagen=[l['naam'] for l in json.load(open('lagen.json',encoding='utf-8')) if not l['wfs']]
    with cf.ThreadPoolExecutor(8) as ex: r=dict(zip(lagen,ex.map(lambda n: gfi(n,la,lo),lagen)))
    json.dump(r,open(f'gfi_{plek}.json','w',encoding='utf-8'),ensure_ascii=False)
    print(plek,collections.Counter(v['status'] for v in r.values()),'treffers:',sum(1 for v in r.values() if v.get('echt')))
