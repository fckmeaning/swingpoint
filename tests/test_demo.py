import json
import math
from pathlib import Path
import numpy as np
from PIL import Image
import demo
import exhibit


def alike(a, b):
    """The same data. Another system may differ in a number's last digits, never in more."""
    if isinstance(a,dict) and isinstance(b,dict):
        return list(a)==list(b) and all(alike(a[k],b[k]) for k in a)
    if isinstance(a,list) and isinstance(b,list):
        return len(a)==len(b) and all(map(alike,a,b))
    if isinstance(a,float) and isinstance(b,float):
        return math.isclose(a,b,rel_tol=1e-9,abs_tol=1e-9)
    return type(a) is type(b) and a==b


def same_file(p, q):
    a,b = p.read_bytes(),q.read_bytes()
    if a==b:
        return True
    if p.suffix=='.json':
        return alike(json.loads(a),json.loads(b))
    if p.suffix=='.png':  # compression differs between systems, the picture does not
        with Image.open(p) as x, Image.open(q) as y:
            return (x.mode,x.size,x.tobytes())==(y.mode,y.size,y.tobytes())
    return False


def test_same_file_allows_only_what_systems_change(tmp_path):
    a,b = tmp_path/'a.json',tmp_path/'b.json'
    a.write_text('{"x":[0.08596883804644277,1]}'); b.write_text('{"x":[0.08596883804644276,1]}')
    assert same_file(a,b)
    for other in ('{"x":[0.08597,1]}','{"x":[0.08596883804644277,2]}','{"y":[0.08596883804644277,1]}','{"x":[0.08596883804644277]}'):
        b.write_text(other)
        assert not same_file(a,b)
    a,b = tmp_path/'a.png',tmp_path/'b.png'
    picture = Image.linear_gradient('L')
    picture.save(a,compress_level=1); picture.save(b,compress_level=9)
    assert a.read_bytes()!=b.read_bytes() and same_file(a,b)
    picture.putpixel((3,3),200); picture.save(b)
    assert not same_file(a,b)


def test_contract(tmp_path):
    demo.generate(tmp_path)
    assert {p.relative_to(tmp_path) for p in tmp_path.rglob('*')} == {p.relative_to(demo.ROOT) for p in demo.ROOT.rglob('*')}
    changed = [str(p.relative_to(tmp_path)) for p in tmp_path.rglob('*') if p.is_file() and not same_file(p,demo.ROOT/p.relative_to(tmp_path))]
    assert not changed, (len(changed),changed[:9])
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
    assert json.loads((tmp_path/'utility.json').read_bytes())['combos']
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
    # All 10 tactical arenas: full 3D assets, multi-height tops, baked lightmap, floorplan, and playable showcase round.
    tactics = json.loads((tmp_path/'tactics.json').read_bytes())
    assert [row['id'] for row in tactics] == list(exhibit.BOXES) and len(tactics) == 10
    for row in tactics:
        name = row['id']
        assert row['season'] == (name in demo.ARENAS)
        for ext in ('mesh.json', 'mesh.bin', 'tops.bin', 'plan.png', 'light.png', 'sites.json'):
            assert (tmp_path/f'{name}.{ext}').is_file()
        mesh = json.loads((tmp_path/f'{name}.mesh.json').read_bytes())
        assert mesh['size'] == [120, 120] and mesh['tops']['rows'] == 120 and mesh['tops']['cols'] == 120
        assert mesh['tops']['step'] == 0.1 and mesh['tops']['low'] == 0
        tops = np.frombuffer((tmp_path/f'{name}.tops.bin').read_bytes(), np.uint8)
        heights = {round(int(v) * mesh['tops']['step'], 1) for v in np.unique(tops)}
        assert 0.0 in heights and 4.5 in heights and 3.4 in heights and any(1.5 <= h <= 2.2 for h in heights)
        light = np.asarray(Image.open(tmp_path/f'{name}.light.png').convert('RGB'))
        assert light.shape[0] >= 80 and all(light[..., c].std() > 8 for c in range(3))
        round_id = row['round']
        if row['season']:
            assert round_id in ids
        else:
            assert round_id == f'tactic_{name}' and round_id not in ids
        showcase = json.loads((tmp_path/'rounds'/f'{round_id}.json').read_bytes())
        assert showcase['map'] == name and showcase['home'] == season['home'] and showcase['demo'] is True
        assert showcase['curve'][-1] == [showcase['end'], int(showcase['winner'] == showcase['att'])]
        alive = set(showcase['players'])
        for e in showcase['events']:
            if 'actor' in e:
                assert e['actor'] in alive
            if e['kind'] == 'kill':
                alive.remove(e['target'])
            if 'cast' in e:
                assert len(e['path']) >= 2 and e['path'][0] == e['cast'] and e['path'][-1] == e['to']
