// Whose review this is: the team chosen on this computer, else the one the data names, else Cloud9 or Cloud9 White.
export const DEMO = import.meta.env.MODE === 'demo'
const KEY = 'swingpoint.home' + (DEMO ? '.demo' : ''), CLOUD9 = ['79', '3429']
const saved = () => { try { return localStorage.getItem(KEY) } catch { return null } }
export const setHome = t => { try { localStorage.setItem(KEY, t) } catch { /* private window: the choice lasts until the page closes */ } }
export const homeTeam = (teams, named) => [saved(), named, ...CLOUD9].find(t => t != null && teams.includes(String(t)))?.toString()
