"""Is the position unit a centimetre and the clock honest? Long runs should top out at the game's 6.75 m/s."""
import pickle, numpy as np, ingest, collections
W=collections.defaultdict(list)
for p in sorted(ingest.OUT.glob(f'*.v{ingest.VERSION}.pkl'))[::6]:
    for r in pickle.loads(p.read_bytes()):
        per=collections.defaultdict(list)
        for t,q,x,y in r['snaps']: per[q].append((t,x,y))
        for v in per.values():
            v=np.array(v,float)
            for span in (0.5,1,2,4,6):
                j=np.searchsorted(v[:,0],v[:,0]+span); ok=j<len(v); i=np.nonzero(ok)[0]; j=j[ok]
                dt=v[j,0]-v[i,0]; g=dt<span*1.25; W[span].append((np.hypot(v[j,1]-v[i,1],v[j,2]-v[i,2])/dt/100)[g])
for s,a in W.items():
    a=np.concatenate(a); h,e=np.histogram(a[a>2],bins=np.arange(2,16,.25)); print('window',s,'s  p90/p95/p99',np.round(np.percentile(a,[90,95,99]),2),' most common running speed',e[h.argmax()],'-',e[h.argmax()]+.25)
