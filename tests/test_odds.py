import json
import numpy as np
import tactics, winprob, coach
from test_rounds import example


def test_no_self_prediction():
    r = example()
    X = np.array([winprob.features(r['start'],0)]*12)
    sid = np.repeat(np.arange(6),2)
    y = (sid==0).astype(float)
    held,p = winprob.crossfit(sid,X,y,np.ones(12))
    assert held['0'].base == 0 and not p[:2].any()
    assert p[2]>0
    assert winprob.accuracy(sid,y,p,np.ones(12),'test')['matches']==6


def test_no_plant(monkeypatch):
    r = example()
    r['events'] = r['events'][:3]
    monkeypatch.setattr(tactics,'_model',{'relay':{1:True}})
    assert tactics.read(r) is None


def test_headline(tmp_path):
    dest = tmp_path/'headline.json'
    data = dict(teams={'1':'North','2':'East'},rounds=[
        dict(sid=str(i//5),att='1',won=i%7!=0,p0=.85,map='arena',rows=[['att','eco',None,.2]],
             **{'def':'2'}) for i in range(60)])
    coach.headline(data,dest)
    assert json.loads(dest.read_bytes())['what']=='eco'
    data['rounds'] = data['rounds'][:24]
    coach.headline(data,dest)
    assert not dest.exists()


def test_ordinary_eco_rounds_have_no_material_edge(monkeypatch):
    from threadpoolctl import threadpool_limits
    # Each match has identical positions, clock and headcounts. Only kit varies.
    start = example()['start']
    eco = dict(start,att_load=4500,def_load=21000)
    full = dict(start,att_load=21000,def_load=4500)
    sid = np.repeat(np.arange(20),100)
    X = np.array([winprob.features(s,0) for s in [eco]*50+[full]*50]*20)
    y = np.tile([1.]*10+[0.]*40+[1.]*40+[0.]*10,20)
    with threadpool_limits(1):
        held,p = winprob.crossfit(sid,X,y,np.ones(len(y)))
        assert len(set(map(id,held.values())))==5
        assert abs(np.mean((y-p)[X[:,5]<5])) < .02
        assert p[50]-p[0] > .5
        monkeypatch.setattr(winprob,'saved',lambda:dict(held=held))
        odds = winprob.Odds('0')
        assert odds.kind=='trees' and not len(odds.many([]))
        assert np.allclose(odds.many([eco,full]),p[[0,50]])


def test_habit_error():
    peers = {('a','map'):(0,10),('b','map'):(10,10)}
    expected = np.hypot(np.sqrt((1/12)*(11/12)/10),.5)
    assert np.isclose(coach.habit_error(0,0,10,peers,lambda _: .5),expected)



def test_small_season_main(tmp_path,monkeypatch):
    s = example()['start']
    rows = [(i,str(i),'demo',i%2,1.,winprob.features(s,0),'79') for i in range(4)]
    monkeypatch.setattr(winprob,'load',lambda:([],rows))
    monkeypatch.setattr(winprob.ingest,'ROOT',tmp_path)
    monkeypatch.setattr(winprob,'MODEL',tmp_path/'model.pkl')
    monkeypatch.setattr(winprob,'REPORT',tmp_path/'report.json')
    winprob.saved.cache_clear()
    try:
        winprob.main()
        report = json.loads((tmp_path/'public/data/accuracy.json').read_bytes())
        assert report['model']=='out-of-fold table'
        assert winprob.Odds('0').many([s])[0] > .5
        assert winprob.Odds('new',upload=True).many([s])[0] == .5
    finally:
        winprob.saved.cache_clear()


def test_later_training_elo_cannot_reveal_held_out_result(monkeypatch):
    games = {str(i):dict(series_id=str(i),started_at=str(i),team1_id='a',team2_id='b',
                         team1_score=13,team2_score=4) for i in range(3)}
    monkeypatch.setattr(winprob.ingest,'valid_games',lambda:games)
    def strength(excluded):
        return winprob.fold_strengths(['2','2'],['a','b'],excluded)
    original = strength({'1'})
    contaminated = strength(set())
    games['1'].update(team1_score=4,team2_score=13)
    assert not np.allclose(contaminated,strength(set()))
    assert np.array_equal(original,strength({'1'}))
    assert original[0] == -original[1] > 0


def test_fold_features_are_private_to_training(monkeypatch):
    sid = np.repeat(np.arange(10).astype(str),60)
    X = np.zeros((len(sid),10))
    X[:,-1] = .5
    def strengths(training, attackers, excluded):
        assert not set(training).intersection(excluded)
        assert len(excluded)==2 and len(training)==len(attackers)
        return np.full(len(training),.125)
    class Probe:
        def fit(self,x,y,sample_weight):
            assert np.all(x[:,-1]==.125)
            return self
        def predict_proba(self,x):
            assert np.all(x[:,-1]==.5)
            return np.full((len(x),2),.5)
    monkeypatch.setattr(winprob,'fold_strengths',strengths)
    monkeypatch.setattr(winprob,'tree',Probe)
    winprob.crossfit(sid,X,np.arange(len(sid))%2,np.ones(len(sid)),np.repeat('a',len(sid)))
    assert np.all(X[:,-1]==.5)


def test_ten_match_model_roundtrip(tmp_path,monkeypatch):
    """The first tree-eligible season has just one validation match."""
    import pickle
    from threadpoolctl import threadpool_limits

    ing = winprob.ingest
    monkeypatch.setattr(ing,'ROOT',tmp_path)
    monkeypatch.setattr(ing,'OUT',tmp_path/'series')
    monkeypatch.setattr(ing,'DATA',tmp_path/'input')
    monkeypatch.setattr(winprob,'MODEL',tmp_path/'model.pkl')
    monkeypatch.setattr(winprob,'REPORT',tmp_path/'report.json')
    ing.OUT.mkdir()
    meta = ing.DATA/'meta'
    meta.mkdir(parents=True)
    header = 'game_id,series_id,title,session_valid,started_at,team1_id,team2_id,team1_score,team2_score'
    games = [header]
    for i in range(10):
        games.append(f'g{i},s{i},val,true,2026-01-{i+1:02d},79,80,13,9')
        rows = []
        for n in range(22):
            att = '79' if n<12 else '80'
            won = (n%2==0 or n in (19,21))==(att=='79')
            start = dict(t=0,att=5,att_hp=500,def_hp=500,att_load=20000 if won else 5000,
                         def_load=10000,plant=None,**{'def':5})
            rows.append(dict(start=start,events=[],win={'t':20},att=att,att_won=won,
                             map='relay',**{'def':'80' if att=='79' else '79'}))
        (ing.OUT/f's{i}.v{ing.VERSION}.pkl').write_bytes(pickle.dumps(rows))
    (meta/'games.csv').write_text('\n'.join(games))
    winprob.saved.cache_clear()
    try:
        with threadpool_limits(1):
            winprob.main()
            assert json.loads(winprob.REPORT.read_bytes())['calibrated'] is False
            result = json.loads((tmp_path/'public/data/accuracy.json').read_bytes())
            assert result['matches']==10 and result['rounds']==220
            assert result['model']=='out-of-fold trees'
            low,high = winprob.Odds('s0').many([dict(start,att_load=x) for x in (5000,20000)])
            assert low < high
    finally:
        winprob.saved.cache_clear()


def test_strength_uses_only_earlier_results_and_moves_fast_enough(monkeypatch):
    """A team that keeps winning must stop looking even after a handful of matches, and no match may know its own result."""
    game = lambda i,a,b,x,y: dict(series_id=f's{i}',started_at=f'2026-01-{i+1:02d}',team1_id=a,team2_id=b,team1_score=x,team2_score=y)
    games = {str(i):game(i,'79','80',13,5) for i in range(5)}
    monkeypatch.setattr(winprob.ingest,'valid_games',lambda:games)
    order,before = winprob.elo_before()
    gaps = [before[s]['79']-before[s]['80'] for s in order]
    assert gaps[0]==0 and gaps==sorted(gaps) and gaps[4]>120
    _,without = winprob.elo_before({'s0'})
    assert without['s1']['79']==0  # a held-out match leaves no trace


def test_trees_obey_the_spike_clock():
    """Whatever the trees learned: no time to defuse is a won round, and a defuse that starts never helps the attackers."""
    class Trees:  # an odd model that says the opposite of what the clock says
        def predict(self,X):
            X = np.asarray(X)
            return np.clip(.2+.6*X[:,9]+.004*X[:,8],0,1)
    odds = winprob.Odds.__new__(winprob.Odds)
    odds.kind,odds.trees,odds.cal,odds.table = 'table',None,None,Trees()
    state = lambda t,**k: dict(t=t,att=2,att_hp=200,def_hp=300,att_load=6000,def_load=9000,plant=40,defuse=None,half=False,**{'def':2},**k)
    late,early = odds.many([state(79.),state(60.)])
    assert late==1 and early<1
    assert odds.many([dict(state(79.),half=True)])[0]<1  # half a defuse is already done, 3.5 s are enough
    assert odds.many([dict(state(80.),defuse=76.)])[0]<1  # started in time
