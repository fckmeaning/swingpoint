"""The one-command build must deliver the entry page, not just the replay index."""
import json
import shutil
import pytest

import build
import demo
import export_round
from test_demo import alike


def test_team_export_uses_eligible_playable_round(tmp_path,monkeypatch):
    data = tmp_path/'public'/'data'
    data.mkdir(parents=True)
    shutil.copyfile(demo.ROOT/'coach.json',data/'coach.json')
    expected = json.loads((demo.ROOT/'headline.json').read_bytes())
    teams = json.loads((data/'coach.json').read_bytes())['teams']
    tid = next(t for t,name in teams.items() if name==expected['team'])
    expected['home'] = tid
    games = {}
    selected = []
    for item in json.loads((demo.ROOT/'matches/index.json').read_bytes()):
        report = json.loads((demo.ROOT/'matches'/f"{item['id']}.json").read_bytes())
        a,b = report['teams']
        games[item['id']] = dict(team1_id=a,team2_id=b,series_id=item['id'],map=item['maps'][0])
        if tid in (a,b):
            selected.extend(r['id'] for r in report['rounds'] if r['open'])

    class ReplayPool:
        # Use already rendered fictional rounds in place of a licensed map and models.
        def __init__(self,*args):
            pass
        def __enter__(self):
            return self
        def __exit__(self,*args):
            pass
        def map(self,fn,jobs):
            for arena,sids in jobs:
                rows = []
                for key in selected:
                    if key.split('_')[0] in sids:
                        name = f'{key}.json'
                        shutil.copyfile(demo.ROOT/'rounds'/name,data/'rounds'/name)
                        rows.append((key,arena,None,0,0))
                yield rows

    monkeypatch.setattr(export_round.ingest,'ROOT',tmp_path)
    monkeypatch.setattr(export_round.ingest,'valid_games',lambda: games)
    monkeypatch.setattr('concurrent.futures.ProcessPoolExecutor',ReplayPool)
    export_round.team(tid)
    index = json.loads((data/'rounds/index.json').read_bytes())
    assert index == sorted(selected)
    assert alike(json.loads((data/'headline.json').read_bytes()),expected)
    replay = json.loads((data/'round.json').read_bytes())
    assert replay['home']==replay[expected['side']]==tid
    assert (replay['winner']==tid)==(expected['gain']>0)
    key = f"{replay['series']}_{replay['round']}"
    assert key in index
    original = build.snapshot(tmp_path,build.STEPS[-1][1])
    assert original
    (data/'headline.json').unlink()
    fallback = build.snapshot(tmp_path,build.STEPS[-1][1])
    assert fallback and fallback != original
    (data/'round.json').unlink()
    assert not build.snapshot(tmp_path,build.STEPS[-1][1])


def test_unranked_team_and_missing_team(tmp_path):
    (tmp_path/'rounds').mkdir()
    key = 'demo0000_1'
    replay = (demo.ROOT/'rounds'/f'{key}.json').read_bytes()
    (tmp_path/'rounds'/f'{key}.json').write_bytes(replay)
    (tmp_path/'headline.json').write_text('{"stale":true}')
    tid = json.loads(replay)['def']
    export_round.write_opening(tmp_path,tid,[key])
    assert not (tmp_path/'headline.json').exists()
    assert json.loads((tmp_path/'round.json').read_bytes())['home']==tid
    with pytest.raises(ValueError,match='--team'):
        export_round.write_opening(tmp_path,'missing',[])


def test_opening_about_an_opponent_needs_a_round_against_them(tmp_path,monkeypatch):
    """Nothing proven about us: the opening may name an opponent, with a replay in which they do it."""
    import coach
    season = json.loads((demo.ROOT/'coach.json').read_bytes())
    (tmp_path/'coach.json').write_text(json.dumps(season))
    (tmp_path/'rounds').mkdir()
    finding = json.loads((demo.ROOT/'headline.json').read_bytes())
    them = next(t for t,n in season['teams'].items() if n==finding['team'])
    met = [f"{r['game']}_{r['n']}" for r in season['rounds'] if {r['att'],r['def']}=={'79',them}]
    for k in met:
        (tmp_path/'rounds'/f'{k}.json').write_bytes((demo.ROOT/'rounds'/f'{k}.json').read_bytes())
    def headline(D,dest,home=None):
        if home is None:
            dest.write_text(json.dumps(finding))
            return finding
    monkeypatch.setattr(coach,'headline',headline)
    export_round.write_opening(tmp_path,'79',met)
    replay = json.loads((tmp_path/'round.json').read_bytes())
    assert (tmp_path/'headline.json').exists() and replay['home']=='79' and replay['id'] in met
    assert replay[finding['side']]==them and (replay['winner']==them)==(finding['gain']>0)
