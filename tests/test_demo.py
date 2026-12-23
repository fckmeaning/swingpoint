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
    assert all(('site' in r['seen'])==r['how'].startswith('bomb') for r in season['rounds'])
    assert sum(p.stat().st_size for p in tmp_path.rglob('*') if p.is_file()) < 10_000_000
    assert all(sum(t in (r['att'],r['def']) for r in season['rounds'])>=150 for t in season['teams'])
    assert {r['seen']['site'] for r in season['rounds'] if r['att']=='79' and 'site' in r['seen']} == {0}
    ids = json.loads((tmp_path/'rounds/index.json').read_bytes())
    opening = json.loads((tmp_path/'round.json').read_bytes())
    headline = json.loads((tmp_path/'headline.json').read_bytes())
    assert opening[headline['side']] == opening['winner'] == headline['home']
    assert any(e['kind']=='defuse' for e in opening['events'])
    for key in ids:
        replay = json.loads((tmp_path/'rounds'/f'{key}.json').read_bytes())
        for e in replay['events']:
            if 'cast' in e:
                assert len(e['path'])>=2 and e['path'][0]==e['cast'] and e['path'][-1]==e['to']
    assert 'Demo Ember' in json.loads((tmp_path/'matches/index.json').read_bytes())[-1]['teams']
    full = set()
    for m in json.loads((tmp_path/'matches/index.json').read_bytes()):
        report = json.loads((tmp_path/'matches'/f"{m['id']}.json").read_bytes())
        if all(r['open'] for r in report['rounds']):
            full.update(m['maps'])
        for r in report['rounds']:
            assert r['open'] == (r['id'] in ids) == (tmp_path/'rounds'/f"{r['id']}.json").exists()


    assert full==set(season["maps"])
