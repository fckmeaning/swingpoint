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
    rows = [(i,str(i),'demo',i%2,1.,winprob.features(s,0)) for i in range(4)]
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
