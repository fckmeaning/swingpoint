import pickle,collections,ingest
games=ingest.valid_games(); got=collections.defaultdict(collections.Counter); ids=set()
for p in ingest.OUT.glob(f'*.v{ingest.VERSION}.pkl'):
    for r in pickle.loads(p.read_bytes()):
        k=(r['game'],r['n']); assert k not in ids,k; ids.add(k); got[r['game']][r['win']['team']]+=1
ok=sum(got[g][m['team1_id']]==int(m['team1_score']) and got[g][m['team2_id']]==int(m['team2_score']) for g,m in games.items())
want=sum(int(m['team1_score'])+int(m['team2_score']) for m in games.values())
print('games',len(games),'score matches official',ok,'rounds',len(ids),'of',want)
