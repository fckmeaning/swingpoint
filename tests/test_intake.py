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


def test_synced_upload_refused_before_writing(tmp_path, monkeypatch):
    folder = tmp_path/'OneDrive - Demo'/'intake'
    monkeypatch.setattr(intake,'BOX',folder)
    with pytest.raises(intake.Refused,match='outside OneDrive'):
        intake.store(io.BytesIO(b'{}'),2)
    assert not folder.exists()
    monkeypatch.setenv('OneDriveCommercial',str(tmp_path/'custom'))
    assert intake.ingest.in_onedrive(tmp_path/'custom'/'series')
    assert not intake.ingest.in_onedrive(tmp_path/'custom-local')


def test_readiness_over_http(tmp_path,monkeypatch):
    from http.client import HTTPConnection
    import json
    monkeypatch.setattr(intake,'DATA',tmp_path/'output')
    monkeypatch.setattr(intake.ingest,'DATA',tmp_path/'input')
    monkeypatch.setattr(intake.winprob,'MODEL',tmp_path/'model')
    with intake.Server(('127.0.0.1',0),intake.Api) as server:
        thread = threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        client = HTTPConnection(*server.server_address,timeout=3)
        try:
            client.request('GET','/api/ready')
            response = client.getresponse()
            assert response.status==503 and not json.loads(response.read())['ok']
            client.request('POST','/api/file',body=b'{}',headers={'X-Intake':'1'})
            response = client.getresponse()
            assert response.status==422 and 'Build' in json.loads(response.read())['error']
            assert not list(tmp_path.iterdir())
            for path in (intake.winprob.MODEL,intake.DATA/'ratings.json',intake.ingest.DATA/'meta/games.csv'):
                path.parent.mkdir(parents=True,exist_ok=True)
                path.touch()
            client.close()
            client.request('GET','/api/ready')
            assert json.loads(client.getresponse().read())['ok']
        finally:
            client.close()
            server.shutdown()
            thread.join(timeout=3)
