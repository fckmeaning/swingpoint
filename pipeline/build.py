"""python pipeline/build.py [--real] [--team 79]"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
MAPS = 'lotus haven icebox pearl fracture corrode ascent bind abyss split sunset breeze'
STEPS = [
    ('ingest', '.derived/series/*.pkl'),
    ('mapbuild '+MAPS, 'public/data/*.map.json public/data/*.grid.bin'),
    ('mapmesh '+MAPS, 'public/data/*.mesh.* public/data/*.tops.bin public/data/*.light.png .derived/*.solid.npy .derived/*.stand.npy'),
    ('winprob', '.derived/winprob.pkl .derived/winprob_report.json public/data/accuracy.json'),  # after the maps, which take hours and never ask for the odds
    ('rating swings', '.derived/swings.pkl'),
    ('plays build', '.derived/plays.pkl'),
    ('rating fit', 'public/data/ratings.json'),
    ('tactics features', '.derived/tactics.pkl'),
    ('tactics train', '.derived/tactics_model.pkl .derived/tactics_report.json'),
    ('decisions build', '.derived/decisions.pkl'),
    ('decisions price', '.derived/decisions_report.json'),
    ('utility collect', '.derived/utility_rows.pkl'),
    ('utility fit', '.derived/utility.pkl .derived/utility_report.json'),
    ('coach build', 'public/data/coach.json public/data/utility.json public/data/operator.json public/data/*.plan.png public/data/*.sites.json'),
    ('export_round --team {team}', 'public/data/round.json ?public/data/headline.json public/data/rounds/index.json public/data/rounds/*.json')]

# What a step reads besides its own file. Every step also counts as changed when an earlier one has.
ALSO = {'rating swings': ['decisions','export_round','utility','mapmesh'], 'plays build': ['rating','utility'], 'tactics features': ['decisions'],
        'decisions build': ['utility','tactics'], 'coach build': ['profiles','decisions','tactics'], 'export_round --team {team}': ['utility','mapmesh']}


def snapshot(root, patterns):
    result = {}
    for pattern in patterns.split():
        # A significant headline is optional, but its disappearance also
        # invalidates a previous build that did have one.
        optional = pattern.startswith('?')
        files = list(root.glob(pattern.removeprefix('?')))
        if not files and not optional:
            return {}
        for p in files:
            st = p.stat()
            if not st.st_size:
                return {}
            result[str(p.relative_to(root))] = [st.st_size,st.st_mtime_ns]
    return result


def run(root, steps, state, seed, execute=subprocess.run):
    previous = json.loads(state.read_bytes()) if state.exists() else {}
    history = {}
    dirty = False
    for command,patterns,*also in steps:
        script,*args = command.split()
        source = HERE/(script+'.py')
        seed = hashlib.sha256(seed.encode()+command.encode()+source.read_bytes()+b''.join((HERE/(n+'.py')).read_bytes() for n in (also[0] if also else []))).hexdigest()
        current = snapshot(root,patterns)
        if not dirty and current and previous.get(command)==[seed,current]:
            history[command] = previous[command]
            print('Current',command)
            continue
        dirty = True
        print('Running',command,flush=True)
        try:
            execute([sys.executable,str(source),*args],check=True,
                    env={**os.environ,'SWING_REBUILD':'1'})
            outputs = snapshot(root,patterns)
            if not outputs:
                raise RuntimeError('missing expected outputs')
        except (OSError,RuntimeError,subprocess.CalledProcessError) as exc:
            raise SystemExit(f'Failed step {command} ({exc})') from exc
        history[command] = [seed,outputs]
        temp = state.with_suffix('.tmp')
        temp.write_text(json.dumps(history),encoding='utf8')
        temp.replace(state)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--real',action='store_true')
    parser.add_argument('--team',default='79')
    args = parser.parse_args()
    import ingest
    real = args.real or bool(os.getenv('STL_DATA_DIR'))
    root = ingest.ROOT if real else HERE.parent
    seed = hashlib.sha256((HERE.parent/'requirements.txt').read_bytes()+sys.version.encode())
    if real:
        if not (ingest.DATA/'meta/games.csv').exists():
            raise SystemExit('Missing STL_DATA_DIR/meta/games.csv')
        if ingest.in_onedrive(root):
            raise SystemExit('Set SWING_OUTPUT_DIR to a local folder outside OneDrive')
        for p in sorted(ingest.DATA.rglob('*')):
            if p.is_file():
                seed.update(f'{p}:{p.stat().st_size}:{p.stat().st_mtime_ns}'.encode())
        steps = [(cmd.format(team=args.team),out,ALSO.get(cmd,[])) for cmd,out in STEPS]
        state = root/'.derived/build.json'
    else:
        for p in sorted(HERE.glob('*.py')):
            seed.update(p.read_bytes())
        steps = [('demo','demo/**/*.json demo/*.bin demo/*.png')]
        state = HERE/'__pycache__/demo-build.json'
    state.parent.mkdir(parents=True,exist_ok=True)
    run(root,steps,state,seed.hexdigest())


if __name__=='__main__':
    main()
