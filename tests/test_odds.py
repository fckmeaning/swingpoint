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
