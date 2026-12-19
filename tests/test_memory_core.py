"""The demo core of `npm run memory:characters` (tools/memory_core.py) starts only on a new, empty folder, so it can never be
pointed at the player's data folder and write its pictures there. It and the other tools' demo cores (site_demo_core.py,
stars_core.py) are given an empty process list, so their pictures never show a game being played on this PC."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

TOOL = Path(__file__).parent.parent / "tools" / "memory_core.py"


def tool(path: Path = TOOL):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Started(Exception):
    """The fake core's way to stop the tool once it was built."""


@pytest.mark.parametrize(
    ("name", "more"),
    [("memory_core.py", []), ("site_demo_core.py", []), ("stars_core.py", ["--charts", "charts"])],
)
def test_the_tools_demo_cores_never_see_the_game(name, more, tmp_path, monkeypatch):
    # Their pictures are of the demo: a game being played on this PC would show in them (the top bar, the play sessions).
    data = tmp_path / "data"
    monkeypatch.setattr(sys, "argv", [name, "--data-dir", str(data), "--demo-now", "2026-10-25T08:00:00+00:00", *more])
    module = tool(TOOL.parent / name)
    given: dict[str, object] = {}

    def core(*args, **kwargs):
        given.update(kwargs)
        raise Started

    monkeypatch.setattr(module, "Core", core)
    with pytest.raises(Started):
        module.main()
    lister = given.get("process_lister")
    assert callable(lister), f"{name} builds its core without process_lister"
    assert lister() == set()


def test_a_folder_that_holds_anything_is_refused_and_left_as_it_was(tmp_path, monkeypatch, capsys):
    (tmp_path / "guildboard.db").write_bytes(b"the player's")
    monkeypatch.setattr(sys, "argv", ["memory_core.py", "--data-dir", str(tmp_path), "--demo-now", "2026-10-25T08:00:00+00:00"])
    module = tool()
    monkeypatch.setattr(module, "Core", lambda *args, **kwargs: pytest.fail("a core started"))
    with pytest.raises(SystemExit) as ended:
        module.main()
    assert ended.value.code == 2
    assert "new, empty folder" in capsys.readouterr().err
    assert [one.name for one in tmp_path.iterdir()] == ["guildboard.db"]
