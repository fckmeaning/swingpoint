// Whose review this is. The data names its home team; Cloud9 and Cloud9 White are the ones used when it does not.
export const DEMO = import.meta.env.MODE === 'demo'
const CLOUD9 = ['79', '3429']
export const homeTeam = (teams, named) => [named, ...CLOUD9].find(t => t != null && teams.includes(String(t)))?.toString()
