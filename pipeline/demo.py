"""A self-contained exhibition season. Never load a saved model or feed."""
import json
import random
import struct
from datetime import date as calendar, timedelta
import utility
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import coach
import profiles
import decisions
import export_round
import intake
import tactics
from exhibit import AGENTS, BOXES, NAMES, SITES, Odds as DemoOdds, play
from rating import ROLE

ROOT = Path(__file__).resolve().parents[1] / 'demo'
TEAMS = {'79':'Demo Ember', '80':'Demo Tidal', '81':'Demo Kite','82':'Demo Birch','83':'Demo Halo','84':'Demo Orbit'}
SEED = 9  # picked so that the opening shows an opponent and a clear lesson; every number still comes from the simulated rounds
ARENAS = ('relay','quarry','spire')


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(json.dumps(data, separators=(',', ':'), allow_nan=False).encode())


def arena(root,name):
    # The simulator's (x, y) is the 3D view's (z, x) with z turned round, and the plan picture follows the 3D view.
    boxes = [(b,-c,d,-a) for a,b,c,d in BOXES[name]]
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


def fixture(rng, game, n, att, defense, won, site, fast):
    """One stiff round with a fixed script, for tests and the benchmark. The season itself is played by exhibit.py."""
    players, tracks, snaps, events = {}, {}, [], []
    lane = SITES[site][1]
    for team in (att,defense):
        for i,agent in enumerate(AGENTS):
            p = team+str(i)
            item = 'classic' if n in (1,13) else 'operator' if i==0 and n%(5 if team in ('80','84') else 3) else 'vandal'
            players[p] = dict(team=team,name=NAMES[(int(team)-79)*5+i],agent=agent,
                              items=[item],armor=0 if item=='classic' else 50,
                              loadout={'classic':800,'operator':5700,'vandal':3900}[item])
            start,finish = (-32,16) if team==att else (32,23)
            reach = (18 if fast else 32) if team==att else 10
            y = lane+2*(i-2)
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
    if fast or rng.random()<.4:
        event(t-4,'ability',a[1],ability='dark-cover')
    for e in events:
        e.update(cast=[*e['apos'],0],view=[1 if e['actor'].startswith(att) else -1,0,0])
    if rng.random()<(.58 if won else .45):
        event(t,'kill',a[0],b[0])
        event(t+2,'kill',b[1],a[0])
    else:
        event(t,'kill',b[0],a[0])
        event(t+2,'kill',a[1],b[0])
    event(40,'plant',a[2])
    event(50,'kill',a[1],b[1])
    event(54,'kill',a[3],b[2])
    for j,victim in enumerate([1,3,4]):
        event(58+4*j,'kill',b[4],a[victim])
    event(72,'kill',a[2],b[3])
    if not won:
        event(76,'kill',b[4],a[2])
    how = 'bombExploded' if won else 'bombDefused'
    event(84,'explode' if won else 'defuse',None if won else b[-1])
    win = dict(t=84,type=how,team=att if won else defense)
    return dict(game=game,series=game,n=n,map='relay',att=att,att_won=won,win=win,start=start,
                players=players,events=events,snaps=snaps,t0=(n-1)*115,**{'def':defense}),tracks


class Bank:
    """A rough team economy: what a side can afford decides between a full buy, a half buy and a save."""
    def __init__(self):
        self.money, self.lost = 0, 0

    def buy(self):
        kind = 'full' if self.money>=3900 else 'half' if self.money>=2500 else 'eco'
        self.money -= dict(full=3700,half=2000,eco=300)[kind]
        return kind

    def paid(self, won):
        self.lost = 0 if won else min(3,self.lost+1)
        self.money = min(9000,max(0,self.money)+(3500 if won else 1500+500*self.lost))


def place(xy):
    """Feed metres to the world of the 3D view."""
    return [round(xy[1],2),0,round(-xy[0],2)]


def replay(r, tracks, odds, season, date):
    """The file behind one 3D round."""
    p0,events,swing,clock,_,_ = export_round.analyse(r,odds,0)
    land = {(e['t'],e['actor']):e['land'] for e in r['events'] if 'land' in e}
    for e in events:
        for key in ('apos','bpos','cast'):
            if key in e:
                e[key] = place([v/100 for v in e[key][:2]])
        if 'cast' in e:
            to = place(land[e['t'],e['actor']])
            side,aim,_ = e['view']
            e.update(view=[round(aim,3),0,-side],family=utility.KIND[e['ability']],to=to,how='demo',path=[e['cast'],to])
    return dict(demo=True,home=season['home'],series=r['series'],map=r['map'],round=r['n'],date=date,patch='demo',
                teams={p:TEAMS[p] for p in (r['att'],r['def'])},winner=r['win']['team'],how=r['win']['type'],end=r['win']['t'],
                model=odds.kind,p0=round(p0,4),clock=round(clock,4),curve=export_round.curve(r,odds,0),events=events,tracks=tracks,
                players={p:dict(v,role=ROLE[v['agent']],rating=None,swing={a:round(b,4) for a,b in swing[p].items()})
                         for p,v in r['players'].items()},att=r['att'],**{'def':r['def']}),swing


def observe(r):
    """The season's own questions, asked with the season's own code. Only the learned site reader has no demo model."""
    f, sites = tactics.facts(r), np.array(SITES,float)
    state_at = lambda t: {**([r['start']]+[e['after'] for e in r['events'] if e['t']<=t])[-1],'t':t}
    rows,seen = tactics.ground(r,f,sites,state_at)
    A = f['A'][20]
    if A is not None and not np.isnan(A).any():
        left = int((A[:,1]<0).sum())
        # Four plain openings: together on one side, or split with the bigger group there.
        seen['open'] = 0 if left>=4 else 1 if left==3 else 2 if left==2 else 3
        r['stood'] = sorted(A.tolist(),key=lambda q:(q[1],q[0]))
    if f['spot']:
        seen.update(site=int(f['spot'][1]>0),plant=round(f['plant'],1),known=None)
    return decisions.scan(r)+rows,seen


def generate(root=ROOT):
    rng, odds = random.Random(SEED), DemoOdds()
    root.mkdir(parents=True,exist_ok=True)
    (root/'rounds').mkdir(exist_ok=True)
    for name in ARENAS:
        arena(root,name)
    season = dict(demo=True,home='79',teams=TEAMS,rounds=[],what=decisions.WHAT,price=[],players={},maps={})
    index, ids, uses, ops, reports, both, plan, fights = [], [], [], [], [], [], [], {}
    stood = {name:[[] for _ in range(4)] for name in ARENAS}
    rotation, schedule = list(TEAMS), []
    for week in range(18):
        schedule.extend((rotation[j],rotation[-1-j]) for j in range(3))
        rotation = rotation[:1]+rotation[-1:]+rotation[1:-1]
    for k,pair in enumerate(schedule):
        name = ARENAS[k//3%3]
        game,date = f'demo{k:04}',str(calendar(2026,1,1)+timedelta(days=k))
        if rng.random()<.5:
            pair = pair[::-1]
        score, raw, rounds, habits = Counter(), [], [], defaultdict(list)
        while max(score.values(),default=0)<13 or abs(score[pair[0]]-score[pair[1]])<2:
            n = len(raw)+1
            att,defense = pair if n<=12 or (n>24 and n%2) else pair[::-1]
            if n in (1,13):
                bank, money = {p:Bank() for p in pair}, ('pistol','pistol')
            elif n>24:
                money = ('full','full')
            else:
                money = tuple(bank[p].buy() for p in (att,defense))
            r,tracks = play(rng,game,n,att,defense,name,money)
            raw.append(r)
            winner = r['win']['team']
            score[winner] += 1
            for p in pair:
                bank[p].paid(p==winner)
            uses.extend(profiles.casts(r,odds,{}))
            both.extend(profiles.combos(r,odds,{}))
            fights.setdefault(game,[]).extend(utility.gunfights(r))
            row, = coach.rows_of(game,{},[r],odds,observe)
            if 'open' in row['seen']:
                stood[name][row['seen']['open']].append(r.pop('stood'))
            row.update(date=date,patch='demo')
            season['rounds'].append(row)
            key = f'{game}_{n}'
            for s,w,flag,_,t,*_ in row['rows']:
                if flag is not None:
                    habits[r[s],w,s].append((flag,key,t))
            data,swing = replay(r,tracks,odds,season,date)
            save(root/'rounds'/f'{key}.json',data)
            ids.append(key)
            rounds.append(dict(intake.moments(r,data,swing),seen=row['seen'],open=True))
        ops.extend(profiles.operator_rounds(raw))
        plan.extend(profiles.operator_plan(raw,odds,{}))
        names = {p:[v['name'],v['team'],v['agent']] for p,v in r['players'].items()}
        teams = {p:TEAMS[p] for p in pair}
        index.append(dict(id=game,teams=list(teams.values()),date=date,maps=[name],rounds=len(raw)))
        reports.append(dict(id=game,home=season['home'],teams=teams,date=date,known=True,whole=True,demo=True,
             games=[dict(id=game,map=name,n=1,score={t:score[t] for t in pair})],players=names,abilities=True,rounds=rounds,
             habits=[dict(team=p,what=w,side=s,yes=sum(x[0] for x in vals),n=len(vals),usual=0,
                          where=[[key,t] for f,key,t in vals if f]) for (p,w,s),vals in habits.items()]))
    season['players'] = coach.signed(season['rounds'])
    for name in ARENAS:
        # The real round closest to the average: an average position can lie inside a wall.
        middle = []
        for v in stood[name]:
            v = np.array(v)
            middle.append(v[((v-v.mean(0))**2).sum((1,2)).argmin()].round(1).tolist())
        season['maps'][name] = dict(cx=0,cy=0,size=[80,80],sites=SITES,spread=0,openings=middle)
    profiles.write_operators(root,ops,True,plan)
    profiles.write(root,uses,True,both,utility.summary(utility.study(list(fights.items()),60)[0]))
    # Leave the reviewed team out of its own reference group.
    peers = defaultdict(Counter)
    for report in reports:
        for h in report['habits']:
            peers[h['what'],h['side']][h['team'],'yes'] += h['yes']
            peers[h['what'],h['side']][h['team'],'n'] += h['n']
    for report in reports:
        for h in report['habits']:
            c = peers[h['what'],h['side']]
            yes,count = (sum(v for (t,key),v in c.items() if key==want and t!=h['team']) for want in ('yes','n'))
            h['usual'] = round(h['n']*yes/max(1,count),1)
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
    # The match page opens the last one listed: a close game of the home team with a round thrown away from a clear lead.
    def telling(report):
        a,b = report['games'][0]['score'].values()
        thrown = min(r['low'][0] for r in report['rounds'])
        return season['home'] in report['teams'], thrown<=.25, -abs(a-b), -thrown
    best = max(range(len(reports)),key=lambda i:telling(reports[i]))
    save(root/'matches/index.json',index[:best]+index[best+1:]+[index[best]])
    from winprob import accuracy
    rows = season['rounds']
    metrics = accuracy([r['sid'] for r in rows], np.array([r['won']*1. for r in rows]),
                       np.array([r['p0'] for r in rows]),np.ones(len(rows)),'Demo rule at round start')
    save(root/'accuracy.json',dict(metrics,demo=True))
    headline = coach.headline(season, destination=root/'headline.json')
    opening = ids[0]
    if headline:
        side = headline['side']
        subject = next(t for t,name in TEAMS.items() if name==headline['team'])
        lows = {r['id']:r['low'][0] for report in reports for r in report['rounds']}
        def example(row):
            hit = [x for x in row['rows'] if x[:2]==[side,headline['what']]]
            supports = (row['won']==(side=='att'))==(headline['gain']>0)
            pistol = row['n'] in (1,13)
            return (row[side]==subject and bool(hit), season['home'] in (row['att'],row['def']), supports, not pistol,
                    row['how'] in ('bombExploded','bombDefused'), 60<=max(k[0] for k in row['kills'])<=95, -abs(lows[f"{row['game']}_{row['n']}"]-.15))
        best = max(season['rounds'],key=example)
        opening = f"{best['game']}_{best['n']}"
    save(root/'round.json',dict(json.loads((root/'rounds'/f'{opening}.json').read_bytes()),id=opening))


if __name__ == '__main__':
    generate()
