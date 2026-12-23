"""The simulated season must obey the clock, the walls and the state it reports."""
import random
import numpy as np
import pytest
import coach, demo, exhibit, tactics, winprob


@pytest.fixture(scope='module')
def rounds():
    rng = random.Random(9)
    return [exhibit.play(rng,'g',2,'79',t,list(exhibit.CROSS)[i%3],('full','full')) for i,t in enumerate(['80','81','82','83','84']*18)]


def test_people_walk_around_walls_and_see_their_targets(rounds):
    seen = []
    for r,tracks in rounds:
        land = exhibit.ground(r['map'])
        for t in tracks.values():
            for a,b in zip(t,t[1:]):
                far = np.hypot(a[1]-b[1],a[3]-b[3])
                assert b[0]>=a[0] and far<=7*(b[0]-a[0])+.4
                for u in np.linspace(0,1,1+int(far*4)):
                    assert land.free((-(a[3]+(b[3]-a[3])*u),a[1]+(b[1]-a[1])*u),0)
        for e in r['events']:
            if e['kind']=='kill':
                seen.append(land.clear([v/100 for v in e['apos']],[v/100 for v in e['bpos']],.1))
    assert np.mean(seen)>.98


def test_rounds_are_consistent(rounds):
    for r,_ in rounds:
        alive, plant, tap = set(r['players']), None, None
        for e in r['events']:
            if e.get('actor'):
                assert e['actor'] in alive
            if e['kind']=='kill':
                alive.remove(e['target'])
                tap = None if tap and tap[1]==e['target'] else tap
            elif e['kind']=='plant':
                plant = e['t']
            elif e['kind']=='defuse_start':
                tap = e['t'],e['actor']
        how, end = r['win']['type'], r['win']['t']
        att = sum(p.startswith(r['att']) for p in alive)
        if how=='bombExploded':
            assert end==pytest.approx(plant+45,abs=.11)
        elif how=='bombDefused':
            assert end==pytest.approx(tap[0]+7,abs=.11) and end<plant+45
        elif how=='timeExpired':
            assert plant is None and end==100 and 0<att<len(alive)
        else:
            assert att in (0,len(alive))


def test_no_doubt_once_a_defuse_cannot_finish(rounds):
    odds, late = demo.DemoOdds(), 0
    for r,_ in rounds:
        plant = next((e['t'] for e in r['events'] if e['kind']=='plant'),None)
        if plant is None:
            continue
        for s in exhibit.states(r):
            if s['plant'] is not None and s.get('defuse') is None and s['t']>plant+38.1:
                late += 1
                assert odds.many([s])==[1.]
    assert late>5


def test_real_odds_follow_the_spike_clock():
    s = dict(t=70,att=1,att_hp=100,att_load=3900,def_hp=450,def_load=11700,plant=30.,defuse=None,half=False,**{'def':3})
    m = winprob.Odds.__new__(winprob.Odds)
    m.kind = 'table'
    m.table = winprob.Table().fit(np.array([winprob.features(s,0)]*2),[0,1],[1,1])
    # Five seconds left: too late from the start, but not for a defuse stopped halfway or one that is already running.
    assert list(m.many([s,dict(s,half=True),dict(s,defuse=66.),dict(s,defuse=69.)]))==[1,.5,.5,1]
    # A feed without defuse events cannot tell.
    old = {k:v for k,v in s.items() if k not in ('defuse','half')}
    assert list(m.many([old]))==[.5]
    f = dict(zip(winprob.NAMES,winprob.features(dict(s,defuse=66.5),0)))
    assert f['defused']==pytest.approx(.5) and winprob.NAMES[-1]=='elo' and len(winprob.SIGNS)==len(winprob.NAMES)


def test_transfer_keeps_the_old_team():
    rounds = [dict(names={'p':('Ash','1'),'q':('Oak','2')}),dict(names={'p':('Ash','2'),'q':('Oak','2')})]
    assert coach.signed(rounds)=={'p':('Ash','2'),'q':('Oak','2')}
    assert rounds==[dict(was={'p':'1'}),{}]


def test_setup_counts_people_near_each_area():
    people = np.array([[28,-16],[20,-20],[33,0],[28,16],[15,24]],float)
    assert tactics.shape(people,np.array(exhibit.SITES,float))==[2,2]


def test_map_result_is_compared_with_the_other_teams(tmp_path):
    # Attack wins 80% on this map for everyone, and the odds say 50%.
    rounds = [dict(sid=str(m),att=a,won=n%5!=0,p0=.5,map='arena',rows=[],**{'def':d})
              for m,(a,d) in enumerate([('1','2'),('2','3'),('3','1'),('4','1'),('2','4'),('3','4')]*4) for n in range(20)]
    data = dict(teams=dict(zip('1234',['North','East','South','West'])),rounds=rounds)
    assert coach.headline(data,tmp_path/'h.json') is None
