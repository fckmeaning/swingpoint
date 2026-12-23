import pytest
import build


def test_resume(tmp_path):
    assert len(build.STEPS)==13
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
