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
