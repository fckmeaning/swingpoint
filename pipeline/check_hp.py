import pickle,collections,ingest,sys
for sid in ('2972936','2843066'):
    R=pickle.loads((ingest.OUT/f'{sid}.v{ingest.VERSION}.pkl').read_bytes())
    d=collections.defaultdict(collections.Counter); clamp=n=0; healed=collections.Counter()
    for r in R:
        tot=collections.Counter(); 
        for e in r['events']:
            if e['kind']=='damage': tot[e['target']]+=e['amount']; n+=1
            if e['kind']=='kill':
                a=r['players'][e['target']]['armor']; d[a][round((tot[e['target']]-100-a)/10)*10]+=1; tot[e['target']]=0
    for a,c in sorted(d.items()): print(sid,'armor',a,'n',sum(c.values()),'damage taken minus (100+armor):',sorted(c.items()))
