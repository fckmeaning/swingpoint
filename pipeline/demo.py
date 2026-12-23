"""A self-contained exhibition season. Never load a saved model or feed."""
import json
import random
import struct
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
TEAMS = {'79':'Demo Ember', '80':'Demo Tidal', '81':'Demo Kite'}
SITES = [[16,-18],[16,18]]
AGENTS = ['jett','omen','sova','sage','cypher']
NAMES = 'Flint Fuse Pyre Glow Ash Reef Foam Surf Wave Pearl Wing Gale Beam Loft Draft'.split()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(json.dumps(data, separators=(',', ':'), allow_nan=False).encode())


def arena(root):
    # Two long lanes, a central spine and recessed cover around the sites.
    boxes = [(-40,-40,40,-38),(-40,38,40,40),(-40,-38,-38,38),(38,-38,40,38),
             (-6,-28,6,-10),(-6,-4,6,14),(-6,20,6,32)]
    for x in [-31,-11,8,28]:
        for z in [-29,-10,9,24]:
            boxes.append((x,z,x+3,z+6))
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
    save(root/'relay.mesh.json', dict(size=[80,80],table=-.1,sun=[.4,.8,.4],buffers=buffers,
                                      tops=dict(rows=80,cols=80,cell=1,low=0,step=1)))
    (root/'relay.mesh.bin').write_bytes(blob)
    (root/'relay.tops.bin').write_bytes(tops.tobytes())
    save(root/'relay.sites.json',[[y,-x] for x,y in SITES])
    plan.save(root/'relay.plan.png')
    Image.new('RGB',(80,80),(190,225,200)).save(root/'relay.light.png')


class DemoOdds:
    kind = 'Demo rule'
    def many(self, states, elo=0):
        return [s.get('final',max(.04,min(.96,.54+.04*(s['att']-s['def'])+.07*(s['plant'] is not None)))) for s in states]


def fixture(rng, game, n, att, defense, won, site, fast):
    players, tracks, snaps, events = {}, {}, [], []
    lane = SITES[site][1]
    for team in (att,defense):
        for i,agent in enumerate(AGENTS):
            p = team+str(i)
            item = 'classic' if n in (1,13) else 'operator' if i==0 and n%3 else 'vandal'
            players[p] = dict(team=team,name=NAMES[(int(team)-79)*5+i],agent=agent,
                              items=[item],armor=0 if item=='classic' else 50,
                              loadout={'classic':800,'operator':5700,'vandal':3900}[item])
            start,finish = (-32,16) if team==att else (32,23)
            reach = (18 if fast else 32) if team==att else 10
            y = lane+2*(i-2)
            tracks[p] = [[0,y,0,-start],[reach,y,0,-finish],[43,y,0,-finish],[53,y,0,-finish+3]]
            for t in range(0,85,2):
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
        event(t-4,'ability',a[1],ability='dark-cover',cast=[1600 if fast else 1300,(lane-2)*100,0],view=[1,0,0])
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
    event(84,'explode' if won else 'defuse',None if won else b[4])
    win = dict(t=84,type='bombExploded' if won else 'bombDefused',team=att if won else defense)
    return dict(game=game,series=game,n=n,map='relay',att=att,att_won=won,win=win,start=start,
                players=players,events=events,snaps=snaps,t0=(n-1)*115,**{'def':defense}),tracks


def generate(root=ROOT):
    rng = random.Random(711)
    root.mkdir(parents=True,exist_ok=True)
    arena(root)
    maps = dict(relay=dict(cx=0,cy=0,size=[80,80],sites=SITES,spread=0,
                           openings=[[[x,y+2*i] for i in range(-2,3)] for x in (16,-2) for _,y in SITES]))
    season = dict(demo=True,home='79',teams=TEAMS,rounds=[],what=decisions.WHAT,price=[],players={},maps=maps)
    index, ids, odds = [], [], DemoOdds()
    uses, ops = [], []
    for k in range(24):
        game,date = f'demo{k:04}',f'2026-01-{k+1:02}'
        pair = [('79','80'),('81','79'),('80','81')][k%3]
        teams = {p:TEAMS[p] for p in pair}
        raw = []
        score, rounds, habits = Counter(), [], defaultdict(list)
        while max(score.values(),default=0)<13 or abs(score[pair[0]]-score[pair[1]])<2:
            n = len(rounds)+1
            att,defense = pair if n<=12 or (n>24 and n%2) else pair[::-1]
            won = rng.random() < (.48 if defense=='79' else .58)
            fast = att=='79' or rng.random()<.25
            site = 0 if att=='79' else rng.randrange(2)
            r,tracks = fixture(rng,game,n,att,defense,won,site,fast)
            raw.append(r)
            uses.extend(profiles.casts(r,odds,{}))
            score[r['win']['team']] += 1
            seen = dict(open=site+2*int(not fast),site=site,plant=40,known=None)
            def observations(r):
                return decisions.scan(r)+[('att','rush',fast,r['start'],20,None,None)],seen
            row, = coach.rows_of(game,{},[r],odds,observations)
            season['players'].update(row.pop('names'))
            row.update(date=date,patch='demo')
            season['rounds'].append(row)
            key = f'{game}_{n}'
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
                    e.update(view=[0,0,-1],family='smoke',to=[e['cast'][0],0,-23],how='demo',path=[e['cast'],[e['cast'][0],0,-23]])
            data = dict(demo=True,home='79' if '79' in pair else pair[0],series=game,map='relay',round=n,date=date,patch='demo',teams=teams,
                        winner=r['win']['team'],how=r['win']['type'],end=84,model=odds.kind,p0=p0,
                        clock=round(clock,4),curve=export_round.curve(r,odds,0),events=ev,tracks=tracks,
                        players={p:dict(v,role=ROLE[v['agent']],rating=None,swing={a:round(b,4) for a,b in swing[p].items()})
                                 for p,v in r['players'].items()},att=att,**{'def':defense})
            rounds.append(dict(intake.moments(r,data,swing),seen=seen,open=k==0 or n==1))
            if k==0 or n==1:
                save(root/'rounds'/f'{key}.json',data)
                if not ids:
                    save(root/'round.json',data)
                ids.append(key)
        ops.extend(profiles.operator_rounds(raw))
        names = {p:[v['name'],v['team'],v['agent']] for p,v in r['players'].items()}
        index.append(dict(id=game,teams=list(teams.values()),date=date,maps=['relay'],rounds=n))
        save(root/'matches'/f'{game}.json',dict(id=game,home='79' if '79' in pair else pair[0],teams=teams,date=date,known=False,whole=True,demo=True,
             games=[dict(id=game,map='relay',n=1,score=score)],players=names,abilities=True,rounds=rounds,
             habits=[dict(team=p,what=w,side=s,yes=sum(x[0] for x in vals),n=len(vals),usual=0,
                          where=[[key,t] for f,key,t in vals if f]) for (p,w,s),vals in habits.items()]))
    # Leave the reviewed team out of its own reference group.
    reports = [json.loads((root/'matches'/f"{m['id']}.json").read_bytes()) for m in index]
    for report in reports:
        for h in report['habits']:
            peers = [x for other in reports for x in other['habits']
                     if x['team']!=h['team'] and x['what']==h['what'] and x['side']==h['side']]
            h['usual'] = round(h['n']*sum(x['yes'] for x in peers)/sum(x['n'] for x in peers),1)
        save(root/'matches'/f"{report['id']}.json",report)
    profiles.write_operators(root,ops,True)
    profiles.write(root,uses,True)
    save(root/'coach.json',season)
    save(root/'rounds/index.json',ids)
    save(root/'matches/index.json',index[1:]+index[:1])
    import numpy as np
    from winprob import accuracy
    rows = season['rounds']
    metrics = accuracy([r['sid'] for r in rows], np.array([r['won']*1. for r in rows]),
                       np.array([r['p0'] for r in rows]),np.ones(len(rows)),'Demo rule at round start')
    save(root/'accuracy.json',dict(metrics,demo=True))
    coach.headline(season, destination=root/'headline.json')
    if (root/'headline.json').exists():
        headline = json.loads((root/'headline.json').read_bytes())
        home,side = headline['home'],headline['side']
        candidates = [row for row in season['rounds'] if row[side]==home and
                      f"{row['game']}_{row['n']}" in ids and
                      any(x[:2]==[side,headline['what']] for x in row['rows'])]
        if candidates:
            best = max(candidates,key=lambda row: (row['won']==(side=='att'))==(headline['gain']>0))
            replay = json.loads((root/'rounds'/f"{best['game']}_{best['n']}.json").read_bytes())
            save(root/'round.json',dict(replay,home=home))


if __name__ == '__main__':
    generate()
