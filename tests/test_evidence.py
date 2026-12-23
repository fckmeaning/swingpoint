"""Verify the demo's drill-downs against replay data, independently of the generator."""
from collections import Counter
import json
from math import floor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]/'demo'


def read(name):
    return json.loads((ROOT/(name+'.json')).read_bytes())


def test_playable_examples():
    arenas = read('coach')['maps']
    casts, holds = Counter(), Counter()
    for key in read('rounds/index'):
        replay = read('rounds/'+key)
        arena = replay['map']
        plan = arenas[arena]

        def cell(x,z):
            return (10*floor((plan['cx']-z)/10)+5,10*floor((plan['cy']+x)/10)+5)

        def scope(player):
            team = player['team']
            return (team,arena,'att' if team==replay['att'] else 'def')

        for e in replay['events']:
            if e['kind']=='ability' and 'cast' in e:
                player = replay['players'][e['actor']]
                x,_,z = e['cast']
                casts[scope(player),player['agent'],e['ability'],10*int(e['t']//10),cell(x,z)] += 1
        for pid,player in replay['players'].items():
            if 'operator' not in player['items']:
                continue
            track = replay['tracks'][pid]
            for a,b in zip(track,track[1:]):
                if a[0]<=10<=b[0]:
                    u = (10-a[0])/(b[0]-a[0])
                    pos = cell(*(a[j]+u*(b[j]-a[j]) for j in (1,3)))
                    for owner in (pid,None):
                        holds[scope(player),owner,pos] += 1
                    break

    def group(g):
        return g['team'],g['map'],g['side']

    expected_casts = {(group(g),g['agent'],g['ability'],g['start'],tuple(g['origin']))
                      for g in read('utility')['groups']}
    expected_holds = {(group(g),g['player'],tuple(h['origin']))
                      for g in read('operator')['groups'] if g['score']=='all' for h in g['holds']}
    assert expected_casts and expected_holds
    missing_casts = expected_casts-casts.keys()
    missing_holds = expected_holds-holds.keys()
    assert not (missing_casts or missing_holds), (len(missing_casts),len(missing_holds))

