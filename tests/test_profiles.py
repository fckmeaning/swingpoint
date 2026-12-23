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
    assert group['gain']['value']==-.5
