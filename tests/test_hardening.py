"""Backend hardening tests: WAL mode, sliding rate window, build id, telemetry attr, token lock."""
import asyncio
import time

from test_security import client, signin  # noqa: F401
from server import app as module
from server.ha import Peer
from server.policy import ATTRS, clean_state


def test_health_and_snapshot_include_build_id(client):
    health = client.get('/casa/api/health')
    assert health.status_code == 200
    body = health.json()
    assert body['ok'] is True
    assert isinstance(body.get('build'), str) and len(body['build']) >= 3
    signin(client)
    snap = client.get('/casa/api/session').json()
    assert snap.get('build') == body['build']


def test_telemetry_attribute_is_preserved_in_clean_state():
    assert 'telemetry' in ATTRS
    cleaned = clean_state({'entity_id': 'sensor.home_energy_policy_status', 'state': 'Confort',
                           'attributes': {'telemetry': {'live': True, 'signals_day': 10}, 'secret': 'drop'}})
    assert cleaned['attributes'] == {'telemetry': {'live': True, 'signals_day': 10}}


def test_store_uses_sqlite_wal_mode(client):
    mode = module.store.db.execute('PRAGMA journal_mode').fetchone()[0]
    assert mode.lower() == 'wal'


def test_sweep_keeps_recent_rate_buckets_and_drops_expired(client):
    now = time.time()
    module.rate_buckets['fresh'] = [now - 10, now - 70]
    module.rate_buckets['stale'] = [now - 120]
    asyncio.run(module.sweep())
    assert len(module.rate_buckets.get('fresh', [])) == 1
    assert 'stale' not in module.rate_buckets


def test_peer_token_refresh_serializes_concurrent_callers(monkeypatch, tmp_path):
    from server.store import Store

    store = Store(tmp_path)
    _, sid = store.create({'access_token': 'old', 'refresh_token': 'r1', 'expires_at': time.time() - 10})
    peer = Peer(sid, store, 'http://127.0.0.1:8123', 'https://salavat.home.ro/casa/', lambda *_: None)
    calls = {'n': 0}

    class FakeResp:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {'access_token': 'new-token', 'expires_in': 1800}

    class FakeClient:
        def __init__(self, **_kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_a):
            return False

        async def post(self, *_a, **_kw):
            calls['n'] += 1
            await asyncio.sleep(0.05)
            return FakeResp()

    monkeypatch.setattr('server.ha.httpx.AsyncClient', FakeClient)

    async def run():
        return await asyncio.gather(peer.token(), peer.token(), peer.token())

    tokens = asyncio.run(run())
    assert tokens == ['new-token', 'new-token', 'new-token']
    assert calls['n'] == 1


def test_peer_call_enforces_strictly_increasing_ws_ids(tmp_path):
    import json
    from server.store import Store

    store = Store(tmp_path)
    _, sid = store.create({'access_token': 'ok', 'refresh_token': 'r1', 'expires_at': time.time() + 3600})
    peer = Peer(sid, store, 'http://127.0.0.1:8123', 'https://salavat.home.ro/casa/', lambda *_: None)
    sent_ids = []

    class SlowSocket:
        async def send(self, raw):
            msg = json.loads(raw)
            # Without _send_lock, a slower earlier call would land on the wire after a faster later one.
            await asyncio.sleep(0.03 if msg['id'] == 1 else 0.0)
            sent_ids.append(msg['id'])
            fut = peer.pending.get(msg['id'])
            if fut and not fut.done():
                fut.set_result({'echo': msg['id']})

    peer.socket = SlowSocket()
    peer.connected = True

    async def run():
        return await asyncio.gather(
            peer.call({'type': 'ping', 'id': 999}),
            peer.call({'type': 'ping'}),
            peer.call({'type': 'ping'}),
        )

    results = asyncio.run(run())
    assert sent_ids == [1, 2, 3]
    assert [r['echo'] for r in results] == [1, 2, 3]


def test_layout_prefs_roundtrip_and_preserves_older_clients(client):
    signin(client)
    csrf = client.get('/casa/api/session').json()['csrf']
    headers = {'Origin': 'https://salavat.home.ro', 'X-CSRF-Token': csrf}
    saved = client.post('/casa/api/layout', headers=headers, json={
        'prefs': {'density': 'compact', 'accent': 'ocean', 'surface': 'matte', 'climate_presets': [20, 22, 24]}
    })
    assert saved.status_code == 200
    # An older client (e.g. Android) posting only favorites must NOT erase prefs.
    older = client.post('/casa/api/layout', headers=headers, json={'favorites': ['tcl']})
    assert older.status_code == 200
    body = client.get('/casa/api/layout').json()
    assert body['favorites'] == ['tcl']
    assert body['prefs']['density'] == 'compact'
    assert body['prefs']['accent'] == 'ocean'
    assert body['prefs']['surface'] == 'matte'
    assert body['prefs']['climate_presets'] == [20, 22, 24]
