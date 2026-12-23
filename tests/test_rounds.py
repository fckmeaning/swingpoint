import io
import random
import numpy as np
import pytest
import decisions, demo, export_round, ingest, intake, tactics, winprob


def example(fast=True):
    return demo.fixture(random.Random(3),'demo0000',2,'79','80',False,0,fast)[0]


def test_undo(monkeypatch):
    monkeypatch.setattr(ingest,'lines',lambda _: [b'{"events":[{"type":"kill"}]}',
        b'{"events":[{"type":"kill-!","action":{"revertedEventId":"a"}},{"type":"plant-!","revertedEventId":"b"}]}'])
    assert ingest.reverted_ids(None)=={'a','b'}


def test_credit():
    r = example()
    first = r['events'][1]
    r['events'].insert(3,dict(first,kind='revive',t=30))
    p,events,swing,clock,y,_ = export_round.analyse(r,demo.DemoOdds(),0)
    assert events[2]['trade'] and events[3]['kind']=='revive'
    assert events[-1]['p']==0 and events[-1]['kind']=='defuse'
    assert any(e['kind']=='plant' and e['credit'] for e in events)
    for team,sign in [('79',1),('80',-1)]:
        assert sum(sum(v.values()) for pid,v in swing.items() if pid.startswith(team)) == pytest.approx(sign*(y-p-clock))


def test_terminal():
    s = example()['start']
    m = winprob.Odds.__new__(winprob.Odds)
    m.kind = 'table'
    m.table = winprob.Table().fit(np.array([winprob.features(s,0)]*2),[0,1],[1,1])
    assert list(m.many([dict(s,att=0),{**s,'def':0},dict(s,att=0,plant=0)]))==[0,1,.5]


def test_decisions(monkeypatch):
    monkeypatch.setattr(tactics,'_model',{'relay':dict(sites=np.array(demo.SITES),marks=np.array(demo.SITES),openings=np.zeros((1,2)))})
    monkeypatch.setattr(tactics,'read',lambda r,f: (np.array([20]),np.array([[.8,.2]])))
    flags = {}
    for fast in (False,True):
        r = example(fast)
        if fast:
            del r['events'][2]
        flags.update({w:bool(flag) for _,w,flag,*_ in decisions.everything(r)[0]})
    r['events'] = []
    flags.update({w:bool(flag) for _,w,flag,*_ in decisions.scan(r) if w=='late_start'})
    assert flags=={w:w in ('late_start','dry_defence','grouped_25','stack_25','grouped_when_down','dry_retake',
                            'rush','readable_20','empty_site_15') for w in decisions.WHAT}


@pytest.mark.parametrize('raw',[b'',b'RIFF',b'bad',b'{bad',b'{}'])
def test_rejected(raw,tmp_path,monkeypatch):
    monkeypatch.setattr(intake,'BOX',tmp_path)
    with pytest.raises(intake.Refused):
        intake.store(io.BytesIO(raw),len(raw))
    assert not list(tmp_path.iterdir())

