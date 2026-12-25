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
from exhibit import AGENTS, BOXES, CROSS, HALF, HEIGHTS, NAMES, SITES, Odds as DemoOdds, play
from rating import ROLE

ROOT = Path(__file__).resolve().parents[1] / 'demo'
TEAMS = {'79':'Demo Ember', '80':'Demo Tidal', '81':'Demo Kite','82':'Demo Birch','83':'Demo Halo','84':'Demo Orbit'}
SEED = 9  # picked so that the opening shows an opponent and a clear lesson; every number still comes from the simulated rounds
ARENAS = ('relay','quarry','spire')
TACTICS = [
    dict(id='relay',   name='Relay',   theme='Desert Comms Array',           archetype='Balanced Split',       tagline='Twin choke spines with dual mid-link doorways and mirrored site pillars',       season=True),
    dict(id='quarry',  name='Quarry',  theme='Basalt Excavation',            archetype='Asymmetric Brawl',     tagline='Heavy central monolith forcing uneven site splits and tight rock-wall brawls',   season=True),
    dict(id='spire',   name='Spire',   theme='Alpine Glass Observatory',     archetype='Open Mid Duel',        tagline='Wide central sightline flanked by rhythmic 5m columns and deep back-rotates',   season=True),
    dict(id='vault',   name='Vault',   theme='Subterranean Bullion Bunker',  archetype='Fortified Bunker',     tagline='Armored blast-door chokepoints guarding reinforced double-bunker sites',        season=False),
    dict(id='harbor',  name='Harbor',  theme='Coastal Cargo Terminal',       archetype='Long Sightlines',      tagline='Long sniper dock lanes split by staggered 8m cargo containers',                 season=False),
    dict(id='foundry', name='Foundry', theme='Smelter & Heavy Forge',        archetype='Close-Quarters Trade', tagline='Tight furnace chambers and dense cover pockets built for rapid refrags',        season=False),
    dict(id='bastion', name='Bastion', theme='Mediterranean Citadel',        archetype='Asymmetric Fortress',  tagline='Wide Site 1 courtyard versus fortified Site 2 keep with deep flank halls',      season=False),
    dict(id='viaduct', name='Viaduct', theme='Elevated Rail Overpass',       archetype='Three-Lane Rush',      tagline='Fast three-lane overpass with rhythmic bridge piers and mid-to-site pinches',   season=False),
    dict(id='archive', name='Archive', theme='Monolithic Botanical Library', archetype='Lurk & Flank Maze',    tagline='Offset gallery stacks and quiet flank corridors rewarding late lurks',          season=False),
    dict(id='outpost', name='Outpost', theme='High-Altitude Radar Outpost',  archetype='Wide Site Split',      tagline='Exposed radar apron with split perimeter bunkers and long retake angles',       season=False),
]
# Per-arena sun vectors and 2D floorplan palettes aligned with src/world.js biomes (floor RGB sum >= 250).
BIOME_STYLE = dict(
    relay  =dict(sun=[ 0.42, 0.82,  0.38], floor=(88, 97, 92),  wall=(35, 45, 50), cover=(61, 70, 62), rim=(220, 203, 176), accent=(255, 150, 74)),
    quarry =dict(sun=[ 0.55, 0.74, -0.36], floor=(106, 86, 75), wall=(43, 30, 27), cover=(77, 55, 46), rim=(220, 156, 118), accent=(242, 124, 68)),
    spire  =dict(sun=[-0.38, 0.85,  0.36], floor=(76, 95, 114), wall=(28, 38, 51), cover=(51, 69, 89), rim=(204, 226, 242), accent=(82, 209, 247)),
    vault  =dict(sun=[ 0.25, 0.90,  0.35], floor=(72, 94, 92),  wall=(26, 38, 41), cover=(74, 67, 45), rim=(203, 189, 142), accent=(242, 200, 82)),
    harbor =dict(sun=[-0.48, 0.78, -0.38], floor=(71, 94, 107), wall=(25, 42, 51), cover=(73, 60, 52), rim=(164, 206, 214), accent=(61, 213, 224)),
    foundry=dict(sun=[ 0.50, 0.72,  0.46], floor=(94, 80, 76),  wall=(38, 28, 27), cover=(79, 53, 41), rim=(220, 147, 98),  accent=(255, 112, 56)),
    bastion=dict(sun=[-0.32, 0.84,  0.42], floor=(101, 100, 82),wall=(38, 43, 35), cover=(70, 74, 56), rim=(229, 223, 201), accent=(148, 207, 110)),
    viaduct=dict(sun=[ 0.46, 0.80, -0.38], floor=(82, 91, 102), wall=(30, 37, 46), cover=(58, 68, 79), rim=(188, 199, 212), accent=(245, 192, 80)),
    archive=dict(sun=[-0.42, 0.82, -0.38], floor=(91, 82, 104), wall=(36, 30, 46), cover=(76, 67, 58), rim=(216, 205, 226), accent=(192, 148, 255)),
    outpost=dict(sun=[ 0.35, 0.78,  0.50], floor=(81, 97, 84),  wall=(29, 38, 31), cover=(70, 68, 53), rim=(196, 206, 169), accent=(255, 70, 85)),
)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(json.dumps(data, separators=(',', ':'), allow_nan=False).encode())


def _bake_light(name, boxes, sun):
    """Bake direct sun shadows (R), sky ambient occlusion (G), and worn walking-path brightness (B) into a 200x200 RGB lightmap."""
    res = 200
    xs = np.linspace(-HALF + HALF / res, HALF - HALF / res, res, dtype=np.float32)
    zs = np.linspace(HALF - HALF / res, -HALF + HALF / res, res, dtype=np.float32)  # row 0 = Z +HALF (flipY=false in world.js)
    gx, gz = np.meshgrid(xs, zs)
    sx, sy, sz = sun
    sn = float(np.sqrt(sx * sx + sy * sy + sz * sz)) or 1.0
    sx, sy, sz = sx / sn, sy / sn, sz / sn

    # R: soft-penumbra direct sun shadows along each arena's sun vector
    sun_samples = ((sx, sy, sz), (sx + 0.05, sy, sz - 0.04), (sx - 0.04, sy, sz + 0.05))
    lit = np.zeros((res, res), dtype=np.float32)
    for rx, ry, rz in sun_samples:
        blocked = np.zeros((res, res), dtype=bool)
        for x, z, u, v, h in boxes:
            tmax = h / max(ry, 0.15)
            if abs(rx) > 1e-5:
                tx0, tx1 = (x - gx) / rx, (u - gx) / rx
                tlo_x, thi_x = np.minimum(tx0, tx1), np.maximum(tx0, tx1)
            else:
                inside_x = (gx >= x) & (gx <= u)
                tlo_x = np.where(inside_x, -1e6, 1e6)
                thi_x = np.where(inside_x, 1e6, -1e6)
            if abs(rz) > 1e-5:
                tz0, tz1 = (z - gz) / rz, (v - gz) / rz
                tlo_z, thi_z = np.minimum(tz0, tz1), np.maximum(tz0, tz1)
            else:
                inside_z = (gz >= z) & (gz <= v)
                tlo_z = np.where(inside_z, -1e6, 1e6)
                thi_z = np.where(inside_z, 1e6, -1e6)
            t_enter = np.maximum(0.05, np.maximum(tlo_x, tlo_z))
            t_exit = np.minimum(tmax, np.minimum(thi_x, thi_z))
            blocked |= (t_exit > t_enter)
        lit += np.where(blocked, 0.0, 1.0)
    lit /= len(sun_samples)
    # Light 3x3 smoothing for crisp penumbra without staircase artifacts
    pad = np.pad(lit, 1, mode='edge')
    lit = (pad[:-2, :-2] + 2 * pad[:-2, 1:-1] + pad[:-2, 2:]
         + 2 * pad[1:-1, :-2] + 4 * pad[1:-1, 1:-1] + 2 * pad[1:-1, 2:]
         + pad[2:, :-2] + 2 * pad[2:, 1:-1] + pad[2:, 2:]) / 16.0
    red = 0.44 + 0.51 * lit

    # G: height-weighted sky ambient occlusion (darker crevices near walls, brighter open lanes)
    sky = np.full((res, res), 0.96, dtype=np.float32)
    min_d = np.full((res, res), 99.0, dtype=np.float32)
    for x, z, u, v, h in boxes:
        dx = np.maximum(0.0, np.maximum(x - gx, gx - u))
        dz = np.maximum(0.0, np.maximum(z - gz, gz - v))
        d = np.hypot(dx, dz)
        min_d = np.minimum(min_d, d)
        occ = (h / (h + 2.2 * d + 0.35)) ** 1.3 * np.exp(-d / (h * 1.55 + 1.1))
        sky *= (1.0 - 0.36 * occ)
    green = np.clip(sky, 0.50, 0.96)

    # B: worn walking-path brightness (central lanes, plant sites, cross-rotates, attenuated near walls)
    back, cross, _ = CROSS[name]
    clearance = np.clip(min_d / 4.2, 0.0, 1.0) ** 0.75
    wear = np.full((res, res), 0.20, dtype=np.float32)
    # Main side lanes (X ≈ ±32) and central mid lane (X ≈ 0)
    wear += 0.34 * np.exp(-((np.abs(gx) - 32.0) / 10.5) ** 2) * np.exp(-((gz + 2.0) / 45.0) ** 2)
    wear += 0.26 * np.exp(-(gx / 9.5) ** 2) * np.exp(-(gz / 38.0) ** 2)
    # Rotation cross corridors (world Z = -sim_x)
    wear += 0.22 * np.exp(-((gz + back) / 6.5) ** 2) * np.exp(-(gx / 42.0) ** 2)
    wear += 0.20 * np.exp(-((gz + cross) / 6.8) ** 2) * np.exp(-(gx / 42.0) ** 2)
    # Plant site focal pads & spawn aprons
    for sx_s, sy_s in SITES:
        wx_s, wz_s = sy_s, -sx_s
        wear += 0.38 * np.exp(-((gx - wx_s) ** 2 + (gz - wz_s) ** 2) / 115.0)
    wear += 0.22 * np.exp(-(gx ** 2 + (gz - 50.0) ** 2) / 170.0)
    wear += 0.22 * np.exp(-(gx ** 2 + (gz + 51.0) ** 2) / 155.0)
    blue = np.clip(0.10 + 0.82 * np.clip(wear, 0.0, 1.0) * (0.28 + 0.72 * clearance), 0.08, 0.94)

    rgb = np.stack([red, green, blue], axis=-1)
    return Image.fromarray(np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8), 'RGB')


def arena(root, name):
    # The simulator's (x, y) is the 3D view's (z, x) with z turned round, and the plan picture follows the 3D view.
    size = HALF * 2
    scale = 480 // size  # 4 px/m across 120 x 120 m -> 480 x 480 px
    style = BIOME_STYLE[name]
    sun = style['sun']
    sn = float(np.sqrt(sum(c * c for c in sun))) or 1.0
    sx, sy, sz = (c / sn for c in sun)
    boxes = [(b, -c, d, -a, h) for (a, b, c, d), h in zip(BOXES[name], HEIGHTS[name])]
    floor_rgb, wall_rgb, cover_rgb, rim_rgb, accent_rgb = style['floor'], style['wall'], style['cover'], style['rim'], style['accent']
    plan = Image.new('RGBA', (480, 480), (*floor_rgb, 255))
    draw = ImageDraw.Draw(plan)
    # Crisp 5 m minor + 10 m major blueprint grid (slightly brighter than floor so walkable RGB sum stays well above 200)
    minor_rgb = tuple(min(255, c + 8) for c in floor_rgb) + (255,)
    major_rgb = tuple(min(255, c + 16) for c in floor_rgb) + (255,)
    for g in range(-HALF + 5, HALF, 5):
        p = (g + HALF) * scale
        col = major_rgb if g % 10 == 0 else minor_rgb
        draw.line([(p, 12), (p, 468)], fill=col, width=1)
        draw.line([(12, p), (468, p)], fill=col, width=1)
    # Subtle biome-tinted site pads on the floorplan
    site_fill = tuple(min(255, int(floor_rgb[i] * 0.76 + accent_rgb[i] * 0.24 + 8)) for i in range(3)) + (255,)
    site_ring = tuple(min(255, int(accent_rgb[i] * 0.85 + 30)) for i in range(3)) + (255,)
    for sx_s, sy_s in SITES:
        px, py = (sy_s + HALF) * scale, (-sx_s + HALF) * scale
        draw.ellipse([px - 22, py - 22, px + 22, py + 22], fill=site_fill, outline=site_ring, width=2)
        draw.ellipse([px - 14, py - 14, px + 14, py + 14], outline=(*rim_rgb, 255), width=1)

    tops = np.zeros((size, size), dtype=np.uint8)
    arrays = defaultdict(list)

    def face(kind, vertices, normal, light=None, cut=0):
        offset = len(arrays[kind + 'Pos']) // 3
        arrays[kind + 'Pos'].extend(a for v in vertices for a in v)
        arrays[kind + 'Nor'].extend(normal * 4)
        arrays[kind + 'Idx'].extend(offset + i for i in (0, 1, 2, 0, 2, 3))
        if kind == 'wall':
            arrays['wallLight'].extend(light if light is not None else [.75, .9] * 4)
            arrays['wallCut'].extend([cut] * 4)

    face('floor', [(-HALF, 0, -HALF), (-HALF, 0, HALF), (HALF, 0, HALF), (HALF, 0, -HALF)], [0, 1, 0])
    # Draw low tactical cover first, then structural room walls, then tall perimeter & corner wings on the floorplan.
    for x, z, u, v, h in sorted(boxes, key=lambda b: b[4]):
        pbox = [(x + HALF) * scale, (z + HALF) * scale, (u + HALF) * scale, (v + HALF) * scale]
        if h <= 2.5:
            draw.rectangle(pbox, (*cover_rgb, 255), (*accent_rgb, 255), 2)
            if pbox[2] - pbox[0] >= 12 and pbox[3] - pbox[1] >= 12:
                draw.rectangle([pbox[0] + 4, pbox[1] + 4, pbox[2] - 4, pbox[3] - 4], outline=(*rim_rgb, 255), width=1)
        elif h < 4.0:
            draw.rectangle(pbox, (*wall_rgb, 255), (*rim_rgb, 255), 2)
        else:
            dark_edge = tuple(max(10, c - 8) for c in wall_rgb) + (255,)
            draw.rectangle(pbox, dark_edge, (*rim_rgb, 255), 2)
    for x, z, u, v, h in boxes:
        h_byte = int(round(h * 10))
        tops[HALF - v:HALF - z, HALF + x:HALF + u] = np.maximum(tops[HALF - v:HALF - z, HALF + x:HALF + u], h_byte)
        ring = [(x, h, z), (x, h, v), (u, h, v), (u, h, z)]
        is_cut = 1 if h > 2.5 else 0
        top_light = ([.92, .96] if is_cut else [.86, .92]) * 4
        face('wall', ring, [0, 1, 0], top_light, is_cut)
        for i, n in enumerate(([-1, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, -1])):
            a, b = ring[i], ring[(i + 1) % 4]
            ndotl = max(0.0, n[0] * sx + n[1] * sy + n[2] * sz)
            sun_top = round(0.45 + 0.50 * ndotl, 3)
            sun_bot = round(0.32 + 0.44 * ndotl, 3)
            sky_top = 0.94 if h >= 3.0 else 0.88
            sky_bot = 0.56 if h >= 3.0 else 0.64
            face('wall', [b, a, (a[0], 0, a[2]), (b[0], 0, b[2])], n,
                 [sun_top, sky_top, sun_top, sky_top, sun_bot, sky_bot, sun_bot, sky_bot], 0)
        face('rim', ring, [0, 1, 0])
    buffers, blob = {}, bytearray()
    for key, values in arrays.items():
        idx = key.endswith('Idx')
        buffers[key] = dict(off=len(blob), n=len(values), type='u' if idx else 'f')
        blob.extend(struct.pack('<' + str(len(values)) + ('I' if idx else 'f'), *values))
    save(root / f'{name}.mesh.json', dict(size=[size, size], table=-.1, sun=sun, buffers=buffers,
                                          tops=dict(rows=size, cols=size, cell=1, low=0, step=.1)))
    (root / f'{name}.mesh.bin').write_bytes(blob)
    (root / f'{name}.tops.bin').write_bytes(tops.tobytes())
    save(root / f'{name}.sites.json', [[y, -x] for x, y in SITES])
    plan.save(root / f'{name}.plan.png', optimize=True)
    _bake_light(name, boxes, sun).save(root / f'{name}.light.png', optimize=True)


def fixture(rng, game, n, att, defense, won, site, fast):
    """One stiff round with a fixed script, for tests and the benchmark. The season itself is played by exhibit.py."""
    players, tracks, snaps, events = {}, {}, [], []
    lane = (-18,18)[site]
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
    for info in TACTICS:
        arena(root, info['id'])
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
        season['maps'][name] = dict(cx=0,cy=0,size=[HALF*2,HALF*2],sites=SITES,spread=0,openings=middle)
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

    # Build the 10-arena tactical showcase index (3 season arenas + 7 standalone tactical arenas).
    tactic_rng = random.Random(SEED + 1000)
    rivals = [t for t in sorted(TEAMS) if t != season['home']]
    manifest_rows = []
    for idx, info in enumerate(TACTICS):
        name = info['id']
        if info['season']:
            pool = [row for row in season['rounds'] if row['map'] == name]
            def showcase_rank(row):
                end_t = max((k[0] for k in row['kills']), default=0)
                return (
                    season['home'] in (row['att'], row['def']),
                    row['n'] not in (1, 13),
                    row['how'] in ('bombExploded', 'bombDefused'),
                    len(row['kills']) >= 6,
                    50 <= end_t <= 88,
                    len(row['kills']),
                )
            pick = max(pool, key=showcase_rank)
            round_id = f"{pick['game']}_{pick['n']}"
        else:
            rival = rivals[idx % len(rivals)]
            att, defense = (season['home'], rival) if idx % 2 == 0 else (rival, season['home'])
            best_pair, best_score = None, None
            for attempt in range(6):
                cand_r, cand_tracks = play(tactic_rng, f'tactic_{name}', 7 + (attempt % 4), att, defense, name, ('full', 'full'))
                kills = sum(1 for e in cand_r['events'] if e['kind'] == 'kill')
                casts = sum(1 for e in cand_r['events'] if e['kind'] == 'ability')
                has_op = any('operator' in p['items'] for p in cand_r['players'].values())
                planted = cand_r['win']['type'] in ('bombExploded', 'bombDefused')
                score = (planted, has_op, casts >= 3, kills >= 5, 45 <= cand_r['win']['t'] <= 88, kills, casts)
                if best_score is None or score > best_score:
                    best_pair, best_score = (cand_r, cand_tracks), score
            r_tac, tracks_tac = best_pair
            date_tac = str(calendar(2026, 3, 1) + timedelta(days=idx))
            data_tac, _ = replay(r_tac, tracks_tac, odds, season, date_tac)
            round_id = f'tactic_{name}'
            save(root / 'rounds' / f'{round_id}.json', data_tac)
        manifest_rows.append(dict(id=name, name=info['name'], theme=info['theme'], tagline=info['tagline'],
                                  archetype=info['archetype'], round=round_id, season=info['season']))
    save(root / 'tactics.json', manifest_rows)


if __name__ == '__main__':
    generate()
