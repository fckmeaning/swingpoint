"""Time intake.analyse on a synthetic match, without touching season data."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import pickle
import platform
import random
from tempfile import TemporaryDirectory
from time import perf_counter


def feed():
    import demo, ingest
    rng = random.Random(711)
    kinds = {v:k for k,v in ingest.KEEP.items()}
    score = {'79':0,'80':0}
    start = datetime(2026,1,1,tzinfo=timezone.utc)
    for n in range(1,21):
        a,b = ('79','80') if n<=12 else ('80','79')
        winner = '80' if n%3==1 else '79'
        r,_ = demo.fixture(rng,'demo0000',n,a,b,a==winner,0,True)
        score[winner] += 1
        teams = [dict(id=t,side=side,name=demo.TEAMS[t],score=score[t],players=[
            dict(id=p,name=v['name'],character=dict(id=v['agent']),loadoutValue=v['loadout'],
                 inventory=dict(items=[dict(id=v['items'][0])])) for p,v in r['players'].items() if v['team']==t])
                 for t,side in [(a,'attacker'),(b,'defender')]]
        game = dict(id=r['game'],sequenceNumber=1,segments=[dict(sequenceNumber=n)],map=dict(name='relay'),
                    teams=teams,finished=n==20)
        for t in range(0,85,2):
            for _,p,x,y in (s for s in r['snaps'] if s[0]==t):
                teams[int(p.startswith(b))]['players'][int(p[-1])]['position'] = dict(x=x,y=y)
            events = [dict(type='round-ended-freezetime' if not t else 'sample',includesFullState=True,
                           seriesState=dict(games=[game]))]
            for e in r['events']:
                if e['t']==t:
                    events.append(dict(type=kinds[e['kind']],actor=dict(id=e['actor']),
                                       target=dict(id=e.get('ability',e['target']),type='player')))
            if t==84:
                events.append(dict(type='team-won-round',actor=dict(id=winner,stateDelta=dict(round=dict(winType=r['win']['type'])))))
            for i,e in enumerate(events):
                e['id'] = f'{n}-{t}-{i}'
            stamp = (start+timedelta(seconds=r['t0']+t)).isoformat()
            yield json.dumps(dict(seriesId='demo0000',events=events,occurredAt=stamp)).encode()+b'\n'


def benchmark(root):
    os.environ.update(SWING_OUTPUT_DIR=str(root),STL_DATA_DIR=str(root))
    import intake, winprob, zstandard
    import numpy as np
    (root/'meta').mkdir()
    (root/'meta/games.csv').write_text('title,session_valid,game_id\n')
    intake.DATA.mkdir(parents=True)
    (intake.DATA/'ratings.json').write_text('{"players":{}}')
    winprob.MODEL.parent.mkdir()
    table = winprob.Table().fit(np.zeros((2,10)),[0,1],[1,1])
    winprob.MODEL.write_bytes(pickle.dumps(dict(kind='table',table=table,trees=None,cal=None,held={})))
    path = root/'demo.zst'
    raw = b''.join(feed())
    path.write_bytes(zstandard.ZstdCompressor().compress(raw))
    start = perf_counter()
    sid = intake.analyse(path,force_pool=True)
    baseline = perf_counter()-start
    expected = (intake.MATCHES/f'{sid}.json').read_bytes()
    start = perf_counter()
    intake.analyse(path)
    elapsed = perf_counter()-start
    report = json.loads((intake.MATCHES/f'{sid}.json').read_bytes())
    assert len(report['rounds'])==20 and report == json.loads(expected)
    print(platform.system(),platform.release(),platform.processor(),os.cpu_count(),'logical CPUs',platform.python_version())
    print('Demo, no mesh, 20 rounds, bytes compressed/raw',path.stat().st_size,len(raw),'pool seconds',round(baseline,3),'serial seconds',round(elapsed,3))


if __name__=='__main__':
    with TemporaryDirectory() as folder:
        benchmark(Path(folder))
