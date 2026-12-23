"""Scouting summaries. Each observation represents one round per group."""
from collections import defaultdict
import json
from math import floor, sqrt
import numpy as np
from scipy.stats import t


def cell(xy):
    return tuple(10*floor(v/1000)+5 for v in xy[:2])


def casts(r, odds, elo):
    first = {}
    for e in r['events']:
        if e['kind']!='ability' or not e.get('cast') or e.get('actor') not in r['players']:
            continue
        player = r['players'][e['actor']]
        team = player['team']
        side = 'att' if team==r['att'] else 'def'
        key = team,r['map'],side,player['agent'],e['ability'],cell(e['cast']),10*int(e['t']//10)
        first.setdefault(key,(e['before'],e['t']))
    return judged(r,first,odds,elo)


def judged(r, first, odds, elo):
    """Each key with its match, whether its team won, the chance it had before, and the number kept with it."""
    if not first:
        return []
    diff = elo.get(r['att'],0)-elo.get(r['def'],0)
    probs = odds.many([s for s,_ in first.values()],diff)
    return [(k,r['series'],int(r['win']['team']==k[0]),float(p if k[2]=='att' else 1-p),x)
            for (k,(_,x)),p in zip(first.items(),probs)]


GAP, WINDOW = 6.0, 15  # seconds between two abilities that belong together, and the part of the round both fall in


def combos(r, odds, elo):
    """Two different abilities of one team within 6 seconds. The chance is the one before the first of them."""
    seen = [(e,r['players'][e['actor']]) for e in r['events']
            if e['kind']=='ability' and e.get('cast') and e.get('actor') in r['players']]
    first = {}
    for i,(a,p) in enumerate(seen):
        for b,q in seen[i+1:]:
            if b['t']-a['t']>GAP:
                break
            if q['team']!=p['team'] or a['ability']==b['ability'] or a['t']//WINDOW!=b['t']//WINDOW:
                continue
            side = 'att' if p['team']==r['att'] else 'def'
            key = (p['team'],r['map'],side,(p['agent'],a['ability'],cell(a['cast'])),
                   (q['agent'],b['ability'],cell(b['cast'])),WINDOW*int(a['t']//WINDOW))
            first.setdefault(key,(a['before'],(a['t'],b['t']-a['t'])))
    return judged(r,first,odds,elo)


def interval(values, ids):
    avg = float(np.mean(values))
    _, inv = np.unique(ids,return_inverse=True)
    groups = np.bincount(inv,np.asarray(values)-avg)
    m = len(groups)
    half = float(t.ppf(.975,m-1)*np.linalg.norm(groups)*sqrt(m/(m-1))/len(values))
    return dict(value=avg,low=max(-1.,avg-half),high=min(1.,avg+half))


def repeated(rows):
    """What came up in at least 10 rounds of 3 matches, with the result against the chance before it."""
    groups = defaultdict(list)
    for key,*rest in rows:
        groups[key].append(rest)
    for key,items in sorted(groups.items()):
        ids,won,p,extra = zip(*items)
        if len(items)<10 or len(set(ids))<3:
            continue
        yield key,dict(rounds=len(items),matches=len(set(ids)),won=float(np.mean(won)),odds=float(np.mean(p)),
                       gain=interval(np.subtract(won,p),ids)),np.array(extra)


def spread(times):
    """The usual second and the middle half of all of them."""
    return [round(float(v),1) for v in np.percentile(times,[50,25,75])]


def utility(rows):
    for key,found,times in repeated(rows):
        team,arena,side,agent,ability,origin,start = key
        yield dict(team=team,map=arena,side=side,agent=agent,ability=ability,origin=origin,start=start,time=spread(times),**found)


def pairs(rows):
    cast = lambda c: dict(agent=c[0],ability=c[1],origin=c[2])
    for (team,arena,side,a,b,start),found,x in repeated(rows):
        yield dict(team=team,map=arena,side=side,first=cast(a),then=cast(b),start=start,time=spread(x[:,0]),
                   gap=spread(x[:,1]),**found)


def write(root, rows, demo=False, both=(), lift=None):
    result = dict(demo=demo,groups=list(utility(rows)),combos=list(pairs(both)),lift=lift)
    (root/'utility.json').write_bytes(json.dumps(json.loads(json.dumps(result),parse_float=lambda x:round(float(x),9)),separators=(',',':')).encode())  # the same on every computer
    return result['groups']


def operator_rounds(rounds):
    scores = defaultdict(int)
    for r in sorted(rounds,key=lambda x:(x['game'],x['n'])):
        for side,other in [('att','def'),('def','att')]:
            team = r[side]
            gap = scores[r['game'],team]-scores[r['game'],r[other]]
            state = 'ahead' if gap>0 else 'behind' if gap<0 else 'tied'
            players = [p for p,v in r['players'].items() if v['team']==team]
            holders = [p for p in players if 'operator' in r['players'][p]['items']]
            for pid in [None]+players:
                active = holders if pid is None else [pid] if pid in holders else []
                stats = {'equipped':bool(active)}
                if active:
                    foe = lambda p: p in r['players'] and p not in players
                    killed = lambda e: e['kind']=='kill' and e.get('target') in active and foe(e.get('actor'))
                    fights = [e for e in r['events'] if killed(e) or
                              (e['kind']=='kill' and e.get('actor') in active and foe(e.get('target')))]
                    death = next((e for e in fights if killed(e)),None)
                    stats['died'] = death is not None
                    if fights:
                        stats['firstFightWon'] = not killed(fights[0])
                    if death:
                        stats['wonAfterDeath'] = r['win']['team']==team
                        stats['traded'] = any(e['kind']=='kill' and e.get('target')==death['actor']
                                              and e.get('actor') in players and 0<e['t']-death['t']<=5
                                              for e in r['events'])
                    # Only explicit observations qualify. No hit does not imply a miss.
                    if any(e['kind']=='miss' and e.get('weapon')=='operator' and e.get('actor') in active
                           for e in r['events']):
                        stats['wonAfterMiss'] = r['win']['team']==team
                    points = {p:cell((x,y)) for t,p,x,y in r['snaps'] if p in active and 8<=t<=10}
                    if points:
                        stats['holds'] = set(points.values())
                for label in ('all',state):
                    yield (team,pid,r['map'],side,label),r['series'],stats
        scores[r['game'],r['win']['team']] += 1


def bare(xy):
    return xy[0]/100,xy[1]/100


STAYED = 10  # metres: further than this from the first hold counts as a new position


def blueprint_rounds(r, before, odds, elo):
    """One round against each team's Operator: when it comes out, whether the holder stays, and what its death costs.
    before is the round's score per team, and the round after a pistol round is the one everybody argues about."""
    diff = elo.get(r['att'],0)-elo.get(r['def'],0)
    for side,other in [('att','def'),('def','att')]:
        team, stats = r[side], {}
        mates = [v for v in r['players'].values() if v['team']==team]
        holders = [p for p,v in r['players'].items() if v['team']==team and 'operator' in v['items']]
        # The Operator itself is worth 4,700, so what the others carry says how rich the team was.
        money = np.mean([v['loadout'] for v in mates if 'operator' not in v['items']] or [v['loadout'] for v in mates])
        gap = before[team]-before[r[other]]
        for when in ('any','low' if money<2500 else 'mid' if money<3900 else 'full',
                     'ahead' if gap>0 else 'behind' if gap<0 else 'tied',*(['second'] if r['n'] in (2,14) else [])):
            stats['start',when] = bool(holders)
        dead = {e['target']:e for e in reversed(r['events']) if e['kind']=='kill' and e.get('target') in holders}
        for p in holders:
            if p in dead and dead[p]['t']<=20:
                continue
            at = lambda a,b: [bare((x,y)) for t,q,x,y in r['snaps'] if q==p and a<=t<=b and not (p in dead and t>dead[p]['t'])]
            early, late = at(8,10), at(20,25)
            if early and late:
                stats['stays','any'] = float(np.hypot(*np.subtract(late[-1],early[-1])))<=STAYED
                break
        if dead:
            e = min(dead.values(),key=lambda e:e['t'])
            if 'final' not in e['after']:
                p, = odds.many([e['after']],diff)
                stats['fall','any'] = (int(r['win']['team']==team),float(p if side=='att' else 1-p))
        for arena in (r['map'],None):
            yield (team,arena,side),r['series'],stats


def operator_plan(rounds, odds, elo):
    scores = defaultdict(int)
    for r in sorted(rounds,key=lambda x:(x['game'],x['n'])):
        yield from blueprint_rounds(r,{r[s]:scores[r['game'],r[s]] for s in ('att','def')},odds,elo)
        scores[r['game'],r['win']['team']] += 1


def blueprint(rows):
    groups = defaultdict(lambda: defaultdict(list))
    for key,sid,stats in rows:
        for what,value in stats.items():
            groups[key][what].append((sid,value))
    for (team,arena,side),found in sorted(groups.items(),key=lambda x:(x[0][0],x[0][1] or '',x[0][2])):
        start = {when:share(v) for (what,when),v in found.items() if what=='start'}
        if not start.get('any') or not start['any']['yes']:
            continue
        fall = found.get(('fall','any'),[])
        lost = None
        if len(fall)>=10 and len({s for s,_ in fall})>=3:
            ids,pair = zip(*fall)
            won,p = np.array(pair,float).T
            lost = dict(rounds=len(fall),matches=len(set(ids)),won=float(won.mean()),odds=float(p.mean()),gain=interval(won-p,ids))
        yield dict(team=team,map=arena,side=side,start={k:v for k,v in sorted(start.items()) if v},
                   stays=share(found.get(('stays','any'),[])),fall=lost)


def share(items):
    """How often, with the wider of the clustered and the Wilson bounds: identical outcomes otherwise look certain."""
    if len(items)<10 or len({s for s,_ in items})<3:
        return None
    ids,values = zip(*items)
    q = interval(np.array(values,float),ids)
    n, z, p = len(items), 1.96, q['value']
    center = (n*p+z*z/2)/(n+z*z)
    radius = z*sqrt(n*p*(1-p)+z*z/4)/(n+z*z)
    q['low'] = max(0,min(q['low'],center-radius))
    q['high'] = min(1,max(q['high'],center+radius))
    return dict(q,n=len(items),matches=len(set(ids)),yes=int(sum(values)))


def operators(rows):
    groups = defaultdict(lambda: defaultdict(list))
    for key,sid,stats in rows:
        for name,value in stats.items():
            groups[key][name].append((sid,value))
    for (team,player,arena,side,state),metrics in groups.items():
        rates = {k:share(v) for k,v in metrics.items() if k!='holds'}
        if not rates['equipped']:
            continue
        holds = metrics['holds']
        places = []
        for pos in sorted(set().union(*(v for _,v in holds))):
            q = share([(sid,pos in cells) for sid,cells in holds])
            if q and q['yes']>=3:
                places.append(dict(q,origin=pos))
        yield dict(team=team,player=player,map=arena,side=side,score=state,rates=rates,holds=places)


def write_operators(root,rows,demo=False,plan=()):
    data = dict(demo=demo,groups=list(operators(rows)),blueprint=list(blueprint(plan)),purchases=None,misses=None)
    data = json.loads(json.dumps(data),parse_float=lambda x:round(float(x),9))  # the same on every computer
    (root/'operator.json').write_bytes(json.dumps(data,separators=(',',':')).encode())
    return data['groups']
