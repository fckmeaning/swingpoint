// What to do about a finding when it is the opponent's. Suggestions for practice, never a promise of rounds.
// Each: how to say it (after the team's name), [what to practise if they are strong here, if they are weak here].
export const RESULT = {
  pistol: ['pistol rounds', 'Rehearse one safe pistol plan per side and save risky buys for later.', 'Bring your boldest pistol plan: they win fewer of these than they should.'],
  eco: ['rounds where they save', 'Respect their saves: keep distance and clear close corners in pairs.', 'Take space early when they save, and keep your rifles alive.'],
  versus_eco: ['rounds against a save', 'Do not count on a cheap round. Save fully or force together.', 'Prepare one stacked save round: they lose more of these than they should.'],
  full_buy: ['rounds where both teams buy in full', 'Bring a planned opening for full buys instead of a slow default.', 'Slow full buys down and let your default work.'],
  up_first: ['rounds after they get the first kill', 'Drill playing four against five: regroup first, then trade.', 'If you lose the first player, do not save or force. Regroup and hit together: they lose this lead more often than they should.'],
  down_first: ['rounds after they lose their first player', 'After your first kill, close in pairs. Do not hunt alone.', 'After your first kill, take map control at once: they recover less often than expected.'],
  after_plant: ['rounds after they plant', 'Drill retakes with abilities saved for the spike, or stop the plant.', 'Do not give the round up after the plant: play the retake, they lose more of these than they should.'],
  retake: ['rounds after you plant', 'Drill positions after the plant that cover each other and the defuse.', 'Get the spike down early: they take it back less often than expected.'],
  clutch: ['rounds with their last player alive', 'Trade the last player in pairs and play the clock.', 'Hold the numbers and make the last player come to you.'],
  map: ['whole rounds here', 'Weigh this side in the veto and prepare your best plan for it.', 'Weigh this side in the veto: it is one to look for.']
}
// Habits that set them apart: [how to say it, what to practise if they do it more than others, if they do it less].
export const HABIT = {
  first_death_alone: ['lose their first player far from everyone', 'Look for the lone player early and leave after the kill.', 'Expect a trade on the first kill more often than usual, so attack in pairs.'],
  dry_contact: ['take the first fight without using an ability', 'Hold the first angle with a crossfire: they arrive without cover more often than most.', 'Be ready for an ability before the first fight. Wait it out, then swing together.'],
  dry_defence: ['take the first fight without using an ability', 'Use a flash or drone on first contact: they answer with aim only more often than most.', 'Be ready for an ability on first contact. Send one player to draw it, then go.'],
  grouped_25: ['have four or more together at 25 s', 'Drill the fast rotation, and keep one player to catch the group from behind.', 'Do not stack early: at 25 s they are spread out more often than most.'],
  spread_25: ['have nobody grouped at 25 s', 'Pick one lane and fight it two against one.', 'Be ready for a group by 25 s. Keep a rotation ready.'],
  stack_25: ['stack three or more defenders at 25 s', 'Show presence in one area, then finish in the other.', 'They stay balanced more often than most: win one lane and trade.'],
  late_start: ['wait past 45 s for the first fight', 'Take space early and keep abilities for the last 40 seconds.', 'Be set early: they fight before 45 s more often than most.'],
  spread_when_up: ['spread out after going a player ahead', 'After losing one, regroup and trade the nearest lone player.', 'They stay close when ahead more often than most: use area abilities, not lone duels.'],
  grouped_when_down: ['stay tight together after losing a player', 'Keep area damage and stuns for the group after your first kill.', 'After your first kill they split up more often than most. Clear the map in pairs.'],
  rush: ['are on a plant area within 20 s', 'Drill the first 20 seconds: early abilities to delay them, and a fixed fallback spot.', 'Early on you can fight for space: they go straight to an area less often than most.'],
  split_hit: ['hit an area from two sides', 'Assign one player to each entrance and practise falling back together.', 'They use a single entrance more often than most. Set the crossfire there.'],
  readable_20: ['show their target by 20 s', 'Call the rotation at 20 s and check it against the rounds below.', 'Do not rotate on early signs: they hide the target better than most.'],
  empty_site_15: ['leave a plant area empty at 15 s', 'Prepare one fast plan with a scout on each area at 15 s.', 'Both areas are covered early more often than most. Win a fight first, then choose.'],
  few_at_plant: ['plant with two or fewer players near', 'Contest the plant: practise the quick push onto the planter.', 'The planter is covered more often than most. Save abilities for the retake.'],
  leave_site: ['are off the area 8 s after the plant', 'On the retake, clear the outside positions before the spike.', 'They stay on the area more often than most. Clear close corners first.'],
  retake_alone: ['take the first retake fight alone', 'After the plant, hold the entrance in pairs and take the first one.', 'They retake together more often than most. Use delay abilities to split them.'],
  dry_retake: ['start the retake without an ability', 'After the plant, hold close angles: they come in without cover more often than most.', 'Abilities come before the retake more often than usual. Play further from the spike.']
}
// What to practise against a finding about an opponent. m: above zero means better, or more often, than expected.
export const drill = (what, m) => (HABIT[what] ?? RESULT[what.split(':')[0]])?.[m > 0 ? 1 : 2]
// Where a named holder starts with the Operator often enough to plan for.
export const OPERATOR = { att: 'Break their long line of sight early, then close the distance together.', def: 'Block or flash these spots before anyone crosses.' }
// Which rounds a habit is counted in. Most are not every round, so the pages say it. The rules are in pipeline/decisions.py and tactics.py.
const five = 'rounds with everyone alive at 25 s', gap = 'rounds that pause after the first kill'
const COUNTED = { first_death_alone: 'first losses', dry_contact: 'first fights', dry_defence: 'first fights', grouped_25: five, spread_25: five, stack_25: five, late_start: 'rounds with a quiet first 15 s', spread_when_up: gap, grouped_when_down: gap, few_at_plant: 'plants with four or more alive', leave_site: 'plants still contested 8 s later', readable_20: 'rounds with a later plant', split_hit: 'pushes onto a plant area', retake_alone: 'retake fights', dry_retake: 'retake fights' }
export const counted = (what, s) => COUNTED[what] ?? `${s === 'att' ? 'attack' : 'defence'} rounds`
