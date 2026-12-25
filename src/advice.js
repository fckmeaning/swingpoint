// What to do about a finding when it is the opponent's. Suggestions for practice, never a promise of rounds.
// Each: how to say it (after the team's name), [what to practise if they are strong here, if they are weak here].
export const RESULT = {
  pistol: ['pistol rounds', 'Run one safe pistol plan per side; skip risky buys.', 'Bring your boldest pistol exec — they drop these below odds.'],
  eco: ['eco rounds', 'Respect their saves: hold distance and clear corners in pairs.', 'Take early space against their saves and protect rifles.'],
  versus_eco: ['anti-eco rounds', 'Skip half-buys — save full or force together.', 'Prep one stacked eco — they drop anti-ecos below odds.'],
  full_buy: ['full-buy rounds', 'Run a set full-buy opening instead of a slow default.', 'Slow full buys down and lean on your default.'],
  up_first: ['5v4 advantage rounds', 'Drill 4v5 recovery: regroup first, then trade.', 'Stay disciplined down 4v5 — regroup and hit together; they throw leads.'],
  down_first: ['4v5 recovery rounds', 'After first blood, close in pairs — never hunt solo.', 'Take map control immediately after first blood; they rarely recover.'],
  after_plant: ['post-plant (ATK)', 'Save retake util for the spike, or deny the plant early.', 'Play the retake — they lose post-plants below odds.'],
  retake: ['retakes (DEF)', 'Drill crossfire post-plants covering the spike.', 'Get the spike down early — their retakes underperform odds.'],
  clutch: ['1vX clutches', 'Trade the last player in pairs and play the clock.', 'Hold numbers and force the clutch player to swing you.'],
  map: ['whole rounds here', 'Factor into veto and prep your best plan.', 'Veto target — look to pick this side.']
}
// Habits that set them apart: [how to say it, what to practise if they do it more than others, if they do it less].
export const HABIT = {
  first_death_alone: ['lose first blood isolated', 'Hunt the solo player early, then disengage.', 'Expect instant trades on first blood — fight in pairs.'],
  dry_contact: ['take first contact dry', 'Hold first contact in a crossfire — they dry-peek often.', 'Expect pre-fight util — bait it out, then swing together.'],
  dry_defence: ['answer first contact dry', 'Flash or drone first contact — they duel without util.', 'Expect defensive util on contact — send one to draw it.'],
  grouped_25: ['group 4+ by 25 s', 'Drill fast rotations with one lurk to pinch behind.', 'Avoid early stacks — they stay spread at 25 s.'],
  spread_25: ['play fully spread at 25 s', 'Isolate one lane and take it 2v1.', 'Prepare for an early group at 25 s — keep rotates ready.'],
  stack_25: ['stack 3+ defenders at 25 s', 'Fake presence one side, then hit the open site.', 'Balanced early defence — win one lane and trade.'],
  late_start: ['wait past 45 s for contact', 'Claim early space and bank util for the last 40 s.', 'Be set early — they take contact before 45 s.'],
  spread_when_up: ['spread out when up a player', 'Down 4v5, regroup and trade the nearest solo player.', 'They stay grouped when up — use AoE util, not solo duels.'],
  grouped_when_down: ['bunch up when down a player', 'Hold AoE damage and stuns for their 4v5 regroup.', 'They split up down 4v5 — clear the map in pairs.'],
  rush: ['hit a site within 20 s', 'Prep early delay util and a fixed fallback angle.', 'Contest early space — they rarely rush before 20 s.'],
  split_hit: ['split-hit from two lanes', 'Assign one defender per lane and fall back together.', 'Single-lane hits dominate — anchor the crossfire there.'],
  readable_20: ['telegraph site by 20 s', 'Call early rotates at 20 s (verify on tape below).', 'Hold early rotates — they disguise their target well.'],
  empty_site_15: ['leave a site empty at 15 s', 'Prep a fast hit with a 15 s scout on both sites.', 'Both sites held early — win a pick before committing.'],
  few_at_plant: ['plant with ≤2 nearby', 'Contest the plant — drill a quick swing on the planter.', 'Planter is well covered — save util for the retake.'],
  leave_site: ['play off-site 8 s post-plant', 'Clear outside post-plant angles before tapping spike.', 'They anchor on-site post-plant — clear close corners first.'],
  retake_alone: ['take first retake duel solo', 'Hold retake chokes in pairs to punish the solo swing.', 'Coordinated retakes — use delay util to split them.'],
  dry_retake: ['start retakes dry', 'Hold tight post-plant angles — they retake without util.', 'Heavy retake util — play further off the spike.']
}
// What to practise against a finding about an opponent. m: above zero means better, or more often, than expected.
export const drill = (what, m) => (HABIT[what] ?? RESULT[what.split(':')[0]])?.[m > 0 ? 1 : 2]
// Where a named holder starts with the Operator often enough to plan for.
export const OPERATOR = { att: 'Break their long line of sight early, then close the distance together.', def: 'Block or flash these spots before anyone crosses.' }
// Which rounds a habit is counted in. Most are not every round, so the pages say it. The rules are in pipeline/decisions.py and tactics.py.
const five = 'rounds with everyone alive at 25 s', gap = 'rounds that pause after the first kill'
const COUNTED = { first_death_alone: 'first losses', dry_contact: 'first fights', dry_defence: 'first fights', grouped_25: five, spread_25: five, stack_25: five, late_start: 'rounds with a quiet first 15 s', spread_when_up: gap, grouped_when_down: gap, few_at_plant: 'plants with four or more alive', leave_site: 'plants still contested 8 s later', readable_20: 'rounds with a later plant', split_hit: 'pushes onto a plant area', retake_alone: 'retake fights', dry_retake: 'retake fights' }
export const counted = (what, s) => COUNTED[what] ?? `${s === 'att' ? 'attack' : 'defence'} rounds`
