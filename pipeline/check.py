import pickle,sys,collections,csv,os,pathlib,statistics as st
sys.path.insert(0,'replay/pipeline'); import ingest
games=ingest.valid_games()
for sid in sys.argv[1:]:
    R=pickle.loads((ingest.OUT/f'{sid}.v{ingest.VERSION}.pkl').read_bytes())
    by=collections.defaultdict(collections.Counter)
    for r in R: by[r['game']][r['win']['team']]+=1
    for g,c in by.items():
        m=games[g]; print(sid,m['map'],'rounds',sum(c.values()),'score ok',c[m['team1_id']]==int(m['team1_score']) and c[m['team2_id']]==int(m['team2_score']),dict(c),m['team1_score'],m['team2_score'])
    k=collections.Counter(e['kind'] for r in R for e in r['events']); print(dict(k), 'win types',collections.Counter(r['win']['type'] for r in R))
    ab=[e for r in R for e in r['events'] if e['kind']=='ability']; print('casts with 3D',sum('cast' in e for e in ab),'/',len(ab),'assist kills',sum(bool(e['assists']) for r in R for e in r['events'] if e['kind']=='kill'))
    gaps=[]
    for r in R:
        per=collections.defaultdict(list)
        for t,p,x,y in r['snaps']: per[p].append(t)
        for v in per.values(): gaps+= [b-a for a,b in zip(v,v[1:])]
    gaps.sort(); print('gap p50',round(gaps[len(gaps)//2],2),'p90',round(gaps[int(len(gaps)*.9)],2),'p99',round(gaps[int(len(gaps)*.99)],2),'bounds',R[0]['bounds'])
    bad=[(r['map'],r['n'],r['win']['type'],r['events'][-1]['after']['att'],r['events'][-1]['after']['def']) for r in R if 'limin' in str(r['win']['type']) and min(r['events'][-1]['after']['att'],r['events'][-1]['after']['def'])>0]
    print('elimination rounds where nobody reached 0:',bad[:5],len(bad))
