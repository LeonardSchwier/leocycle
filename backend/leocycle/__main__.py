from __future__ import annotations

import argparse
import asyncio
import logging
import os
import signal
import sys
import threading
import time
from pathlib import Path

import uvicorn

from .config import Config, default_data_dir, default_web_dir
from .models import LeocycleError


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="leocycle", description="Local indoor cycling simulator")
    commands = root.add_subparsers(dest="command")
    serve = commands.add_parser("serve", help="start the local app (default)")
    serve.add_argument("--port", type=int, default=3000)
    serve.add_argument("--data-dir", type=Path)
    serve.add_argument("--simulate", action="store_true", help="offer simulated sensors instead of Bluetooth")
    serve.add_argument("--exit-with-parent", action="store_true", help="stop when the starting process ends (desktop app)")
    probe = commands.add_parser("probe", help="hardware proof of concept: scan, dump services, read telemetry")
    probe.add_argument("--seconds", type=float, default=60)
    probe.add_argument("--control", action="store_true", help="also send 0/3/6 percent grade to the trainer")
    return root


def stop_when_orphaned(interval: float = 1.0) -> None:
    parent = os.getppid()

    def watch() -> None:
        while os.getppid() == parent:
            time.sleep(interval)
        os.kill(os.getpid(), signal.SIGTERM)

    threading.Thread(target=watch, daemon=True).start()


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0].startswith("-") and args[0] not in ("-h", "--help"):
        args = ["serve", *args]
    options = parser().parse_args(args)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if options.command == "probe":
        from . import probe

        try:
            sys.exit(asyncio.run(probe.run(options.seconds, options.control)))
        except LeocycleError as exc:
            sys.exit(exc.message)
    from .api.app import create_app

    dev_origin = os.environ.get("LEOCYCLE_DEV_ORIGIN")
    config = Config(
        data_dir=options.data_dir or default_data_dir(),
        web_dir=default_web_dir(),
        port=options.port,
        simulate=options.simulate,
        extra_origins=(dev_origin,) if dev_origin else (),
    )
    if options.exit_with_parent:
        stop_when_orphaned()
    print(f"leocycle: http://localhost:{config.port}" + (" (simulation)" if config.simulate else ""))
    uvicorn.run(create_app(config), host=config.host, port=config.port, log_level="warning")


if __name__ == "__main__":
    main()
