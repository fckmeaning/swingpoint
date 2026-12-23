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
    (root/'utility.json').write_bytes(json.dumps(result,separators=(',',':')).encode())
