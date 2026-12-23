import io
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
import pytest
import intake


@pytest.fixture(autouse=True)
def isolate(tmp_path,monkeypatch):
    monkeypatch.setattr(intake,'BOX',tmp_path)
    monkeypatch.setattr(intake,'ACTIVE',set())
    monkeypatch.setattr(intake,'JOBS',{})


def test_abandoned(tmp_path):
    paths = [tmp_path/(x*16+'.jsonl.zst') for x in 'abc']
    for path in paths:
        path.touch()
    for path in paths[:2]:
        os.utime(path,(1,1))
    intake.ACTIVE.add('b'*16)
    intake.cleanup()
    assert [p.exists() for p in paths]==[False,True,True]


def test_expired():
    intake.JOBS.update(old={'finished':1},running={'began':1})
    intake.cleanup()
    assert list(intake.JOBS)==['running']


def test_space(monkeypatch):
    monkeypatch.setattr(intake.shutil,'disk_usage',lambda _:SimpleNamespace(free=2))
    with pytest.raises(intake.Refused,match='disk space'):
        intake.store(io.BytesIO(b'{}'),2)


def test_race(tmp_path,monkeypatch):
    barrier = threading.Barrier(2)
    done = threading.Event()
    monkeypatch.setattr(intake,'analyse',lambda *args:done.wait(5))
    def run(x):
        (tmp_path/(x*16+'.jsonl.zst')).touch()
        barrier.wait(timeout=5)
        try:
            return intake.start(x*16,None)
        except intake.Refused:
            return None
    with ThreadPoolExecutor(2) as pool:
        jobs = list(pool.map(run,'ab'))
    done.set()
    for _ in range(200):
        if not intake.ACTIVE:
            break
        threading.Event().wait(.01)
    assert jobs.count(None)==1 and not intake.ACTIVE
