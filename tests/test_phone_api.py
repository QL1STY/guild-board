"""Phone through the local API (contract C6), with the sign-out and the account's deletion, and the developer's commands."""
from __future__ import annotations

import json
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from cloud_fakes import USER_ID, FakeCloud, answer
from guildboard.__main__ import main
from guildboard.api.app import create_app
from guildboard.cloud.session import CloudSession, CloudStore
from guildboard.config import AppPaths
from guildboard.core import Core
from guildboard.phone import SHOWN_META, crypt, record, service
from guildboard.store import Store
from support import AccountSource, FakeSleep

PORT = 4321
BASE = f"http://127.0.0.1:{PORT}"
KEYS = {"shown", "state", "phones", "sent_at", "bytes", "waiting", "message", "elsewhere"}
PHONE = {"id": "22222222-2222-4222-8222-222222222222", "name": "Pixel 8", "since": "s", "last_seen": "l"}


def rpc(name: str) -> tuple[str, str]:
    return "POST", f"/rest/v1/rpc/{name}"


def _core(tmp_path, clock, cloud=None, *, demo=False) -> Core:
    return Core(
        AppPaths(tmp_path / "data"), demo=demo, clock=clock, source=None if demo else AccountSource(),
        sleep=FakeSleep(clock), process_lister=lambda: set(), cloud_fetch=cloud, open_browser=lambda address: None,
    )


def _page(core: Core) -> TestClient:
    client = TestClient(create_app(core, PORT), base_url=BASE)
    client.get("/launch", params={"k": core.launch_secret}, follow_redirects=False)
    return client


def _signed_in(tmp_path, clock) -> None:
    paths = AppPaths(tmp_path / "data")
    paths.ensure()
    CloudStore(paths.cloud_path).save(CloudSession(
        "MADE-UP-ACCESS-0123456789", "MADE-UP-REFRESH-0123456789", clock.now().timestamp() + 10**7, USER_ID, "Sora", "7687",
    ))


def _cloud(**more) -> FakeCloud:
    answers = {
        "phone_on": answer(200, {"ok": True}), "phone_off": answer(200, {"ok": True}),
        "phone_overview": answer(200, {
            "copy": "mine", "number": 0, "sent_at": None, "bytes": 0, "waiting": False, "phones": [PHONE],
        }),
        "phone_begin": answer(200, {"until": "2026-10-13T08:10:00+00:00"}),
        "phone_forget": answer(200, {"ok": True}), "delete_my_account": answer(204), **more,
    }
    return FakeCloud({**{rpc(name): value for name, value in answers.items()}, ("POST", "/auth/v1/logout"): answer(204)})


def test_the_demo_shows_a_made_up_phone(tmp_path, clock):
    core = _core(tmp_path, clock, demo=True)
    with _page(core) as client:
        view = client.get("/api/phone").json()
        assert set(view) == KEYS and view["state"] == "on" and view["phones"] and view["shown"] is False
        given = client.post("/api/phone/connect")
        assert given.headers["cache-control"] == "no-store" and set(given.json()) == {"code", "until", "phones"}
        assert client.post("/api/phone/stop").json()["waiting"] is False
        assert client.post("/api/phone/off").json()["state"] == "off"
        assert client.post("/api/phone/on", json={"take": False}).json()["state"] == "on"
        assert client.post("/api/phone/forget", json={"id": view["phones"][0]["id"]}).json()["phones"] == []
        for path, body in (("/api/phone/on", {}), ("/api/phone/on", {"take": "yes"}), ("/api/phone/forget", {"id": 1}),
                           ("/api/phone/forget", {"id": "x"})):
            assert client.post(path, json=body).status_code == 422, (path, body)
    core.store.close()


def test_show_phone_keeps_the_setting_that_shows_it(tmp_path, clock, capsys):
    assert main(["--show-phone", "--demo", "--data-dir", str(tmp_path / "data")]) == 0
    assert "Phone" in capsys.readouterr().out
    paths = AppPaths(tmp_path / "data")
    store = Store.open(paths.db_path, paths.backups_dir, clock.now())
    assert store.meta(SHOWN_META) is not None
    store.close()
    core = _core(tmp_path, clock, demo=True)
    assert core.phone.view()["shown"] is True
    core.store.close()


def test_a_live_core_turns_phone_on_and_off(tmp_path, clock):
    _signed_in(tmp_path, clock)
    cloud = _cloud()
    core = _core(tmp_path, clock, cloud)
    with _page(core) as client:
        assert client.get("/api/phone").json()["state"] == "off" and cloud.requests == []
        early = client.post("/api/phone/connect")
        assert early.status_code >= 400 and service.NOT_ON in early.text and cloud.requests == []
        assert client.post("/api/phone/on", json={"take": False}).json()["state"] == "on"
        assert core.paths.phone_path.exists()
        given = client.post("/api/phone/connect")
        assert given.headers["cache-control"] == "no-store" and given.json()["code"].startswith("GB1:P:")
        assert client.post("/api/phone/stop").status_code == 200
        assert client.post("/api/phone/forget", json={"id": PHONE["id"]}).status_code == 200
        assert client.post("/api/phone/off").json()["state"] == "off" and not core.paths.phone_path.exists()
    core.store.close()


def test_signing_out_turns_phone_off_first_and_offline_refuses(tmp_path, clock):
    _signed_in(tmp_path, clock)
    cloud = _cloud(phone_off=[OSError("no network"), answer(200, {"ok": True})])
    core = _core(tmp_path, clock, cloud)
    with _page(core) as client:
        client.post("/api/phone/on", json={"take": False})
        refusal = client.post("/api/online/sign-out")
        assert refusal.status_code == 503 and service.NOT_TURNED_OFF_OFFLINE in refusal.text
        assert core.paths.cloud_path.exists() and core.paths.phone_path.exists()
        assert client.post("/api/online/sign-out").status_code == 200
        assert not core.paths.cloud_path.exists() and not core.paths.phone_path.exists()
        sent = cloud.sent()
        assert sent.index("POST /auth/v1/logout?scope=local") > sent.index("POST /rest/v1/rpc/phone_off")
    core.store.close()


def test_deleting_the_account_deletes_the_key(tmp_path, clock):
    _signed_in(tmp_path, clock)
    core = _core(tmp_path, clock, _cloud())
    with _page(core) as client:
        client.post("/api/phone/on", json={"take": False})
        assert core.paths.phone_path.exists()
        assert client.post("/api/online/delete", json={"confirm": True}).status_code == 200
        assert not core.paths.phone_path.exists()
    core.store.close()


def test_the_record_writes_the_demos_parts_and_their_manifest(tmp_path):
    out = tmp_path / "recorded"
    assert record.main(["--out", str(out), "--demo-now", "2026-10-13T08:00:00+00:00"]) == 0
    built = json.loads((out / "parts.json").read_text(encoding="utf-8"))
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert "/api/board" in built and "pictures" in built and set(manifest["parts"]) == set(built)
    assert manifest["read_at"] >= "2026-10-13T08:00:00+00:00"  # the demo has synced
    assert built["/api/board"]["frames"][0]["answer"]["notes"]["read_today"] is True
    assert manifest["format"] == 1 and manifest["parts"]["/api/board"]["name"] == crypt.row_name(bytes(range(32)), "/api/board")


def test_the_record_runs_as_a_module(tmp_path):
    done = subprocess.run(
        [sys.executable, "-m", "guildboard.phone.record", "--out", str(tmp_path / "out")],
        capture_output=True, text=True, timeout=120,
    )
    assert done.returncode == 0, done.stderr
    assert (tmp_path / "out" / "parts.json").exists()
