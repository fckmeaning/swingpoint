"""Plays out one invented round: ten people move, meet, trade, plant, rotate, retake and defuse against the clock.

Nothing decides the winner beforehand. Teams differ by a few habits and strengths (STYLE), and the round follows from them.
Positions are feed metres: attackers start near x = -35, plant areas are at x = 16, y = -18 and 18.
Usage: python exhibit.py   refits the demo odds on rounds of the whole league and prints how well they hold.
"""
import random
from math import exp, hypot, log

HALF = 60
SITES = [[24, -32], [24, 32]]
AGENTS = ['jett', 'omen', 'sova', 'sage', 'cypher']
NAMES = 'Flint Fuse Pyre Glow Ash Reef Foam Surf Wave Pearl Wing Gale Beam Loft Draft Pine Fern Moss Leaf Oak Dawn Beamlet Dusk Luna Nova Axis Flux Comet Ring Zenith'.split()
CLOSE, SEEN = 7, 28  # metres
EAGER, HOLD, STAY = 0, -.2, -.05  # readiness to plant, and what holding an area is worth before and after the plant
FUSE, DEFUSE, PLANT, LIMIT, SPEED = 45, 7, 4, 100, 5.4
EDGE = [(-60, -60, 60, -57), (-60, 57, 60, 60), (-60, -57, -57, 57), (57, -57, 60, 57)]
# Walls and cover as x0, y0, x1, y1 across a 120 x 120 m VALORANT-scale blueprint. Every lane keeps a doorway to its plant area.
BOXES = dict(
    relay=EDGE + [
        (-57, -57, -38, -42), (-57, 42, -38, 57), (42, -57, 57, -45), (42, 45, 57, 57),
        (-12, -57, -2, -42), (-12, 42, -2, 57), (-14, -22, 6, -15), (-14, 15, 6, 22),
        (-6, -5, 6, 5), (24, -20, 38, -14), (24, 14, 38, 20),
        (-35, -30, -30, -24), (-35, 24, -30, 30), (-18, -38, -14, -33), (-18, 33, -14, 38),
        (14, -48, 20, -44), (14, 44, 20, 48), (16, -24, 20, -20), (16, 20, 20, 24),
        (34, -49, 39, -44), (34, 44, 39, 49), (38, -4, 42, 4),
    ],
    quarry=EDGE + [
        (-57, -57, -34, -44), (-57, 38, -40, 57), (36, -57, 57, -45), (44, 44, 57, 57),
        (-12, -18, 8, 2), (-14, 14, 10, 21), (-12, -57, 4, -43), (26, -21, 41, -13),
        (-8, 44, 12, 57), (28, 12, 42, 21), (-42, -18, -32, 4),
        (-29, 25, -24, 32), (-16, -34, -12, -29), (14, -24, 19, -20), (16, 44, 24, 48),
        (35, -49, 41, -43), (36, 44, 41, 49), (16, 20, 20, 24), (39, -5, 43, 5),
    ],
    spire=EDGE + [
        (-57, -57, -40, -40), (-57, 40, -40, 57), (42, -57, 57, -44), (42, 44, 57, 57),
        (-16, -22, 8, -14), (-16, 14, 8, 22), (-10, -57, 2, -43), (-10, 43, 2, 57),
        (26, -21, 41, -14), (26, 14, 41, 21),
        (-37, -30, -31, -24), (-37, 24, -31, 30), (-37, -4, -31, 4),
        (-8, -3, -3, 3), (12, -4, 17, 4), (15, -49, 21, -44), (15, 44, 21, 49),
        (35, -48, 40, -43), (35, 43, 40, 48), (16, -24, 20, -20), (16, 20, 20, 24),
    ],
    vault=EDGE + [
        (-57, -57, -36, -42), (-57, 42, -36, 57), (40, -57, 57, -44), (40, 44, 57, 57),
        (-16, -57, -9, -42), (-16, -22, -9, -10), (-16, 10, -9, 22), (-16, 42, -9, 57),
        (6, -21, 12, -10), (6, 10, 12, 21), (26, -21, 41, -13), (26, 13, 41, 21),
        (-38, -24, -32, -12), (-38, 12, -32, 24),
        (-3, -4, 2, 4), (14, -24, 18, -20), (14, 20, 18, 24), (14, -50, 22, -45),
        (14, 45, 22, 50), (34, -49, 39, -44), (34, 44, 39, 49), (-44, -4, -39, 4),
    ],
    harbor=EDGE + [
        (-57, -57, -39, -45), (-57, 45, -39, 57), (42, -57, 57, -45), (42, 45, 57, 57),
        (-20, -13, 2, -7), (6, 7, 28, 13), (-18, -57, 0, -45), (-18, 45, 0, 57),
        (14, -57, 30, -47), (14, 47, 30, 57), (28, -21, 42, -14), (28, 14, 42, 21),
        (-44, -38, -32, -33), (-44, 33, -32, 38), (-42, -14, -32, -9), (-42, 9, -32, 14),
        (-16, -24, -6, -20), (-16, 20, -6, 24), (-4, -2, 3, 3),
        (14, -24, 21, -20), (14, 20, 21, 24), (35, -48, 40, -43), (35, 43, 40, 48),
    ],
    foundry=EDGE + [
        (-57, -57, -38, -43), (-57, 43, -38, 57), (41, -57, 57, -45), (41, 45, 57, 57),
        (-14, -20, -4, -7), (-14, 7, -4, 20), (4, -20, 14, -7), (4, 7, 14, 20),
        (-20, -57, -12, -43), (10, -57, 18, -44), (-20, 43, -12, 57), (10, 44, 18, 57),
        (28, -21, 41, -13), (28, 13, 41, 21),
        (-38, -36, -32, -29), (-38, 29, -32, 36), (-36, -12, -30, -5), (-36, 5, -30, 12),
        (15, -24, 20, -20), (15, 20, 20, 24), (34, -49, 40, -43), (34, 43, 40, 49),
        (24, -49, 29, -44), (24, 44, 29, 49),
    ],
    bastion=EDGE + [
        (-57, -57, -38, -46), (-57, 38, -36, 57), (42, -57, 57, -47), (38, 43, 57, 57),
        (-14, -17, 2, -6), (-14, 7, -4, 19), (10, -14, 18, -4),
        (28, -57, 42, -46), (26, -21, 41, -14), (-12, 43, 14, 57), (2, 12, 16, 21),
        (27, 13, 42, 22), (-40, -24, -32, -12),
        (-38, 14, -31, 24), (-30, -44, -24, -37), (-6, -48, 6, -42), (14, -24, 19, -20),
        (18, -48, 24, -43), (19, 43, 27, 48), (34, 44, 38, 49), (38, -4, 43, 5),
    ],
    viaduct=EDGE + [
        (-57, -57, -40, -43), (-57, 43, -40, 57), (41, -57, 57, -44), (41, 44, 57, 57),
        (-40, -21, -28, -14), (-16, -21, 10, -14), (26, -21, 42, -14),
        (-40, 14, -28, 21), (-16, 14, 10, 21), (26, 14, 42, 21),
        (-12, -57, 2, -45), (-12, 45, 2, 57),
        (-16, -3, -4, 3), (12, -3, 24, 3), (-38, -41, -32, -35), (-38, 35, -32, 41),
        (-10, -42, -4, -36), (-10, 36, -4, 42), (16, -48, 22, -43), (16, 43, 22, 48),
        (34, -48, 39, -43), (34, 43, 39, 48), (18, -21, 22, -17), (18, 17, 22, 21),
    ],
    archive=EDGE + [
        (-57, -57, -38, -43), (-57, 43, -38, 57), (42, -57, 57, -45), (42, 45, 57, 57),
        (-32, -57, -25, -42), (-32, 42, -25, 57), (-4, -57, 4, -43), (-4, 43, 4, 57),
        (-16, -16, -8, -2), (-2, 2, 6, 16), (10, -16, 18, -4),
        (27, -21, 42, -13), (27, 13, 42, 21),
        (-43, -22, -37, -12), (-43, 12, -37, 22), (-16, -24, -10, -19), (-16, 19, -10, 24),
        (14, -24, 19, -20), (14, 20, 19, 24), (24, -49, 31, -44), (24, 44, 31, 49),
        (37, -48, 41, -43), (37, 43, 41, 48),
    ],
    outpost=EDGE + [
        (-57, -57, -38, -43), (-57, 43, -38, 57), (41, -57, 57, -44), (41, 44, 57, 57),
        (-9, -9, 9, 9), (-14, -4, -9, 4), (9, -4, 14, 4),
        (-20, -57, -6, -44), (-20, 44, -6, 57), (26, -21, 41, -13), (26, 13, 41, 21),
        (-40, -24, -32, -15), (-40, 15, -32, 24),
        (-19, -23, -12, -17), (-19, 17, -12, 23), (4, -48, 12, -43), (4, 43, 12, 48),
        (16, -24, 21, -20), (16, 20, 21, 24), (33, -49, 39, -43), (33, 43, 39, 49),
        (-34, -40, -28, -34), (-34, 34, -28, 40),
    ],
)
# Architectural heights (metres) parallel to BOXES: 4.5 m outer perimeter & corner wings, 3.4 m room walls, 1.5-2.2 m tactical cover.
HEIGHTS = dict(
    relay=[4.5]*8 + [3.4]*7 + [2.0, 2.0, 1.8, 1.8, 2.2, 2.2, 1.6, 1.6, 2.1, 2.1, 1.8],
    quarry=[4.5]*8 + [3.4]*7 + [2.0, 1.7, 1.6, 2.2, 2.1, 1.9, 1.7, 2.0],
    spire=[4.5]*8 + [3.4]*6 + [2.2, 2.2, 2.0, 1.8, 1.7, 2.1, 2.1, 2.2, 2.2, 1.6, 1.6],
    vault=[4.5]*8 + [3.4]*10 + [1.6, 1.6, 1.6, 2.2, 2.2, 2.1, 2.1, 2.0],
    harbor=[4.5]*8 + [3.4]*8 + [2.2, 2.2, 1.8, 1.8, 1.7, 1.7, 1.6, 1.8, 1.8, 2.2, 2.2],
    foundry=[4.5]*8 + [3.4]*10 + [2.2, 2.2, 1.8, 1.8, 1.6, 1.6, 2.0, 2.0, 1.7, 1.7],
    bastion=[4.5]*8 + [3.4]*9 + [2.1, 1.8, 2.2, 1.9, 1.8, 1.7, 2.1, 2.0],
    viaduct=[4.5]*8 + [3.4]*8 + [1.5, 1.5, 2.2, 2.2, 2.0, 2.0, 1.6, 1.6, 2.2, 2.2, 1.7, 1.7],
    archive=[4.5]*8 + [3.4]*9 + [2.1, 2.1, 2.0, 2.0, 1.7, 1.7, 2.2, 2.2, 1.6, 1.6],
    outpost=[4.5]*8 + [3.4, 1.6, 1.6] + [3.4]*6 + [2.1, 2.1, 2.2, 2.2, 1.6, 1.6, 2.1, 2.1, 1.8, 1.8],
)
# Free rows behind and in front of the areas, where players can cross between the lanes, and the middle watch post.
CROSS = dict(
    relay=(49, -24, (49, 0)),
    quarry=(48, -22, (48, 0)),
    spire=(50, -25, (50, 0)),
    vault=(49, -23, (49, 0)),
    harbor=(49, -26, (49, 0)),
    foundry=(49, -24, (49, 0)),
    bastion=(49, -22, (49, 0)),
    viaduct=(48, -23, (48, 0)),
    archive=(50, -22, (50, 0)),
    outpost=(49, -25, (49, 0)),
)
ANCHORS = [(37, 28), (33, 39), (22, 41), (29, 30), (41, 34)]  # beside a plant area, mirrored for the other one
HOLDS = [(14, 27), (17, 40), (26, 42), (11, 34), (21, 26)]    # attackers after the plant
FAR_HOLDS = [(0, 29), (-5, 36), (5, 41), (-8, 31), (1, 38)]   # the same from range
PRICE = dict(classic=0, ghost=500, sheriff=800, spectre=1600, bulldog=2050, phantom=2900, vandal=2900, operator=4700)

# area: how often the attack goes to plant area 1. fast, late: early or very late contact. group: walks out as one group, else spread over the map.
# lurk: someone stays away from the group. pick: the first fight is away from the main group. deep: holds the spike from range. light: few go in for the plant.
# solo: the first defender retakes before the rest arrive. splits: how the defence spreads (area 1, area 2; the rest watch the middle).
# dry: first fights without an ability (attack, defence). sniper: chance to buy the Operator on a full buy. edge: extra strength in a situation, in log odds per duel.
NEUTRAL = dict(area=.5, fast=.4, late=.07, lurk=.4, group=.42, pick=.2, deep=.22, light=.2, solo=.25,
               splits=[(2, 2, .46), (3, 2, .15), (2, 3, .15), (2, 1, .1), (1, 2, .1), (5, 0, .02), (0, 5, .02)], dry=(.24, .28), sniper=(.3, .55), edge={})
STYLE = {
    '79': dict(NEUTRAL, pair=1, area=.62, fast=.46, group=.5, solo=.15, edge=dict(all=.04, retake=.15, after_plant=-.12)),
    '80': dict(NEUTRAL, area=.4, fast=.28, late=.17, group=.3, lurk=.5, sniper=(.36, .72), edge=dict(all=.02, pistol=.25)),
    '81': dict(NEUTRAL, fast=.48, dry=(.52, .4), solo=.36, edge=dict(retake=-.15)),
    '82': dict(NEUTRAL, pair=1, area=.45, fast=.36, splits=[(1, 4, .34), (2, 2, .34), (1, 3, .14), (3, 2, .1), (0, 5, .08)], deep=.42, edge=dict(down_att=.45, down_def=-.35)),
    '83': dict(NEUTRAL, area=.57, group=.68, lurk=.2, light=.1, edge=dict(all=.05, clutch=.55, eco=-.2)),
    '84': dict(NEUTRAL, pair=1, area=.38, pick=.3, fast=.42, edge=dict(all=.1, first_def=.45, up_def=-1.0)),
}

class Ground:
    """Walking and seeing between the boxes of one arena: straight if possible, else round their corners."""
    GAP = .6

    def __init__(self, name):
        self.boxes = BOXES[name]
        g = self.GAP + .05
        self.nodes = [q for a, b, c, d in self.boxes[4:] for q in ((a - g, b - g), (a - g, d + g), (c + g, b - g), (c + g, d + g)) if self.free(q)]
        n = len(self.nodes)
        far = [[hypot(a[0] - b[0], a[1] - b[1]) if self.clear(a, b) else 1e9 for b in self.nodes] for a in self.nodes]
        step = [[j for j in range(n)] for _ in range(n)]
        for k in range(n):
            for i in range(n):
                if far[i][k] < 1e9:
                    for j in range(n):
                        if far[i][k] + far[k][j] < far[i][j] - 1e-9:
                            far[i][j], step[i][j] = far[i][k] + far[k][j], step[i][k]
        self.far, self.step = far, step

    def free(self, q, gap=None):
        g = self.GAP if gap is None else gap
        return not any(a - g < q[0] < c + g and b - g < q[1] < d + g for a, b, c, d in self.boxes)

    def clear(self, p, q, gap=None):
        g = self.GAP if gap is None else gap
        px, py = p[0], p[1]
        qx, qy = q[0], q[1]
        dx, dy = qx - px, qy - py
        minx, maxx = (px, qx) if px < qx else (qx, px)
        miny, maxy = (py, qy) if py < qy else (qy, py)
        adx, ady = abs(dx), abs(dy)
        invx = 1.0 / dx if adx >= 1e-9 else 0.0
        invy = 1.0 / dy if ady >= 1e-9 else 0.0
        for a, b, c, d in self.boxes:
            u0, w0 = a - g, c + g
            if w0 <= minx or u0 >= maxx:
                continue
            u1, w1 = b - g, d + g
            if w1 <= miny or u1 >= maxy:
                continue
            lo, hi = 0.0, 1.0
            if adx < 1e-9:
                if not (u0 < px < w0):
                    continue
            else:
                x0, x1 = (u0 - px) * invx, (w0 - px) * invx
                if x0 > x1:
                    x0, x1 = x1, x0
                if x0 > lo:
                    lo = x0
                if x1 < hi:
                    hi = x1
                if hi - lo <= 1e-6:
                    continue
            if ady < 1e-9:
                if not (u1 < py < w1):
                    continue
            else:
                y0, y1 = (u1 - py) * invy, (w1 - py) * invy
                if y0 > y1:
                    y0, y1 = y1, y0
                if y0 > lo:
                    lo = y0
                if y1 < hi:
                    hi = y1
            if hi - lo > 1e-6:
                return False
        return True

    def snap(self, q):
        """The nearest place to stand."""
        if self.free(q):
            return q
        for r in range(1, 40):
            ring = [(q[0] + .4 * r * x, q[1] + .4 * r * y) for x, y in ((1, 0), (-1, 0), (0, 1), (0, -1), (.7, .7), (.7, -.7), (-.7, .7), (-.7, -.7))]
            good = [v for v in ring if self.free(v)]
            if good:
                return good[0]
        raise ValueError(q)

    def path(self, p, q):
        """Corners to pass on the way, the end included."""
        if self.clear(p, q):
            return [q]
        near = lambda o: [(i, hypot(v[0] - o[0], v[1] - o[1])) for i, v in enumerate(self.nodes) if self.clear(o, v)]
        ways = [(a + self.far[i][j] + b, i, j) for i, a in near(p) for j, b in near(q)]
        if not ways:
            return [q]
        _, i, j = min(ways)
        out = [self.nodes[i]]
        while i != j:
            i = self.step[i][j]
            out.append(self.nodes[i])
        return out + [q]


_ground = {}


def ground(name):
    return _ground.setdefault(name, None) or _ground.update({name: Ground(name)}) or _ground[name]


class Odds:
    """The demo's own rule, fitted by fit() to rounds of the whole league. It knows people, kit, spike, defuse and clock, not who plays."""
    kind = 'Demo rule'
    BEFORE, AFTER, TAP = (0.154, 2.852, 0.547), (0.746, 2.273, 0.424), 0.53

    # correction for an exact player count, as '4v5' before and '4x5' after the plant
    CELL = {'1v1': 0.02, '1v2': 0.51, '1v3': 0.64, '1v4': 0.53, '1v5': 0.62, '1x1': -0.49, '1x2': -0.25, '1x3': 0.1, '1x4': 0.2, '1x5': 0.38, '2v1': -0.53, '2v2': -0.3, '2v3': 0.1, '2v4': 0.13, '2v5': 0.15, '2x1': -0.77, '2x2': -0.45, '2x3': -0.02, '2x4': 0.14, '2x5': 0.15, '3v1': -0.8, '3v2': -0.44, '3v3': -0.32, '3v4': -0.15, '3v5': -0.08, '3x1': -0.87, '3x2': -0.36, '3x3': -0.13, '3x4': 0.0, '3x5': 0.0, '4v1': -0.0, '4v2': -0.18, '4v3': -0.32, '4v4': -0.11, '4v5': 0.09, '4x1': -0.11, '4x2': -0.06, '4x3': -0.11, '4x4': 0.03, '4x5': 0.12, '5v1': -0.47, '5v2': 0.25, '5v3': 0.36, '5v4': 0.21, '5x1': -0.39, '5x2': 0.22, '5x3': 0.17, '5x4': 0.08, '5x5': -0.14}

    @staticmethod
    def shape(s):
        a, d = s['att'], s['def']
        kit = (s['att_load'] / max(1, a) - s['def_load'] / max(1, d)) / 1000 if a and d else 0
        return log((a + .3) / (d + .3)), max(-4., min(4., kit))

    def base(self, s):
        c, k, m = self.BEFORE if s['plant'] is None else self.AFTER
        g, kit = self.shape(s)
        return c + k * g + m * kit + self.CELL.get(f"{s['att']}{'v' if s['plant'] is None else 'x'}{s['def']}", 0)

    @staticmethod
    def need(s):
        return DEFUSE / 2 if s.get('half') else DEFUSE

    def one(self, s):
        if 'final' in s:
            return float(s['final'])
        if not s['def']:
            return 1.
        t, plant = s['t'], s['plant']
        if plant is None:
            if not s['att']:
                return 0.
            # A plant takes four seconds, and the walk to the area comes first.
            return 1 / (1 + exp(-self.base(s))) * max(0., min(1., (LIMIT - PLANT - t) / 22)) ** .6
        left, start = plant + FUSE - t, s.get('defuse')
        if start is not None:  # someone is on the spike: only a kill can stop it, unless they began too late
            rest = max(0., self.need(s) - (t - start))
            if rest > left + .1:
                return 1.
            # The attackers' chance is what it was before, but never above TAP, and it runs out with the defuse.
            return min(self.TAP, self.one(dict(s, t=start, defuse=None))) * rest / self.need(s) if s['att'] else 0.
        need = self.need(s)
        if not s['att']:  # only the walk to the spike is in the way
            return max(0., min(1., (need + 5 - left) / 5)) ** 1.5
        p = 1 / (1 + exp(-self.base(s)))
        return p + (1 - p) * max(0., min(1., (need + 17 - left) / 17)) ** 2  # certain once no defuse fits

    def many(self, states, elo=0):
        return [min(1., max(0., self.one(s))) if s['t'] or 'final' in s else self.one(s) for s in states]


def buy(rng, style, side, money):
    """What five players bring: pistol, save, half or full."""
    if money == 'pistol':
        guns = [rng.choice(['classic', 'ghost', 'ghost', 'sheriff']) for _ in range(5)]
    elif money == 'eco':
        guns = [rng.choice(['classic', 'ghost', 'sheriff', 'sheriff']) for _ in range(5)]
    elif money == 'half':
        guns = [rng.choice(['spectre', 'bulldog', 'sheriff', 'spectre']) for _ in range(5)]
    else:
        guns = [rng.choice(['vandal', 'vandal', 'phantom']) for _ in range(5)]
        if rng.random() < style['sniper'][side]:
            guns[0 if rng.random() < .8 else 4] = 'operator'
    armor = dict(pistol=25, eco=0, half=25, full=50)[money]
    extra = dict(pistol=300, eco=200, half=600, full=1000)[money]
    return [(g, armor if money != 'pistol' or g != 'sheriff' else 0, PRICE[g] + extra) for g in guns]


class Round:
    def __init__(self, rng, att, defense, arena, money, styles=STYLE):
        self.rng, self.teams, self.arena = rng, (att, defense), arena
        self.style = [styles.get(t, NEUTRAL) for t in self.teams]
        self.money, self.land = money, ground(arena)
        self.players, self.way, self.dead, self.events = {}, {}, {}, []
        for side, team in enumerate(self.teams):
            for i, (gun, armor, load) in enumerate(buy(rng, self.style[side], side, money[side])):
                self.players[team + str(i)] = dict(team=team, name=NAMES[(int(team) - 79) * 5 + i], agent=AGENTS[i], items=[gun], armor=armor, loadout=load)
        self.A, self.D = ([t + str(i) for i in range(5)] for t in self.teams)
        self.now = dict(t=0, plant=None)
        for s, ids in (('att', self.A), ('def', self.D)):
            self.now.update({s: 5, s + '_hp': sum(100 + self.players[p]['armor'] for p in ids), s + '_load': sum(self.players[p]['loadout'] for p in ids)})
        self.start = dict(self.now)

    # ----- movement -----
    def at(self, p, t):
        w = self.way[p]
        for a, b in zip(w, w[1:]):
            if a[0] <= t <= b[0]:
                u = (t - a[0]) / (b[0] - a[0]) if b[0] > a[0] else 1
                return a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u
        return w[-1][1:] if t > w[-1][0] else w[0][1:]

    def go(self, p, t, points, speed=SPEED, face=0):
        """Walk through the points from time t on. The last half metre is towards the enemy, so nobody waits with their back to them."""
        here = self.at(p, t)
        self.way[p] = [q for q in self.way[p] if q[0] < t] + [(t, *here)]
        route = []
        for q in map(self.land.snap, points):
            route += self.land.path(route[-1] if route else here, q)
        if face:
            x, y = route[-1]
            turn = (x - .6 * face, y)
            if self.land.clear(route[-2] if len(route) > 1 else here, turn, .5) and self.land.free(turn):
                route.insert(-1, turn)
        for q in route:
            far = hypot(q[0] - here[0], q[1] - here[1])
            if far < .05:
                continue
            t, here = t + max(.12, far / speed), q
            self.way[p].append((t, *q))
        return t

    def free(self, p):
        return self.way[p][-1][0]

    def spot(self, places, site, i, loose=1.0):
        x, y = places[i % len(places)]
        j = lambda: self.rng.uniform(-loose, loose)
        return x + j(), min(43.0, max(21.0, y + j())) * (1 if site else -1)

    # ----- events -----
    def event(self, t, kind, actor=None, target=None, **extra):
        t = round(max(t, self.events[-1]['t'] + .1 if self.events else 0), 1)
        before = dict(self.now, t=t)
        after = dict(before)
        for key, p in (('apos', actor), ('bpos', target)):
            if p:
                x, y = self.at(p, t)
                extra[key] = [100 * x, 100 * y]
        if kind == 'kill':
            s = 'att' if target in self.A else 'def'
            v = self.players[target]
            after[s] -= 1
            after[s + '_hp'] -= 100 + v['armor']
            after[s + '_load'] -= v['loadout']
            extra['weapon'] = self.players[actor]['items'][0]
            self.dead[target] = t
            (self.A if s == 'att' else self.D).remove(target)
            if after.get('defuse') is not None and target == self.fixer:
                after['half'] = bool(after.get('half')) or t - after['defuse'] >= DEFUSE / 2
                after['defuse'] = None
        elif kind == 'plant':
            after['plant'], self.spike = t, self.at(actor, t)
        elif kind == 'defuse_start':
            after['defuse'], self.fixer = t, actor
        self.now = after
        self.events.append(dict(id=len(self.events), t=t, kind=kind, actor=actor, target=target, before=before, after=after, **extra))
        return t

    def cast(self, t, p, ability, ahead, rng=None):
        side = 1 if p in self.A else -1
        x, y = self.at(p, t)
        self.event(t, 'ability', p, ability=ability)
        e = self.events[-1]
        aim = (rng or self.rng).uniform(-.12, .12)
        e.update(quality='ok', cast=[*e['apos'], 0], view=[side, aim, 0], land=[max(-54, min(53, x + side * ahead)), max(-46, min(46, y + aim * ahead))])

    # ----- fights -----
    def strength(self, side):
        """Log odds this side brings to the next duel, from its habits."""
        edge, now = self.style[side]['edge'], self.now
        mine, theirs = (now['att'], now['def'])[::1 if side == 0 else -1]
        s = 'def' if side else 'att'
        v = edge.get('all', 0)
        if self.money[side] in ('pistol', 'eco'):
            v += edge.get(self.money[side], 0)
        if mine == theirs == 5:
            v += edge.get('first_' + s, 0)
        elif now['plant'] is None:
            v += edge.get(('up_' if mine > theirs else 'down_') + s, 0) if mine != theirs else 0
        if mine > theirs and now['plant'] is not None:
            v += edge.get('up_' + s, 0)
        if now['plant'] is not None:
            v += edge.get('retake' if side else 'after_plant', 0)
        return v + (edge.get('clutch', 0) if mine == 1 else 0)

    def pick(self, ids, first=False):
        weight = [(3.2 if first else 1.3 if i[-1] == '2' else 1.5) if i[-1] == '0' else 1.7 if first and i[-1] == '2' else .75 if first and i[-1] == '4' else 1 for i in ids]
        return self.rng.choices(ids, weight)[0]

    def ready_at(self, t):
        return max(self.events[-1]['t'] + .1 if self.events else 0, t - 1.2)

    def meet(self, t, attackers, defenders, first):
        """Who fights and where: people who can see each other after a step or two."""
        last = self.ready_at(t)
        def reach(p):
            x, y = self.at(p, last)
            ways = [(x, y)] + [(x + r * c, y + r * s) for r in (2.0, 4.0, 6.0) for c, s in ((1, 0), (-1, 0), (0, 1), (0, -1), (.7, .7), (.7, -.7), (-.7, .7), (-.7, -.7))]
            return [q for q in ways if self.land.free(q, .5) and self.land.clear((x, y), q, .5)] or [(x, y)]
        for _ in range(20):
            a, d = self.pick(attackers, first), self.pick(defenders, first)
            A, D = reach(a), reach(d)
            near = sorted((hypot(p[0] - A[0][0], p[1] - A[0][1]) + hypot(q[0] - D[0][0], q[1] - D[0][1]), p, q) for p in A for q in D)
            for _, p, q in near:
                if self.land.clear(p, q, .1):
                    return a, d, {a: p, d: q}
        self.odd = True  # nobody can see anybody: play the round again
        return a, d, {a: A[0], d: D[0]}

    def duel(self, t, attackers, defenders, first=False, bonus=0.):
        a, d, stand = self.meet(t, attackers, defenders, first)
        gun = lambda p: dict(classic=-.75, ghost=-.6, sheriff=-.35, spectre=-.15, bulldog=-.05, operator=.35).get(self.players[p]['items'][0], .1) + self.players[p]['armor'] / 250
        z = gun(a) - gun(d) + self.strength(0) - self.strength(1) + bonus + (HOLD if self.now['plant'] is None else STAY)
        won = self.rng.random() < 1 / (1 + exp(-z))
        shooter, victim = (a, d) if won else (d, a)
        begin = self.ready_at(t)
        for p in (a, d):  # both step out into view just before the shots, at a pace people can run
            here, to = self.at(p, begin), stand[p]
            far = hypot(here[0] - to[0], here[1] - to[1])
            if far > .1:
                t = max(t, self.go(p, begin, [to], max(2.2, min(6.4, far / max(.1, t - begin - .1)))))
        mates = [p for p in (self.A if won else self.D) if p != shooter]
        help_ = [self.rng.choice(mates)] if mates and self.rng.random() < .34 else []
        t = self.event(t, 'kill', shooter, victim, **(dict(assists=help_) if help_ else {}))
        return t, shooter, victim

    # ----- the round -----
    def play(self):
        rng, (sa, sd) = self.rng, self.style
        self.odd = False  # something nobody would do
        back, cross, middle = CROSS[self.arena]
        site = int(rng.random() >= sa['area'])
        sign = 1 if site else -1
        roll = rng.random()
        pace = 'late' if roll < sa['late'] else 'fast' if roll < sa['late'] + sa['fast'] else 'slow'
        contact = dict(fast=rng.triangular(16, 27, 22), slow=rng.triangular(27, 44, 33), late=rng.uniform(47, 62))[pace]
        lurkers = set() if rng.random() > sa['lurk'] else set(rng.sample(self.A[1:], 1 + (rng.random() < .35)))
        tight = rng.random() < sa['group'] + (.2 if pace == 'fast' else 0)
        lanes = {p: -sign if p in lurkers else sign for p in self.A}
        movers = []
        if not tight:  # hold the whole map first, then come together
            movers = [p for p in self.A if p not in lurkers][2:]
            for p, lane in zip(movers, rng.choice([(0, -sign), (0, 0), (-sign, 0), (-sign, -sign)])):
                lanes[p] = lane
            movers = [p for p in movers if lanes[p] != sign]
        deep, light = rng.random() < sa['deep'], rng.random() < sa['light']
        self.holds = FAR_HOLDS if deep else HOLDS

        # attackers walk out of the start, spread over the lane and wait outside the area
        for i, p in enumerate(self.A):
            x, y = -51 + rng.uniform(-2.0, 2.0), 4.0 * (i - 2) + rng.uniform(-1.0, 1.0)
            self.way[p] = [(0, x, y)]
            lane = lanes[p]
            slot = (33.5 + (i - 2) * (1.5 if tight else 2.8) + rng.uniform(-.8, .8)) * lane if lane else rng.uniform(-3.5, 3.5)
            wait = -20 if not lane else -14 if lane != sign else (-11 if pace == 'fast' else -15) - (0 if tight else [0, 3, 2, 10, 8][i])
            t = self.go(p, rng.uniform(.2, 1.4), [(-46, slot * .8), (-36, slot), (wait + rng.uniform(-1.5, 1.5), slot)], face=1)
            edge = [(10, 35), (4, 27), (6, 40), (0, 33), (-4, 28)][i]
            if p in movers:
                walk = self.land.path(self.at(p, t), self.land.snap((-20, 32 * sign)))
                far = sum(hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip([self.at(p, t)] + walk, walk)) + 24
                self.go(p, max(t + .2, contact - far / SPEED + rng.uniform(-1, 3)), [walk[-1], (edge[0] + rng.uniform(-1.2, 1.2), (edge[1] + rng.uniform(-1.0, 1.0)) * sign)], face=1)
            elif p not in lurkers:
                leave = max(t + .2, contact - (hypot(edge[0] - wait, 4) / SPEED + rng.uniform(.3, 1.6)))
                self.go(p, leave, [(edge[0] + rng.uniform(-1.2, 1.2), (edge[1] + rng.uniform(-1.0, 1.0)) * sign)], face=1)

        # defenders take their usual spread
        one, two = rng.choices([s[:2] for s in sd['splits']], [s[2] for s in sd['splits']])[0]
        order = self.D[:]
        rng.shuffle(order)
        order.sort(key=lambda p: 'operator' not in self.players[p]['items'])  # the sniper anchors first
        post = {}
        busy = [0, 0]
        turns = [0] * one + [1] * two
        rng.shuffle(turns)
        for i, p in enumerate(self.D):
            self.way[p] = [(0, 52.5 + rng.uniform(-.8, .8), 3.0 * (i - 2))]
        for p in order:
            s = turns.pop() if turns else None
            post[p] = s
            if s is not None and one * two == 0:
                busy[s] %= 4
            if s is None:
                y = rng.uniform(-4.5, 4.5)
                route = [(middle[0], y)] if back > 44 else [(51, 16 * (1 if y > 0 else -1)), (middle[0], 16 * (1 if y > 0 else -1)), (middle[0], y)]
            else:
                k = 4 if 'operator' in self.players[p]['items'] else busy[s]
                busy[s] += k != 4
                q = self.spot(ANCHORS, s, k)
                route = [(50, q[1] * .84), q]
            self.go(p, rng.uniform(.2, 1), route, face=-1)

        # abilities before contact, from the places each team likes
        dry_a, dry_d = rng.random() < sa['dry'][0], rng.random() < sd['dry'][1]
        plan = []
        gap = lambda dry: rng.uniform(8.6, 11) if dry else rng.uniform(1.5, 5)
        main = [p for p in self.A if p not in lurkers]
        for p, ability, odds, ahead in ((self.A[2], 'recon-bolt', .62, 32), (self.A[1], 'dark-cover', .7, 26), (self.A[1], 'paranoia', .22, 28), (self.A[0], 'cloudburst', .2, 18)):
            if p in main and rng.random() < odds:
                plan.append((contact - gap(dry_a), p, ability, ahead))
        for p, ability, odds, ahead in ((self.D[3], 'slow-orb', .62, 22), (self.D[2], 'recon-bolt', .6, 32), (self.D[1], 'dark-cover', .55, 22)):
            if post[p] != 1 - site and rng.random() < odds:
                plan.append((contact - gap(dry_d), p, ability, ahead))
        # Every team has a scouting cast it likes to repeat early, from the usual waiting spot.
        early = rng.uniform(15.2, 18.2)
        if early < contact - 2 and self.A[2] not in lurkers and rng.random() < .6:
            plan = [x for x in plan if x[1] != self.A[2]] + [(early, self.A[2], 'recon-bolt', 32)]
        if post[self.D[4]] is not None and rng.random() < .7:
            plan.append((rng.uniform(11.2, 12.8), self.D[4], 'trapwire', 7))
        if not dry_a and not any(p in self.A for _, p, *_ in plan):
            plan.append((contact - gap(False), main[-1 if main[-1] != self.A[0] else 0], {'0': 'cloudburst', '1': 'dark-cover', '2': 'recon-bolt', '3': 'slow-orb', '4': 'cyber-cage'}[main[-1][-1]], 24))
        # Some teams have a set opener: the scouting cast, then a smoke from the next spot seconds later.
        own, mine = random.Random(f'{self.teams}{contact}'), []
        if contact > 18.5 and self.A[1] in main and self.A[2] in main and own.random() < sa.get('pair', 0):
            scout = early if any(t == early for t, *_ in plan) else own.uniform(15.2, 17.6)
            if scout != early:
                mine.append((scout, self.A[2], 'recon-bolt', 32))
            mine.append((scout + own.uniform(1.4, 3.0), self.A[1], 'dark-cover', 26))
        # A dash towards the fight reveals and blocks nothing. The utility study needs some to compare every other ability with.
        if self.A[0] in main and own.random() < .55:
            mine.append((contact - own.uniform(.8, 3.5), self.A[0], 'tailwind', 11))
        for t, p, ability, ahead in sorted(plan + mine):
            if t > 4:
                self.cast(t, p, ability, ahead, own if (t, p, ability, ahead) in mine else None)

        def ready(ids, t):  # those who have stopped walking near the area
            return [p for p in ids if self.free(p) <= t + .4 and self.at(p, t)[1] * sign > 17]

        def rotate(t):  # the rest of the defence comes over behind the areas; lurkers follow in front
            for p in self.D:
                if post[p] != site:
                    y = self.at(p, t)[1]
                    q = self.spot(ANCHORS, site, rng.randrange(5))
                    route = ([] if abs(y) < 10 else [(back, y * .82)]) + [(back, 26 * sign), q]
                    self.go(p, t + rng.uniform(.8, 3), route, face=-1)
                    post[p] = site
            for p in sorted(lurkers):  # in a fixed order, so that a seed gives the same season every time
                if p in self.A:
                    y = self.at(p, t)[1]
                    self.go(p, t + rng.uniform(1, 5), [(cross, y), (cross, 31 * sign), (rng.uniform(-2, 5), rng.uniform(24, 38) * sign)], face=1)
                lurkers.discard(p)

        t, first = contact, True
        away = [p for p in self.A if p in lurkers or lanes[p] == 0]
        if away and pace != 'fast' and rng.random() < sa['pick']:  # someone meets the enemy before the group does
            t -= rng.uniform(4, 9)
            y = self.at(away[0], t)[1]
            foes = sorted(self.D, key=lambda p: abs(self.at(p, t)[1] - y))[:2]
            if all(self.free(p) < t - 1 for p in foes):
                t, *_ = self.duel(t, away[:1], foes, True)
                first = False
                t = max(t + rng.uniform(2, 7), contact - 1)
        bonus = rng.uniform(-.15, .15)
        quiet = False
        while True:
            if not self.D:
                return self.finish(t, 'opponentEliminated', True)
            if self.now['plant'] is None and not self.A:
                return self.finish(t, 'opponentEliminated', False)
            if self.now['plant'] is not None:
                return self.after_plant(t, site, sign, rotate, ready)
            here, there = ready(self.A, t) or [], ready(self.D, t) or []
            if not first and here:
                lead = len(here) - len(there)
                if rng.random() < max(.03, min(.95, EAGER + .2 * lead)) and t + 9 < LIMIT:
                    carrier = min(here, key=lambda p: (p[-1] in '04', p))
                    begin = self.go(carrier, t + rng.uniform(.6, 2.2), [(24 + rng.uniform(-3.0, 3.0), (32 + rng.uniform(-3.0, 3.0)) * sign)], face=1)
                    for i, p in enumerate(q for q in self.A if q != carrier and q not in lurkers):
                        if light and i:  # cover from outside
                            self.go(p, max(t + .5, self.free(p)), [self.spot(FAR_HOLDS, site, i)], face=1)
                            continue
                        self.go(p, max(t + .5, self.free(p) if self.free(p) < t + 4 else t + .5), [self.spot(self.holds, site, i)], face=1)
                    planter = self.at(carrier, begin)
                    for p in self.D:  # the defence gives up the area and waits for help, out of the planter's sight
                        if p in there or post[p] == site:
                            self.go(p, t + rng.uniform(.3, 1), [self.cover(p, t, planter, sign)], face=-1)
                    down = begin + PLANT
                    if len(there) and rng.random() < .3:  # someone peeks while the spike goes down
                        moment = begin + rng.uniform(.8, PLANT - .6)
                        others = [p for p in self.A if p != carrier and self.free(p) < moment]
                        if others:
                            self.duel(moment, others, there)
                    if not self.D:
                        return self.finish(self.events[-1]['t'], 'opponentEliminated', True)
                    if down < LIMIT:
                        self.odd = self.odd or self.ignored(carrier, begin, down)
                        t = self.event(down, 'plant', carrier)
                        continue
            if not here or not there:  # nobody to fight yet
                t += 1
                if not first and t < LIMIT - 1:
                    self.push(t, sign, here, there, site)
                if t >= LIMIT - 1:
                    return self.finish(LIMIT, 'timeExpired', False)
                if first:
                    rotate(t)
                    first = t < contact + 2
                continue
            t, shooter, victim = self.duel(t, here, there, first, bonus)
            if first:
                rotate(t)
                first = False
            quiet = quiet or rng.random() < .05
            if not self.D or not self.A:
                continue
            t += rng.uniform(.9, 3.6) if rng.random() < .42 else rng.uniform(3, 8) + (rng.uniform(15, 40) if quiet and rng.random() < .5 else 0)
            if t >= LIMIT - 1:
                return self.finish(LIMIT, 'timeExpired', False)

    def push(self, t, sign, here, there, site):
        """With one side gone from the area, the other closes in."""
        for i, p in enumerate(self.A):
            if self.free(p) < t - 1 and self.at(p, t)[0] < 10:
                self.go(p, t, [self.spot(self.holds, site, i)], 3.8, face=1)

    def cover(self, p, t, seen_from, sign):
        """A near place behind the area that the planter cannot see."""
        x, y = self.at(p, t)
        spots = [(self.rng.uniform(33, 53), self.rng.uniform(5, 44) * sign) for _ in range(70)]
        good = [q for q in spots if self.land.free(q) and not self.land.clear(q, seen_from, -.7)]  # with room to spare at the corner
        return min(good or [(53, 5 * sign)], key=lambda q: hypot(q[0] - x, q[1] - y) + (12 if hypot(q[0] - seen_from[0], q[1] - seen_from[1]) < 12 else 0))

    def ignored(self, planter, begin, down):
        """A living defender who watches most of a plant from close by and does nothing."""
        for p in self.D:
            seen = [hypot(a[0] - b[0], a[1] - b[1]) < SEEN and self.land.clear(a, b, -.5) for a, b in ((self.at(planter, u), self.at(p, u)) for u in (begin + PLANT * k / 8 for k in range(9)))]
            if sum(seen) * PLANT / 8 >= 2:
                return True
        return False

    def after_plant(self, t, site, sign, rotate, ready):
        rng, plant = self.rng, self.now['plant']
        rotate(t)
        for i, p in enumerate(self.A):
            self.go(p, max(t + rng.uniform(.3, 1.2), 0), [self.spot(self.holds, site, i)], face=1)
        give_up = len(self.D) <= len(self.A) - 2 and rng.random() < .45
        solo = len(self.D) > 1 and self.A and not give_up and rng.random() < self.style[1]['solo']
        if solo:  # one goes straight in while the others are still on their way
            lead = min(self.D, key=lambda p: hypot(self.at(p, t)[0] - 24, self.at(p, t)[1] - 32 * sign))
            for p in self.D:
                if p != lead:
                    self.go(p, t + .2, [(51.0, rng.uniform(-6, 6))], face=-1)
            self.go(lead, t + .2, [(38 + rng.uniform(-3, 3), rng.uniform(25, 38) * sign)], face=-1)
            t, *_ = self.duel(t + rng.uniform(3.2, 5.5), self.A[:], [lead])
            if not self.D or not self.A:
                give_up = False
        t += rng.uniform(4, 9)
        clear = not give_up and self.D and rng.random() < .68
        for i, p in enumerate(self.D):  # closer to the spike, together
            if self.free(p) < t + 3:
                self.go(p, max(t - 2.5, self.free(p)), [(36 + rng.uniform(-3.0, 4.0), rng.uniform(23, 40) * sign)], 4.0, face=-1)
        if clear:  # clear the way with an ability
            p = min(self.D, key=lambda q: (q[-1] not in '123', self.free(q)))
            self.cast(max(t - rng.uniform(1, 3), plant + 1), p, {'1': 'paranoia', '2': 'recon-bolt', '3': 'slow-orb'}.get(p[-1], 'cyber-cage' if p[-1] == '4' else 'cloudburst'), 22)
        spike = self.spike
        while True:
            left, need = plant + FUSE - t, Odds.need(self.now)
            if not self.D:
                return self.finish(self.events[-1]['t'], 'opponentEliminated', True)
            if not self.A:  # nobody left to stop them: the closest one runs to the spike at once
                t = min(t, self.events[-1]['t'] + self.rng.uniform(.4, 1))
                left, give_up = plant + FUSE - t, False
            near = self.D[:] if not self.A else [p for p in self.D if self.at(p, t)[1] * sign > 17 and self.free(p) <= t + 3]
            if give_up or left < need + 1.5:
                for p in self.D:  # save the guns
                    if self.free(p) < t + 3:
                        self.go(p, max(t, self.free(p)), [(52, self.at(p, t)[1] * .9)], face=1)
                return self.finish(plant + FUSE, 'bombExploded', True)
            ahead = len(self.D) > len(self.A)
            hurry = ahead and left < need + 9  # more people and little time: somebody has to try
            if near and (not self.A or hurry or len(self.A) <= 2 and rng.random() < .13):
                p = min(near, key=lambda q: hypot(self.at(q, t)[0] - spike[0], self.at(q, t)[1] - spike[1]))
                begin = self.go(p, t + .3 if not self.A else max(t + .3, self.free(p)), [(spike[0] + .9, spike[1])], face=-1)
                if plant + FUSE - begin < need + .2:
                    return self.finish(plant + FUSE, 'bombExploded', True)
                begin = self.event(begin + .1, 'defuse_start', p)
                if self.A:
                    moment = begin + rng.uniform(1.2, need - 1.5)
                    if rng.random() < .75:
                        self.duel(moment, self.A[:], [p], bonus=1.5)
                        if p in self.dead:
                            t = moment + rng.uniform(1.5, 4)
                            continue
                return self.finish(begin + need, 'bombDefused', False, p)
            if not near or not self.A:
                t += 1
                continue
            t, *_ = self.duel(t, self.A[:], near, bonus=.12)
            wait = rng.uniform(.9, 3.4) if rng.random() < .45 else rng.uniform(3, 9)
            t += min(wait, max(.6, plant + FUSE - t - need - 7)) if len(self.D) > len(self.A) else wait

    def finish(self, t, how, won, actor=None):
        kind = dict(bombExploded='explode', bombDefused='defuse', timeExpired='timeout').get(how)
        if kind:
            t = self.event(t, kind, actor)
        self.now['final'] = int(won)
        self.win = dict(t=round(t, 1), type=how, team=self.teams[not won])
        return self

    def crowded(self):
        """Two living enemies who stand in plain sight of each other, very close, without a shot. Nobody plays like that."""
        since = {}
        for i in range(int(self.win['t'] * 2)):
            t = i / 2
            spot = {p: self.at(p, t) for p in self.way if t < self.dead.get(p, 1e9)}
            for a in spot:
                if a.startswith(self.teams[0]):
                    for d in spot:
                        if d.startswith(self.teams[1]):
                            (x, y), (u, v) = spot[a], spot[d]
                            if abs(x - u) < CLOSE and abs(y - v) < CLOSE and hypot(x - u, y - v) < CLOSE and self.land.clear((x, y), (u, v), .1):
                                if t - since.setdefault((a, d), t) >= 1.5:
                                    return True
                            else:
                                since.pop((a, d), None)
        return False

    # ----- the feed's own format -----
    def out(self, game, n):
        end, tracks, snaps = self.win['t'], {}, []
        for p, w in self.way.items():
            stop = min(end, self.dead.get(p, end))
            pts = [q for q in w if q[0] < stop] + [(stop, *self.at(p, stop))]
            full = [pts[0]]
            for a in pts[1:]:  # people who hold a spot still shift their weight
                b = full[-1]
                while a[0] - b[0] > 6 and hypot(a[1] - b[1], a[2] - b[2]) < 1.5:
                    s = 1 if len(full) % 2 else -1
                    b = (b[0] + 5, b[1] + .12 * s, b[2] + .5 * s)
                    full.append(b)
                full.append(a)
            self.way[p] = full
            tracks[p] = [[round(t, 2), round(y, 1), 0, round(-x, 1)] for t, x, y in full]
            times = sorted({float(t) for t in range(0, int(stop) + 1)} | {e['t'] for e in self.events if p in (e.get('actor'), e.get('target')) and e['t'] <= stop})
            snaps += [(t, p, *(round(100 * v) for v in self.at(p, t))) for t in times]
        snaps.sort(key=lambda s: s[0])
        att, defense = self.teams
        return dict(game=game, series=game, n=n, map=self.arena, att=att, att_won=self.win['team'] == att, win=self.win, start=self.start, players=self.players,
                    events=self.events, snaps=snaps, t0=(n - 1) * 115, **{'def': defense}), tracks


def play(rng, game, n, att, defense, arena, money, styles=STYLE):
    for _ in range(30):  # play it again when two enemies ignored each other
        r = Round(rng, att, defense, arena, money, styles).play()
        if not r.odd and not r.crowded():
            break
    return r.out(game, n)


def states(r):
    """Every five seconds and around every event, as the real model's training does."""
    out, last, tick = [r['start']], r['start'], 5
    for e in r['events'] + [dict(t=r['win']['t'], after=None, before=None)]:
        while tick < e['t']:
            out.append(dict(last, t=tick))
            tick += 5
        if e['after'] is not None and 'final' not in e['after']:
            out += [e['before'], dict(e['after'], new=e['kind'] in ('kill', 'plant', 'defuse_start'))]
            last = e['after']
    return out


def sample(seed, rounds=800):
    """Rounds between teams of the league, each as (states, attack won). Like the real model, the rule learns what is usual here."""
    rng, out = random.Random(seed), []
    for i in range(rounds):
        money = rng.choices([('full', 'full'), ('pistol', 'pistol'), ('eco', 'full'), ('full', 'eco'), ('half', 'full'), ('full', 'half')], [8, 1, 1, 1, 1, 1])[0]
        r, _ = play(rng, 'fit', 2, *rng.sample(sorted(STYLE), 2), list(CROSS)[i % 3], money)
        out.append((states(r), r['att_won']))
    return out


def fit():
    from concurrent.futures import ProcessPoolExecutor
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    with ProcessPoolExecutor(4) as pool:
        *train, test = pool.map(sample, range(5))
    print('the rule as it is')
    check(test)
    print('fitted again')
    rows, tap = dict(before=[], after=[]), []
    for S, won in (x for part in train for x in part):
        for s in S:
            if not s['att'] or not s['def']:
                continue
            if s.get('defuse') is not None:
                if s.get('new'):
                    tap.append((won, s))
            elif s['plant'] is None and s['t'] < 60:
                rows['before'].append((*Odds.shape(s), won, 1 / len(S)))
            elif s['plant'] is not None and s['t'] < s['plant'] + 21:
                rows['after'].append((*Odds.shape(s), won, 1 / len(S)))
    for name, v in rows.items():
        v = np.array(v, float)
        m = LogisticRegression().fit(v[:, :2], v[:, 2], sample_weight=100 * v[:, 3])
        print(name.upper(), tuple(round(float(x), 3) for x in (*m.intercept_, *m.coef_[0])))
        setattr(Odds, name.upper(), (float(m.intercept_[0]), *map(float, m.coef_[0])))
    Odds.CELL = {}  # the corrections are measured against the bare rule
    cells, rule, logit = {}, Odds(), lambda q: log(q / (1 - q))
    for S, won in (x for part in train for x in part):
        for s in S:
            if s.get('new') and s['att'] and s['def'] and s.get('defuse') is None and (s['t'] < 60 if s['plant'] is None else s['t'] < s['plant'] + 21):
                cells.setdefault(f"{s['att']}{'v' if s['plant'] is None else 'x'}{s['def']}", []).append((won, rule.one(s)))
    for name, v in cells.items():
        won, said = np.array(v, float).T
        n = len(v)
        cells[name] = round((logit((won.sum() + 1) / (n + 2)) - logit(said.mean())) * n / (n + 40), 2)
    Odds.CELL = dict(sorted(cells.items()))
    print('CELL', Odds.CELL)
    won, said = np.array([(w, rule.one(dict(s, defuse=None))) for w, s in tap], float).T
    Odds.TAP = min((float(np.mean((np.minimum(c, said) - won) ** 2)), c) for c in np.arange(.3, .9, .01).round(2).tolist())[1]
    print('TAP', Odds.TAP, len(tap))
    check(test)


def check(test):
    import numpy as np
    odds, said, was, w, late = Odds(), [], [], [], []
    for S, won in test:
        p = odds.many(S)
        said += p
        was += [won] * len(S)
        w += [1 / len(S)] * len(S)
        late += [(q, won) for q, s in zip(p, S) if s['plant'] is not None and s.get('defuse') is None and s['plant'] + FUSE - s['t'] < Odds.need(s)]
    said, was, w = map(np.array, (said, np.array(was, float), w))
    for b in range(10):
        m = (said >= b / 10) & (said < (b + 1) / 10 + (b == 9))
        if m.any():
            print(f'said {np.average(said[m], weights=w[m]):.2f}  was {np.average(was[m], weights=w[m]):.2f}  rounds {w[m].sum():.0f}')
    print('no defuse fits:', len(late), 'states, attack won', f'{np.mean([x[1] for x in late]):.3f}', 'said at least', round(min(x[0] for x in late), 3))
    print('attack wins', round(np.mean([won for _, won in test]), 3))


if __name__ == '__main__':
    fit()
