import demo, profiles
from test_rounds import example


def test_casts():
    r = example()
    r['events'].insert(0,r['events'][0])
    rows = []
    for i in range(10):
        r['series'] = str(i%4)
        rows.extend(profiles.casts(r,demo.DemoOdds(),{}))
    assert not list(profiles.utility(rows[:-1]))
    group, = profiles.utility(rows)
    assert group['rounds']==10 and group['origin']==(15,-15)
    assert -.6<group['gain']['value']<-.4


def test_operator():
    matches = []
    for i in range(12):
        r = example()
        r['series'] = str(i)
        matches.extend(profiles.operator_rounds([r]))
    group = next(g for g in profiles.operators(matches) if g['player']=='790' and g['score']=='all')
    assert group['rates']['equipped']['yes']==12
    assert group['rates']['firstFightWon']['yes']==12
    assert group['rates']['wonAfterDeath']['yes']==0
    assert group['rates']['wonAfterDeath']['high']>0
    assert group['rates']['equipped']['low']<1
    assert 'wonAfterMiss' not in group['rates']
    assert group['holds'][0]['n']==12


def test_two_abilities_that_belong_together():
    rows = []
    for i in range(12):
        r = example()
        r['series'] = str(i%4)
        a = next(e for e in r['events'] if e['kind']=='ability')
        t = a['t']-a['t']%15+2
        r['events'] = [dict(a,t=t),dict(a,t=t+3+i%2,ability='recon-bolt'),dict(a,t=t+9.5,ability='paranoia')]
        rows.extend(profiles.combos(r,demo.DemoOdds(),{}))
    found = list(profiles.pairs(rows))
    assert not [x for x in found if 'paranoia' in (x['then']['ability'],) and x['first']['ability']==a['ability']]  # 9.5 s is too late
    pair = next(x for x in found if x['then']['ability']=='recon-bolt')
    assert pair['rounds']==12 and pair['matches']==4 and pair['gap']==[3.5,3,4]
    assert pair['gain']['low']<=pair['gain']['value']<=pair['gain']['high']
    assert not list(profiles.pairs(rows[:9]))


def test_plan_against_the_operator():
    rows = []
    for i in range(12):
        r = example()
        r.update(series=str(i),game=str(i))
        rows.extend(profiles.operator_plan([r],demo.DemoOdds(),{}))
    found = [b for b in profiles.blueprint(rows) if b['team']=='79']
    assert {b['map'] for b in found}=={None,r['map']}
    b = found[0]
    assert b['start']['any']['yes']==12 and b['start']['any']['low']<1
    assert b['stays'] is None or 0<=b['stays']['low']<=b['stays']['value']<=b['stays']['high']<=1
    assert b['fall'] is None or b['fall']['rounds']==12


def test_a_duel_that_goes_the_other_way():
    r = example()
    _,events,*_ = demo.export_round.analyse(r,demo.DemoOdds(),0)
    duels = [e for e in events if 'flip' in e]
    assert duels
    for e in duels:
        up = r['players'][e['actor']]['team']==r['att']
        assert e['flip']<=e['p'] if up else e['flip']>=e['p']


def test_placebo_summary_reads_plainly():
    cell = dict(ability='flash',shape='aim',age=0,n=900,lift=.2,se=.05,control=True,kept=True)
    s = demo.utility.summary(dict(kills=dict(dev=9,test=2),cells=[cell,dict(cell,control=False)],
                                  test_gain_over_control_only=dict(mean=.001,ci95=[-.001,.003])))
    assert len(s['cells'])==1 and s['cells'][0]['times']==1.22 and s['cells'][0]['low']>1
    assert s['unseen']['low']<0
