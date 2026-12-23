"""Command line entry point."""
from __future__ import annotations

import argparse
import asyncio
import logging
import os
import socket
import sys
from datetime import datetime
from pathlib import Path
from typing import Callable, Sequence

import truststore
import uvicorn

from guildboard import characters, netpolicy
from guildboard.api.app import create_app
from guildboard.clock import SystemClock
from guildboard.cloud import invite_code
from guildboard.config import AppPaths, default_data_dir
from guildboard.core import Core
from guildboard.logging_setup import setup_logging, shutdown_logging
from guildboard.phone import SHOWN_META
from guildboard.store import Store, StoreError, iso


_TLS_READY = False
NO_SHELL_TEXT = (
    "Guild Board's window is its shell. Start it with guildboard-app.exe, or with npm start --prefix shell in a checkout."
)


def use_the_windows_store() -> None:
    """Have every TLS connection of this process verified through Windows' own chain building, once, before any request. The
    certificates OpenSSL reads from the store are those the PC holds already; Windows fetches a root it lacks on the way, and a
    fresh PC could not reach HoYoverse until another program had made it fetch one. The frozen core calls this too: it is
    the one entry (packaging/core_entry.py runs main). Where truststore cannot, the default roots stay."""
    global _TLS_READY
    if _TLS_READY:
        return
    _TLS_READY = True
    try:
        truststore.inject_into_ssl()
        netpolicy.take_the_tls_in_use()
    except Exception:  # a connection then fails with its own reason, which the player is told
        logging.getLogger(__name__).warning("The Windows certificate store could not be used for TLS", exc_info=True)


def default_web_dir() -> Path:
    """Where the built interface lives: <project>/web/dist, or web/dist in the installed copy's own folder."""
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "web" / "dist"
    return Path(__file__).resolve().parents[2] / "web" / "dist"


def _announce(link: str) -> None:
    """Print the launch link at once. A program that started Guild Board reads it from a pipe, where
    output would otherwise be held back until the process ends."""
    print(link, flush=True)


async def _stop_when(stop: asyncio.Event, server: uvicorn.Server, core: Core) -> None:
    await stop.wait()
    core.bus.publish("shutdown")  # ends the open event streams, which would keep the server waiting
    server.should_exit = True


async def run_headless(
    paths: AppPaths,
    *,
    demo: bool,
    port: int = 0,
    ready: Callable[[str], None] = _announce,
    stop: asyncio.Event | None = None,
    demo_now: datetime | None = None,
    invite: str | None = None,
    process_lister: Callable[[], set[str]] | None = None,
) -> int:
    """Run the core alone, serving the API on 127.0.0.1, until interrupted or `stop` is set. `invite` is the code of an
    invite link this start was opened with. `process_lister` replaces the read of the process list (--demo-no-game)."""
    core = Core(paths, demo=demo, demo_now=demo_now, process_lister=process_lister)
    if invite is not None:
        await core.online.offer_invite(invite)
    await serve(core, port=port, web_dir=default_web_dir(), ready=ready, stop=stop)
    return 0


async def serve(
    core: Core,
    *,
    port: int = 0,
    web_dir: Path | None = None,
    ready: Callable[[str], None] = _announce,
    stop: asyncio.Event | None = None,
) -> None:
    """Start the core and serve the API and the interface on 127.0.0.1 until `stop` is set; then stop
    the core. `ready` receives the launch link once connections are accepted."""
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    watcher: asyncio.Task[None] | None = None
    try:
        listener.bind(("127.0.0.1", port))
        listener.listen(128)  # from here on a connection is queued, so the link can be announced
        bound = listener.getsockname()[1]
        app = create_app(core, bound, web_dir)
        # log_config=None: the server's own messages go to Guild Board's log file, not only to the console.
        # timeout_graceful_shutdown: a connection that stays open cannot keep Guild Board from closing.
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", log_config=None, timeout_graceful_shutdown=3))
        core.start()
        ready(f"http://127.0.0.1:{bound}/launch?k={core.launch_secret}")
        if stop is not None:
            watcher = asyncio.create_task(_stop_when(stop, server, core))
        await server.serve(sockets=[listener])
    finally:
        if watcher is not None:
            watcher.cancel()
        await core.stop()
        listener.close()


def _run_for_shell(paths: AppPaths, *, demo: bool, demo_now: datetime | None) -> int:
    """The core for a shell that started it (shellchannel). The channel writes to a copy of the standard output handle,
    with UTF-8 and a newline alone whatever Windows does to a console's output. The program's own `sys.stdout` is never
    written to, so that a shell that has gone, with a broken pipe, cannot make the flush at Python's exit fail."""
    from guildboard.shellchannel import run_core_for_shell

    setup_logging(paths.logs_dir)
    channel_out = open(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", newline="\n")
    try:
        return asyncio.run(run_core_for_shell(
            paths, demo=demo, demo_now=demo_now, stdin=sys.stdin.buffer, stdout=channel_out,
        ))
    finally:
        try:
            channel_out.close()
        except (OSError, ValueError):  # the pipe is broken: what was left to write has nowhere to go
            pass


def _show_phone(paths: AppPaths, *, demo: bool) -> None:
    """Keep in the database of this data folder that Settings shows Phone (`phone.SHOWN` is False in a release)."""
    now = SystemClock().now()
    store = Store.open(paths.db_path, paths.backups_dir, now)
    try:
        store.claim("demo" if demo else "live")
        store.set_meta(SHOWN_META, iso(now))
    finally:
        store.close()


def main(argv: Sequence[str] | None = None) -> int:
    use_the_windows_store()
    parser = argparse.ArgumentParser(prog="guildboard", description="Guild Board")
    parser.add_argument("link", nargs="?", default=None, help="an invite link, which Windows hands over when one is opened")
    parser.add_argument("--demo", action="store_true", help="run on a synthetic account, with no network access")
    parser.add_argument("--no-shell", action="store_true", help="run the core alone and print a launch link")
    parser.add_argument(
        "--shell", action="store_true",
        help="run the core for a shell that starts it: JSON lines on standard input and output, and no window",
    )
    parser.add_argument("--port", type=int, default=0, help="port to listen on (default: any free port)")
    parser.add_argument("--data-dir", type=Path, default=None, help="folder for the database, settings and logs")
    parser.add_argument(
        "--demo-now", default=None,
        help="with --demo: the instant the demo clock starts at, for example 2026-10-13T08:00:00+00:00",
    )
    parser.add_argument(
        "--endgame", action="store_true",
        help="with --demo: show Endgame, which is hidden (the browser tests run with it shown)",
    )
    parser.add_argument(
        "--demo-no-game", action="store_true",
        help="with --demo and --no-shell: the demo never sees the game running, whatever the process list says (the browser"
        " tests start their cores with it, so that a game played on the PC changes none of them)",
    )
    parser.add_argument(
        "--verdict", action="store_true",
        help="accepted and does nothing: the planner's verdict has been on since 2.2.0 (kept so older scripts still start)",
    )
    parser.add_argument(
        "--show-phone", action="store_true",
        help="show Phone in this data folder's Settings, which is hidden while no one else can get the app",
    )
    args = parser.parse_args(argv)
    if args.shell and args.no_shell:
        print("--shell and --no-shell cannot be used together.")
        return 2
    if not args.shell and not args.no_shell and not args.show_phone:
        # The window is the Electron shell's, and it starts the core itself with --shell. A start with neither switch has
        # no window to show, and makes nothing: not even the data folder.
        print(NO_SHELL_TEXT)
        return 2
    if args.endgame and not args.demo:
        print("--endgame needs --demo.")
        return 2
    if args.demo_no_game and not args.demo:
        print("--demo-no-game needs --demo.")
        return 2
    if args.demo_no_game and args.shell:
        print("--demo-no-game needs --no-shell.")
        return 2
    if args.endgame:
        characters.ENDGAME = True
    demo_now = None
    if args.demo_now is not None:
        if not args.demo:
            print("--demo-now needs --demo.")
            return 2
        try:
            demo_now = datetime.fromisoformat(args.demo_now)
        except ValueError:
            demo_now = None
        if demo_now is None or demo_now.tzinfo is None:
            print("--demo-now needs a date and time with a time zone, for example 2026-10-13T08:00:00+00:00.")
            return 2
    # Anything else in its place is ignored: another program can start Guild Board with any argument.
    invite = invite_code(args.link) if args.link is not None else None
    paths = AppPaths(args.data_dir or default_data_dir(demo=args.demo))
    paths.ensure()
    try:
        if args.show_phone:
            _show_phone(paths, demo=args.demo)
            if not args.shell and not args.no_shell:
                print("Settings now shows Phone, under Online.")
                return 0
        if args.shell:
            return _run_for_shell(paths, demo=args.demo, demo_now=demo_now)
        setup_logging(paths.logs_dir)
        # A demo kept from the game reads an empty process list: the browser tests' cores (e2e/fixtures.ts).
        process_lister = (lambda: set()) if args.demo_no_game else None
        return asyncio.run(run_headless(
            paths, demo=args.demo, port=args.port, demo_now=demo_now, invite=invite, process_lister=process_lister,
        ))
    except KeyboardInterrupt:
        return 0
    except StoreError as error:
        print(str(error))
        return 1
    except Exception:
        # The log closes below, before Python reports the error, so it is written here; under pythonw nothing else
        # would show it.
        logging.getLogger("guildboard").exception("Guild Board stopped on an error nothing expected")
        raise
    finally:
        shutdown_logging()


if __name__ == "__main__":
    sys.exit(main())
