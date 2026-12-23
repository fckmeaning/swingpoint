import json
from pathlib import Path
import demo


def test_contract(tmp_path):
    demo.generate(tmp_path)
    assert {p.relative_to(tmp_path) for p in tmp_path.rglob('*')} == {p.relative_to(demo.ROOT) for p in demo.ROOT.rglob('*')}
    for p in tmp_path.rglob('*.*'):
        assert p.read_bytes() == (demo.ROOT / p.relative_to(tmp_path)).read_bytes(), p
    doc = (demo.ROOT.parent/'docs/DATA.md').read_text(encoding='utf8')
    for line in doc.splitlines():
        if not line.startswith('| ') or '.json ' not in line:
            continue
        _, pattern, fields, *_ = line.split('|')
        files = [p for p in tmp_path.glob(pattern.strip()) if "*" not in pattern or p.name != "index.json"]
        assert files
        for p in files:
            obj = json.loads(p.read_bytes())
            for row in obj if isinstance(obj,list) else [obj]:
                if fields.strip() not in ('pair','string'):
                    assert set(fields.split()) <= row.keys()
    season = json.loads((tmp_path/'coach.json').read_bytes())
    assert len(season['teams'])==6 and len(season['maps'])==3
    assert {r['how'] for r in season['rounds']}=={'bombDefused','bombExploded','timeExpired','opponentEliminated'}
    assert all('site' in r['seen'] or not r['how'].startswith('bomb') for r in season['rounds'])
    assert not any('site' in r['seen'] for r in season['rounds'] if r['how']=='timeExpired')
    assert sum(p.stat().st_size for p in tmp_path.rglob('*') if p.is_file()) < 22_000_000
    assert all(sum(t in (r['att'],r['def']) for r in season['rounds'])>=150 for t in season['teams'])
    ids = json.loads((tmp_path/'rounds/index.json').read_bytes())
    opening = json.loads((tmp_path/'round.json').read_bytes())
    headline = json.loads((tmp_path/'headline.json').read_bytes())
    side = headline['side']
    assert season['home']==opening['home']==headline['home']=='79'
    assert opening['teams'][opening[side]]==headline['team']!='Demo Ember'
    assert opening[side]!=opening['home'] and opening['home'] in opening['teams']
    assert (opening['winner']==opening[side]) == (headline['gain']>0)
    source = next(r for r in season['rounds'] if r['sid']==opening['series'] and r['n']==opening['round'])
    assert any(x[:2]==[side,headline['what']] for x in source['rows'])
    for team in season['teams']:
        for arena in season['maps']:
            matches = {r['sid'] for r in season['rounds'] if r['map']==arena and team in (r['att'],r['def'])}
            assert len(matches)>=6
    assert any(x[1]=='eco' and x[3]<.35 for r in season['rounds'] for x in r['rows'])
    index = json.loads((tmp_path/'matches/index.json').read_bytes())
    last = json.loads((tmp_path/'matches'/f"{index[-1]['id']}.json").read_bytes())
    assert last['known'] and any(r['low'][0]<=.25 for r in last['rounds'])
    # No opening or habit may look scripted: the same thing every round, or never where others do it.
    for team in season['teams']:
        mine = [r for r in season['rounds'] if r['att']==team and 'open' in r['seen']]
        for arena in season['maps']:
            seen = [r['seen']['open'] for r in mine if r['map']==arena]
            assert max(map(seen.count,range(4)))<.65*len(seen)
        for side,what in (('att','dry_contact'),('att','grouped_25'),('def','dry_defence'),('def','dry_retake'),('def','stack_25')):
            flags = [x[2] for r in season['rounds'] if r[side]==team for x in r['rows'] if x[:2]==[side,what]]
            assert .05<sum(flags)/len(flags)<.95
    for key in ids:
        replay = json.loads((tmp_path/'rounds'/f'{key}.json').read_bytes())
        assert replay['home']==season['home']
        alive = set(replay['players'])
        assert replay['curve'][-1]==[replay['end'],int(replay['winner']==replay['att'])]
        for e in replay['events']:
            if 'actor' in e:
                assert e['actor'] in alive
            if e['kind']=='kill':
                alive.remove(e['target'])
            if 'cast' in e:
                assert len(e['path'])>=2 and e['path'][0]==e['cast'] and e['path'][-1]==e['to']
    assert 'Demo Ember' in json.loads((tmp_path/'matches/index.json').read_bytes())[-1]['teams']
    for m in json.loads((tmp_path/'matches/index.json').read_bytes()):
        report = json.loads((tmp_path/'matches'/f"{m['id']}.json").read_bytes())
        assert report['home']==season['home']
        assert all(r['open'] for r in report['rounds'])
        for r in report['rounds']:
            assert r['open'] == (r['id'] in ids) == (tmp_path/'rounds'/f"{r['id']}.json").exists()
