#!/usr/bin/env python3
import subprocess
import sys

files = sys.argv[1:]
runners = (
    (["uv", "run", "pytest", "-q"], [f for f in files if f.endswith(".py")]),
    (["npx", "vitest", "run"], [f for f in files if f.startswith("tests/web/")]),
    (["npx", "playwright", "test"], [f for f in files if f.startswith("e2e/")]),
)
codes = [subprocess.run([*command, *chosen]).returncode for command, chosen in runners if chosen]
sys.exit(max(codes) if codes else 1)
