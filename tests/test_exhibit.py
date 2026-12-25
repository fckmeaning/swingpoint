"""The simulated season must obey the clock, the walls and the state it reports."""
import json
import random
import numpy as np
import pytest
from PIL import Image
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


def test_drawn_walls_match_the_walls_people_avoid():
    # From the published files alone: heights of the 3D map against positions in the 3D replays.
    ids = json.loads((demo.ROOT/'rounds/index.json').read_bytes())
    tactics = json.loads((demo.ROOT/'tactics.json').read_bytes())
    check_ids = list(dict.fromkeys(ids[::9] + [row['round'] for row in tactics]))
    maps = {}
    for key in check_ids:
        r = json.loads((demo.ROOT/'rounds'/f'{key}.json').read_bytes())
        if r['map'] not in maps:
            info = json.loads((demo.ROOT/f"{r['map']}.mesh.json").read_bytes())['tops']
            maps[r['map']] = (info, np.frombuffer((demo.ROOT/f"{r['map']}.tops.bin").read_bytes(),np.uint8).reshape(info['rows'],info['cols']))
        info, tops = maps[r['map']]
        half = info['cols'] / 2
        plan = np.asarray(Image.open(demo.ROOT/f"{r['map']}.plan.png").convert('RGB')).astype(int)
        px = plan.shape[0] / info['cols']
        for track in r['tracks'].values():
            for a,b in zip(track,track[1:]):
                for u in (0,.5):
                    x,z = a[1]+(b[1]-a[1])*u, a[3]+(b[3]-a[3])*u
                    assert tops[int(np.floor(half-z)),int(np.floor(x+half))]==0
                    assert plan[int((z+half)*px),int((x+half)*px)].sum()>200
    assert set(maps) == set(exhibit.BOXES)


def test_all_ten_arenas_pass_pathfinding_and_sightlines():
    rng = random.Random(17)
    seen = []
    for name in exhibit.BOXES:
        assert len(exhibit.BOXES[name]) == len(exhibit.HEIGHTS[name])
        land = exhibit.ground(name)
        for n in range(1, 5):
            r, tracks = exhibit.play(rng, f'check_{name}', n, '79', str(80 + n % 5), name, ('full', 'full'))
            for t in tracks.values():
                for a, b in zip(t, t[1:]):
                    far = np.hypot(a[1] - b[1], a[3] - b[3])
                    assert b[0] >= a[0] and far <= 7 * (b[0] - a[0]) + .4
                    for u in np.linspace(0, 1, 1 + int(far * 4)):
                        assert land.free((-(a[3] + (b[3] - a[3]) * u), a[1] + (b[1] - a[1]) * u), 0)
            for e in r['events']:
                if e['kind'] == 'kill':
                    seen.append(land.clear([v / 100 for v in e['apos']], [v / 100 for v in e['bpos']], .1))
    assert np.mean(seen) > .98


def test_people_do_what_the_spike_asks_for(rounds):
    for r,_ in rounds:
        att, plant, last = 5, None, 0
        for e in r['events']:
            if e['kind']=='kill' and e['target'].startswith(r['att']):
                att, last = att-1, e['t']
            elif e['kind']=='plant':
                plant = e
            elif e['kind']=='defuse_start':
                assert np.hypot(e['apos'][0]-plant['apos'][0],e['apos'][1]-plant['apos'][1])<200
        if r['win']['type']=='bombExploded' and not att:
            assert plant['t']+45-max(last,plant['t'])<16  # no time left to walk over and defuse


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
            assert min(abs(end-tap[0]-7),abs(end-tap[0]-3.5))<.11 and end<plant+45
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
            if s['plant'] is not None and s.get('defuse') is None and s['t']>plant+45.1-exhibit.Odds.need(s):
                late += 1
                assert odds.many([s])==[1.]
    assert late>5


def test_starting_a_defuse_never_helps_the_attackers():
    odds = exhibit.Odds()
    for att in range(1,6):
        for d in range(1,6):
            for t in (40,55,64,70):
                s = dict(t=t,att=att,att_load=3900*att,def_load=3900*d,plant=30.,defuse=None,half=False,**{'def':d})
                for half in (False,True):
                    if 75-t < exhibit.DEFUSE/(1+half):
                        continue
                    start = odds.one(dict(s,half=half,defuse=t))
                    assert 0 < start <= odds.one(dict(s,half=half))+1e-9
                    assert odds.one(dict(s,half=half,defuse=t,t=t+2)) < start
    late = dict(t=72,att=0,att_load=0,def_load=3900,plant=30.,defuse=71.,half=False,**{'def':1})
    assert odds.one(late)==1 and odds.one(dict(late,half=True))==0  # four seconds left on the spike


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


def test_finished_defuse_ends_the_doubt_and_pays_the_defuser():
    from export_round import analyse
    base = dict(att=1,att_hp=100,att_load=3900,def_hp=100,def_load=3900,plant=30.,defuse=None,half=False,**{'def':1})
    def ev(t,kind,actor,before,after,**more):
        return dict(id=t,t=t,kind=kind,actor=actor,before=dict(base,t=t,**before),after=dict(base,t=t,**after),**more)
    tapped, done = dict(defuse=50.), dict(final=0)
    r = dict(att='1',att_won=False,win=dict(t=58,team='2',type='bombDefused'),start=dict(base,t=0,plant=None),
             players=dict(a=dict(team='1'),d=dict(team='2')),**{'def':'2'})
    r['events'] = [ev(50.,'defuse_start','d',{},tapped),ev(57.,'defuse','d',tapped,done),
                   ev(57.5,'kill','a',done,dict(done,**{'def':0}),target='d',weapon='vandal')]
    _,events,swing,clock,_,_ = analyse(r,demo.DemoOdds(),0)
    assert [e['p'] for e in events[1:]]==[0,0]
    assert swing['d']['objective']==pytest.approx(-events[0]['d']-events[1]['d'],abs=1e-3) and swing['d']['death']==0
    # Tapping without finishing earns nothing.
    r['events'] = [ev(50.,'defuse_start','d',{},tapped),ev(51.,'defuse_stop','d',tapped,{})]
    assert analyse(r,demo.DemoOdds(),0)[2]['d']['objective']==0


def test_transfer_keeps_the_old_team():
    rounds = [dict(names={'p':('Ash','1'),'q':('Oak','2')}),dict(names={'p':('Ash','2'),'q':('Oak','2')})]
    assert coach.signed(rounds)=={'p':('Ash','2'),'q':('Oak','2')}
    assert rounds==[dict(was={'p':'1'}),{}]


def test_setup_counts_people_near_each_area():
    people = np.array([[37,-28],[30,-36],[49,0],[37,28],[22,40]],float)
    assert tactics.shape(people,np.array(exhibit.SITES,float))==[2,2]


def test_map_result_is_compared_with_the_other_teams(tmp_path):
    # Attack wins 80% on this map for everyone, and the odds say 50%.
    rounds = [dict(sid=str(m),att=a,won=n%5!=0,p0=.5,map='arena',rows=[],**{'def':d})
              for m,(a,d) in enumerate([('1','2'),('2','3'),('3','1'),('4','1'),('2','4'),('3','4')]*4) for n in range(20)]
    data = dict(teams=dict(zip('1234',['North','East','South','West'])),rounds=rounds)
    assert coach.headline(data,tmp_path/'h.json') is None
    for r in rounds:  # and the same for a situation
        r.update(p0=.8,rows=[['att','eco',None,.5]])
    assert coach.headline(data,tmp_path/'h.json') is None


def test_nobody_ignores_a_plant_or_an_open_defuse():
    # From the published files: x and z of the 3D replays, walls as drawn.
    from bisect import bisect_right
    ids, watched, idle, plants = json.loads((demo.ROOT/'rounds/index.json').read_bytes()), [], [], 0
    def at(track,t):
        i = min(max(bisect_right([p[0] for p in track],t)-1,0),len(track)-2)
        a,b = track[i],track[i+1]
        u = min(1,max(0,(t-a[0])/(b[0]-a[0] or 1)))
        return a[1]+(b[1]-a[1])*u, a[3]+(b[3]-a[3])*u
    for key in ids[::3]:
        r = json.loads((demo.ROOT/'rounds'/f'{key}.json').read_bytes())
        plant = next((e for e in r['events'] if e['kind']=='plant'),None)
        if not plant:
            continue
        plants += 1
        dead = {e['target']:e['t'] for e in r['events'] if e['kind']=='kill'}
        land = exhibit.ground(r['map'])
        turn = lambda q: (-q[1],q[0])  # back to the simulator's own (x, y)
        for p,v in r['players'].items():
            if v['team']==r['att'] or dead.get(p,1e9)<plant['t']:
                continue
            seen = 0
            for k in range(9):
                t = plant['t']-4+k/2
                a,b = turn(at(r['tracks'][plant['actor']],t)),turn(at(r['tracks'][p],t))
                seen += np.hypot(a[0]-b[0],a[1]-b[1])<17 and land.clear(a,b,.1)
            if seen>=7:
                watched.append((key,p))
        if r['how']=='bombExploded' and not any(e['kind']=='defuse_start' for e in r['events']):
            left = {s:sum((v['team']==r['att'])==(s=='att') and p not in dead for p,v in r['players'].items()) for s in ('att','def')}
            if left['def']>left['att'] and plant['t']+45-max(plant['t'],*dead.values())>13:
                idle.append(key)
    assert plants>100 and not watched
    assert len(idle)<=plants/100, idle
