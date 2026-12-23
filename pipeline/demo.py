"""A self-contained exhibition season. Never load a saved model or feed."""
import json
import random
import struct
from datetime import date as calendar, timedelta
import utility
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image, ImageDraw

import coach
import profiles
import decisions
import export_round
import intake
from rating import ROLE

ROOT = Path(__file__).resolve().parents[1] / 'demo'
TEAMS = {'79':'Demo Ember', '80':'Demo Tidal', '81':'Demo Kite','82':'Demo Birch','83':'Demo Halo','84':'Demo Orbit'}
SITES = [[16,-18],[16,18]]
AGENTS = ['jett','omen','sova','sage','cypher']
NAMES = 'Flint Fuse Pyre Glow Ash Reef Foam Surf Wave Pearl Wing Gale Beam Loft Draft Pine Fern Moss Leaf Oak Dawn Beamlet Dusk Luna Nova Axis Flux Comet Ring Zenith'.split()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(json.dumps(data, separators=(',', ':'), allow_nan=False).encode())


def arena(root,name,variant):
    # Two long lanes, a central spine and recessed cover around the sites.
    boxes = [(-40,-40,40,-38),(-40,38,40,40),(-40,-38,-38,38),(38,-38,40,38),
             (-6,-28,6,-10),(-6,-4,6,14),(-6,20,6,32)]
    for x in [-31,-11,8,28]:
        for z in [-29,-10,9,24]:
            boxes.append((x,z,x+3,z+6))
    if variant==1:
        boxes = boxes[:4]+[(-8,-34,8,-25),(-4,-18,4,4),(-8,12,8,24),
                           (-35,-10,-26,6),(26,-10,35,6),(-32,16,-27,28),(27,16,32,28)]
    elif variant==2:
        boxes = boxes[:4]+[(x,z,x+6,z+6) for x in (-35,-11,5,29) for z in (-28,-6,18)]
        boxes.extend([(-5,-34,5,-8),(-5,8,5,34)])
    plan = Image.new('RGBA',(480,480),'#455350')
    draw = ImageDraw.Draw(plan)
    tops = Image.new('L',(80,80))
    arrays = defaultdict(list)

    def face(name, vertices, normal):
        offset = len(arrays[name+'Pos'])//3
        arrays[name+'Pos'].extend(a for v in vertices for a in v)
        arrays[name+'Nor'].extend(normal*4)
        arrays[name+'Idx'].extend(offset+i for i in (0,1,2,0,2,3))
        if name == 'wall':
            arrays['wallLight'].extend([.75,.9]*4)
            arrays['wallCut'].extend([0]*4)

    face('floor',[(-40,0,-40),(-40,0,40),(40,0,40),(40,0,-40)],[0,1,0])
    for x,z,u,v in boxes:
        draw.rectangle([(x+40)*6,(z+40)*6,(u+40)*6,(v+40)*6],'#233033','#acb4a1',2)
        ImageDraw.Draw(tops).rectangle([40+x,40-v,39+u,39-z],4)
        ring = [(x,4,z),(x,4,v),(u,4,v),(u,4,z)]
        face('wall',ring,[0,1,0])
        for i,n in enumerate(([-1,0,0],[0,0,1],[1,0,0],[0,0,-1])):
            a,b = ring[i],ring[(i+1)%4]
            face('wall',[b,a,(a[0],0,a[2]),(b[0],0,b[2])],n)
        face('rim',ring,[0,1,0])
    buffers, blob = {}, bytearray()
    for key, values in arrays.items():
        idx = key.endswith('Idx')
        buffers[key] = dict(off=len(blob),n=len(values),type='u' if idx else 'f')
        blob.extend(struct.pack('<'+str(len(values))+('I' if idx else 'f'),*values))
    save(root/f'{name}.mesh.json', dict(size=[80,80],table=-.1,sun=[.4,.8,.4],buffers=buffers,
                                      tops=dict(rows=80,cols=80,cell=1,low=0,step=1)))
    (root/f'{name}.mesh.bin').write_bytes(blob)
    (root/f'{name}.tops.bin').write_bytes(tops.tobytes())
    save(root/f'{name}.sites.json',[[y,-x] for x,y in SITES])
    plan.save(root/f'{name}.plan.png')
    Image.new('RGB',(80,80),(190,225,200)).save(root/f'{name}.light.png')


class DemoOdds:
    kind = 'Demo rule'
    def many(self, states, elo=0):
        def chance(state):
            if 'final' in state:
                return state['final']
            gap = state['att']-state['def']
            # Being three players down matters far more than the opening duel.
            advantage = gap*(.12 if state['plant'] is None else .15)
            # Compare per-survivor kit to avoid charging twice for lost players.
            kit = state['att_load']/max(1,state['att'])-state['def_load']/max(1,state['def'])
            economy = max(-.2,min(.2,kit/16000))
            return max(.04,min(.96,.51+advantage+economy+.115*(state['plant'] is not None)))
        return [chance(s) for s in states]


def fixture(rng, game, n, att, defense, won, site, fast, arena_name='relay', varied=False, eco=None):
    players, tracks, snaps, events = {}, {}, [], []
    lane = SITES[site][1]
    for team in (att,defense):
        for i,agent in enumerate(AGENTS):
            p = team+str(i)
            item = 'classic' if n in (1,13) or team==eco else 'operator' if i==0 and n%(5 if team in ('80','84') else 3) else 'vandal'
            players[p] = dict(team=team,name=NAMES[(int(team)-79)*5+i],agent=agent,
                              items=[item],armor=0 if item=='classic' else 50,
                              loadout={'classic':800,'operator':5700,'vandal':3900}[item])
            start,finish = (-32,16) if team==att else (32,23)
            reach = (18 if fast else 32) if team==att else 10
            y = lane+2*(i-2)
            if varied:
                formation = random.Random(f'{game}-{n}-{p}')
                if i!=2 or team!=att:
                    finish += formation.randrange(-3,4)
                    y += formation.choice([-.5,0,.5])
                start += formation.randrange(-3,4)
            tracks[p] = [[0,y,0,-start],[reach,y,0,-finish],[43,y,0,-finish],[53,y,0,-finish+3]]
            for t in range(0,101,2):
                x = start+(finish-start)*min(t/reach,1)-3*max(0,min(1,(t-43)/10))
                snaps.append((t,p,round(100*x),100*y))
    start = dict(t=0,plant=None)
    for s,team in [('att',att),('def',defense)]:
        group = [v for v in players.values() if v['team']==team]
        start[s],start[s+'_hp'],start[s+'_load'] = 5,sum(100+v['armor'] for v in group),sum(v['loadout'] for v in group)

    def event(t, kind, actor=None, target=None, **extra):
        before = dict(events[-1]['after'] if events else start,t=t)
        after = before.copy()
        for key,p in [('apos',actor),('bpos',target)]:
            if p:
                extra[key] = next([x,y] for u,q,x,y in snaps if u==t and q==p)
        if target:
            s = 'att' if target.startswith(att) else 'def'
            after[s] -= 1
            after[s+'_hp'] -= 100+players[target]['armor']
            after[s+'_load'] -= players[target]['loadout']
            extra['weapon'] = players[actor]['items'][0]
        if kind=='plant':
            after['plant'] = t
        if kind in ('defuse','explode'):
            after['final'] = int(won)
        events.append(dict(id=len(events),t=t,kind=kind,actor=actor,target=target,before=before,after=after,**extra))

    a,b = [[team+str(i) for i in range(5)] for team in (att,defense)]
    t = 24 if fast else 34
    if varied:
        # Rotate point players so an equipped sniper can survive the round.
        if rng.random()<.65:
            a[0],a[4] = a[4],a[0]
        if rng.random()<.65:
            b[0],b[4] = b[4],b[0]
        if att in ('79','81','83') or rng.random()<.3:
            event(t-6,'ability',att+'2',ability='recon-bolt')
        if defense in ('80','82','84') or rng.random()<.25:
            event(t-6,'ability',defense+'3',ability='slow-orb')
    if fast or rng.random()<.4:
        event(t-4,'ability',a[1],ability='dark-cover')
    if varied and att in ('81','84'):
        event(t-2,'ability',att+'1',ability='paranoia')
    for e in events:
        e.update(cast=[*e['apos'],0],view=[1 if e['actor'].startswith(att) else -1,0,0])
    if rng.random()<(.58 if won else .45):
        event(t,'kill',a[0],b[0])
        event(t+2,'kill',b[1],a[0])
    else:
        event(t,'kill',b[0],a[0])
        event(t+2,'kill',a[1],b[0])
    if varied and rng.random()<(.48 if att=='82' else .28):
        if not won and rng.random()<.4:
            end,how = 100,'timeExpired'
            event(100,'timeout')
        else:
            killers,victims = (a,b) if won else (b,a)
            for j in range(1,5):
                event(38+4*j,'kill',killers[1+j%4],victims[j])
            end,how = 54,'opponentEliminated'
        events[-1]['after']['final'] = int(won)
    else:
        # Use an independent stream so tactical detail cannot change season outcomes.
        play = random.Random(f'{game}-{n}-retake')
        plant = (play.choice([32,36,40]) if fast else play.choice([40,42])) if varied else 40
        event(plant,'plant',a[2])
        if varied:
            # The four surviving players can trade, hold an advantage or clutch.
            attackers, defenders = a[1:], b[1:]
            # Score the fight before resolving the spike. Players can save a
            # weapon on either side, so a defuse need not imply a forced 1v1.
            exchanges = [False]*play.randrange(1,4)+[True]*play.randrange(1,4)
            play.shuffle(exchanges)
            times = sorted(play.sample(range(plant+4,plant+37,2),len(exchanges)))
            for when,attack_kill in zip(times,exchanges):
                shooters,victims = (attackers,defenders) if attack_kill else (defenders,attackers)
                event(when,'kill',play.choice(shooters),victims.pop(play.randrange(len(victims))))
            # Surviving attackers fall back after losing control of the site.
            if not won:
                for p in attackers:
                    track = tracks[p]
                    retreat = max(54,times[-1])
                    if retreat>54:
                        track.append([retreat,*track[-1][1:]])
                    track.append([retreat+7,track[-1][1],0,12])
            b = defenders
        else:
            event(50,'kill',a[1],b[1])
            event(54,'kill',a[3],b[2])
            for j,victim in enumerate([1,3,4]):
                event(58+4*j,'kill',b[4],a[victim])
            event(72,'kill',a[2],b[3])
            if not won:
                event(76,'kill',b[4],a[2])
        end = (plant+45 if won else max(54,events[-1]['t'])+8) if varied else 84
        how = 'bombExploded' if won else 'bombDefused'
        event(end,'explode' if won else 'defuse',None if won else b[-1])
    win = dict(t=end,type=how,team=att if won else defense)
    return dict(game=game,series=game,n=n,map=arena_name,att=att,att_won=won,win=win,start=start,
                players=players,events=events,snaps=snaps,t0=(n-1)*115,**{'def':defense}),tracks


def replay_indices(rounds, replays, full):
    if full:
        return range(len(rounds))
    selected = {0}
    # Keep a full-buy example from each half and a different finish.
    def rank(i):
        r = rounds[i]
        sniper = any('operator' in p['items'] for p in replays[i]['players'].values())
        return (sniper, r['how'] not in {rounds[j]['how'] for j in selected},
                any(step['with']=='operator' for step in r['steps']), -r['low'][0], -i)
    for candidates in (range(1,12),range(13,len(rounds))):
        if candidates:
            selected.add(max(candidates,key=rank))
    remaining = [i for i,r in enumerate(rounds) if r['how'] not in {rounds[j]['how'] for j in selected}]
    if remaining:
        selected.add(max(remaining,key=rank))
    return sorted(selected)


def evidence(r, casts):
    keys = {key for key,*_ in casts}
    for t,p,x,y in r['snaps']:
        if t!=10 or 'operator' not in r['players'][p]['items']:
            continue
        team = r['players'][p]['team']
        for owner in (p,None):
            keys.add((team,r['map'],'att' if team==r['att'] else 'def',owner,profiles.cell((x,y))))
    return keys


def extra_examples(casts, operators, evidence_by_id, selected):
    """Greedily cover missing drill-downs, favoring rounds useful in several views."""
    missing = {(g['team'],g['map'],g['side'],g['agent'],g['ability'],g['origin'],g['start'])
               for g in casts}
    missing.update((g['team'],g['map'],g['side'],g['player'],h['origin'])
                   for g in operators if g['score']=='all' for h in g['holds'])
    for key in selected:
        missing.difference_update(evidence_by_id[key])
    while missing:
        best = max(evidence_by_id,key=lambda k:len(evidence_by_id[k] & missing))
        if not missing.intersection(evidence_by_id[best]):
            raise ValueError(f'No demo replay for {len(missing)} published groups')
        missing.difference_update(evidence_by_id[best])
        yield best


def generate(root=ROOT):
    rng = random.Random(711)
    root.mkdir(parents=True,exist_ok=True)
    arenas = ('relay','quarry','spire')
    for variant,name in enumerate(arenas):
        arena(root,name,variant)
    maps = dict(relay=dict(cx=0,cy=0,size=[80,80],sites=SITES,spread=0,
                           openings=[[[x,y+2*i] for i in range(-2,3)] for x in (16,-2) for _,y in SITES]))
    maps = {name:maps['relay'] for name in arenas}
    season = dict(demo=True,home='79',teams=TEAMS,rounds=[],what=decisions.WHAT,price=[],players={},maps=maps)
    index, ids, odds = [], [], DemoOdds()
    lows, evidence_by_id, reserves = {}, {}, {}
    uses, ops = [], []
    rotation = list(TEAMS)
    schedule = []
    for week in range(18):
        schedule.extend((rotation[j],rotation[-1-j]) for j in range(3))
        rotation = rotation[:1]+rotation[-1:]+rotation[1:-1]
    for k,pair in enumerate(schedule):
        arena_name = arenas[k//3%3]
        game,date = f'demo{k:04}',str(calendar(2026,1,1)+timedelta(days=k))
        teams = {p:TEAMS[p] for p in pair}
        raw, replays = [], []
        score, rounds, habits = Counter(), [], defaultdict(list)
        while max(score.values(),default=0)<13 or abs(score[pair[0]]-score[pair[1]])<2:
            n = len(rounds)+1
            att,defense = pair if n<=12 or (n>24 and n%2) else pair[::-1]
            eco = None
            if n in (2,14):
                eco = next(team for team in pair if team!=raw[-1]['win']['team'])
            elif n in (6,18):
                eco = min(pair,key=score.get) if len(score)==2 else None
            adjustment = -.2 if eco==att else .2 if eco==defense else 0.
            won = rng.random() < (.48 if defense=='79' else .58)+adjustment
            fast = att=='79' or rng.random()<{'80':.05,'81':.75,'82':.12,'83':.35,'84':.55}[att]
            site = 0 if att=='79' else int(rng.random()<{'80':.9,'81':.5,'82':.25,'83':.86,'84':.12}[att])
            r,tracks = fixture(rng,game,n,att,defense,won,site,fast,arena_name,True,eco)
            raw.append(r)
            casts = profiles.casts(r,odds,{})
            uses.extend(casts)
            score[r['win']['team']] += 1
            seen = dict(open=site+2*int(not fast))
            if r['win']['type'].startswith('bomb'):
                seen.update(site=site,plant=next(e['t'] for e in r['events'] if e['kind']=='plant'),known=None)
            def observations(r):
                return decisions.scan(r)+[('att','rush',fast,r['start'],20,None,None)],seen
            row, = coach.rows_of(game,{},[r],odds,observations)
            season['players'].update(row.pop('names'))
            row.update(date=date,patch='demo')
            season['rounds'].append(row)
            key = f'{game}_{n}'
            evidence_by_id[key] = evidence(r,casts)
            for s,w,flag,_,t,*_ in row['rows']:
                if flag is not None:
                    habits[r[s],w,s].append((flag,key,t))
            p0,ev,swing,clock,_,_ = export_round.analyse(r,odds,0)
            for e in ev:
                for field in ('apos','bpos','cast'):
                    if field in e:
                        x,y = e[field][:2]
                        e[field] = [y/100,0,-x/100]
                if 'cast' in e:
                    direction = -e['view'][0]
                    to = [e['cast'][0],0,-23 if direction<0 else -16]
                    e.update(view=[0,0,direction],family=utility.KIND[e['ability']],to=to,how='demo',path=[e['cast'],to])
            data = dict(demo=True,home=season['home'],series=game,map=arena_name,round=n,date=date,patch='demo',teams=teams,
                        winner=r['win']['team'],how=r['win']['type'],end=r['win']['t'],model=odds.kind,p0=p0,
                        clock=round(clock,4),curve=export_round.curve(r,odds,0),events=ev,tracks=tracks,
                        players={p:dict(v,role=ROLE[v['agent']],rating=None,swing={a:round(b,4) for a,b in swing[p].items()})
                                 for p,v in r['players'].items()},att=att,**{'def':defense})
            rounds.append(dict(intake.moments(r,data,swing),seen=seen,open=False))
            replays.append(data)
        for i in replay_indices(rounds,replays,k in (0,3,6)):
            key = rounds[i]['id']
            rounds[i]['open'] = True
            save(root/'rounds'/f'{key}.json',replays[i])
            if not ids:
                save(root/'round.json',replays[i])
            ids.append(key)
            lows[key] = rounds[i]['low'][0]
        for row,replay in zip(rounds,replays):
            if not row['open'] and evidence_by_id[row['id']]:
                reserves[row['id']] = json.dumps(replay,separators=(',',':'),allow_nan=False).encode()
        ops.extend(profiles.operator_rounds(raw))
        names = {p:[v['name'],v['team'],v['agent']] for p,v in r['players'].items()}
        index.append(dict(id=game,teams=list(teams.values()),date=date,maps=[arena_name],rounds=n))
        save(root/'matches'/f'{game}.json',dict(id=game,home=season['home'],teams=teams,date=date,known=False,whole=True,demo=True,
             games=[dict(id=game,map=arena_name,n=1,score=score)],players=names,abilities=any(e['kind']=='ability' for r in raw for e in r['events']),rounds=rounds,
             habits=[dict(team=p,what=w,side=s,yes=sum(x[0] for x in vals),n=len(vals),usual=0,
                          where=[[key,t] for f,key,t in vals if f]) for (p,w,s),vals in habits.items()]))
    # Leave the reviewed team out of its own reference group.
    reports = [json.loads((root/'matches'/f"{m['id']}.json").read_bytes()) for m in index]
    operators = profiles.write_operators(root,ops,True)
    casts = profiles.write(root,uses,True)
    extras = set(extra_examples(casts,operators,evidence_by_id,ids))
    for report in reports:
        for row in report['rounds']:
            key = row['id']
            if key in extras:
                row['open'] = True
                (root/'rounds'/f'{key}.json').write_bytes(reserves[key])
                ids.append(key)
                lows[key] = row['low'][0]
        for h in report['habits']:
            peers = [x for other in reports for x in other['habits']
                     if x['team']!=h['team'] and x['what']==h['what'] and x['side']==h['side']]
            h['usual'] = round(h['n']*sum(x['yes'] for x in peers)/sum(x['n'] for x in peers),1)
        save(root/'matches'/f"{report['id']}.json",report)
    save(root/'coach.json',season)
    # Only retire obsolete replay files previously emitted by this generator.
    manifest = root/'rounds/index.json'
    if manifest.exists():
        import re
        for key in set(json.loads(manifest.read_bytes()))-set(ids):
            if re.fullmatch(r'demo[0-9]{4}_[0-9]+',key):
                path = root/'rounds'/f'{key}.json'
                if path.is_file() and json.loads(path.read_bytes()).get('demo') is True:
                    path.unlink()
    save(manifest,ids)
    save(root/'matches/index.json',index[1:]+index[:1])
    import numpy as np
    from winprob import accuracy
    rows = season['rounds']
    metrics = accuracy([r['sid'] for r in rows], np.array([r['won']*1. for r in rows]),
                       np.array([r['p0'] for r in rows]),np.ones(len(rows)),'Demo rule at round start')
    save(root/'accuracy.json',dict(metrics,demo=True))
    headline = coach.headline(season, destination=root/'headline.json')
    if headline:
        subject = next(t for t,name in TEAMS.items() if name==headline['team'])
        side = headline['side']
        candidates = [row for row in season['rounds'] if row[side]==subject and
                      f"{row['game']}_{row['n']}" in ids and
                      any(x[:2]==[side,headline['what']] for x in row['rows'])]
        if candidates:
            def example_score(row):
                supports = (row['won']==(side=='att'))==(headline['gain']>0)
                at_home = season['home'] in (row['att'],row['def'])
                return at_home, supports, -lows[f"{row['game']}_{row['n']}"]
            best = max(candidates,key=example_score)
            replay = json.loads((root/'rounds'/f"{best['game']}_{best['n']}.json").read_bytes())
            save(root/'round.json',replay)


if __name__ == '__main__':
    generate()
