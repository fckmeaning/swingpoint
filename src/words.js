import { nice } from './util.js'

// What the pages call each situation and decision. The codes come from pipeline/coach.py and pipeline/decisions.py.
export const NAME = {
  pistol: 'Pistol rounds', eco: 'On an eco', versus_eco: 'Against an eco', full_buy: 'Both teams on a full buy', up_first: 'After getting the first kill', down_first: 'After losing the first player',
  after_plant: 'After planting the spike', retake: 'After the enemy plants', clutch: 'Last player alive',
  first_death_alone: 'First player lost is far from everyone', dry_contact: 'First fight without any ability', dry_defence: 'First fight without any ability', grouped_25: 'Four or more together at 25 s', spread_25: 'Nobody grouped at 25 s',
  stack_25: 'Three or more defenders together at 25 s', late_start: 'No fight before 45 s', spread_when_up: 'Spread out when a player ahead', grouped_when_down: 'Tight together when a player behind',
  rush: 'On a plant area within 20 s', split_hit: 'Area hit from two sides', readable_20: 'Target readable at 20 s', empty_site_15: 'A plant area left empty at 15 s',
  few_at_plant: 'Two or fewer around the planter', leave_site: 'Off the site 8 s after the plant', retake_alone: 'First retake fight taken alone', dry_retake: 'First retake fight without any ability'
}
export const name = w => NAME[w] ?? (w.startsWith('open:') ? 'Opening' : w.startsWith('map:') ? `${nice(w.slice(4))}, whole rounds` : w)
