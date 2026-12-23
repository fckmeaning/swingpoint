import pytest
import build


def test_resume(tmp_path):
    assert len(build.STEPS)==15
    state = tmp_path/'state.json'
    steps = [('ingest','one'),('winprob','two')]
    calls = []
    def execute(command,**kwargs):
        calls.append(command[1])
        if len(calls)==2:
            raise RuntimeError('interrupted')
        (tmp_path/('one' if command[1].endswith('ingest.py') else 'two')).write_text('ok')
    def run():
        build.run(tmp_path,steps,state,'seed',execute)
    with pytest.raises(SystemExit,match='winprob'):
        run()
    run()
    run()
    assert len(calls)==3 and calls[1]==calls[2]
    (tmp_path/'one').unlink()
    run()
    assert len(calls)==5


def test_competitions_come_from_either_place(tmp_path,monkeypatch):
    import decisions
    monkeypatch.setattr(decisions.ingest,'DATA',tmp_path)
    with pytest.raises(SystemExit,match='series.csv'):
        decisions.events()
    for place in ('meta','val'):  # the released data moved the list from one to the other
        (tmp_path/place).mkdir()
        (tmp_path/place/'series.csv').write_text(f'series_id,event\n7,Demo League {place} - Week 1\n')
        assert decisions.events()=={'7':f'Demo League {place}'}
