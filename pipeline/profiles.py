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
        first.setdefault(key,e['before'])
    if not first:
        return []
    diff = elo.get(r['att'],0)-elo.get(r['def'],0)
    probs = odds.many(list(first.values()),diff)
    return [(k,r['series'],int(r['win']['team']==k[0]),float(p if k[2]=='att' else 1-p))
            for k,p in zip(first,probs)]


def interval(values, ids):
    avg = float(np.mean(values))
    _, inv = np.unique(ids,return_inverse=True)
    groups = np.bincount(inv,np.asarray(values)-avg)
    m = len(groups)
    half = float(t.ppf(.975,m-1)*np.linalg.norm(groups)*sqrt(m/(m-1))/len(values))
    return dict(value=avg,low=max(-1.,avg-half),high=min(1.,avg+half))


def utility(rows):
    groups = defaultdict(list)
    for key,sid,won,p in rows:
        groups[key].append((sid,won,p))
    for key,items in sorted(groups.items()):
        ids,won,p = zip(*items)
        if len(items)<10 or len(set(ids))<3:
            continue
        team,arena,side,agent,ability,origin,start = key
        yield dict(team=team,map=arena,side=side,agent=agent,ability=ability,origin=origin,start=start,
                   rounds=len(items),matches=len(set(ids)),won=float(np.mean(won)),odds=float(np.mean(p)),
                   gain=interval(np.subtract(won,p),ids))


def write(root, rows, demo=False):
    result = dict(demo=demo,groups=list(utility(rows)))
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


def operators(rows):
    groups = defaultdict(lambda: defaultdict(list))
    for key,sid,stats in rows:
        for name,value in stats.items():
            groups[key][name].append((sid,value))
    for (team,player,arena,side,state),metrics in groups.items():
        def rate(items):
            ids,values = zip(*items)
            if len(items)<10 or len(set(ids))<3:
                return None
            q = interval(np.array(values,float),ids)
            # Identical outcomes otherwise give a false zero-width interval.
            # Keep the wider bounds from the clustered and Wilson intervals.
            n, z, p = len(items), 1.96, q['value']
            center = (n*p+z*z/2)/(n+z*z)
            radius = z*sqrt(n*p*(1-p)+z*z/4)/(n+z*z)
            q['low'] = max(0,min(q['low'],center-radius))
            q['high'] = min(1,max(q['high'],center+radius))
            return dict(q,n=len(items),matches=len(set(ids)),yes=sum(values))
        rates = {k:rate(v) for k,v in metrics.items() if k!='holds'}
        if not rates['equipped']:
            continue
        holds = metrics['holds']
        places = []
        for pos in sorted(set().union(*(v for _,v in holds))):
            q = rate([(sid,pos in cells) for sid,cells in holds])
            if q and q['yes']>=3:
                places.append(dict(q,origin=pos))
        yield dict(team=team,player=player,map=arena,side=side,score=state,rates=rates,holds=places)


def write_operators(root,rows,demo=False):
    data = dict(demo=demo,groups=list(operators(rows)),purchases=None,misses=None)
    (root/'operator.json').write_bytes(json.dumps(data,separators=(',',':')).encode())
    return data['groups']
