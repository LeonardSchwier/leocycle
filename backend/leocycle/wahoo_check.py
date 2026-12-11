from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

from .devices import uuids, wahoo

RESPONSE_TIMEOUT = 4.0
STEPS = (
    ("grade 0 %", wahoo.grade(0)),
    ("grade 6 %", wahoo.grade(6)),
    ("target 100 W", wahoo.target_power(100)),
    ("target 180 W", wahoo.target_power(180)),
)


async def check(
    client: Any,
    seconds: float,
    values: Callable[[], str],
    pause: Callable[[float], Awaitable[None]] = asyncio.sleep,
    mass_kg: float = 83.0,
) -> None:
    responses: asyncio.Queue[bytes] = asyncio.Queue()

    async def send(label: str, command: bytes) -> None:
        while not responses.empty():
            responses.get_nowait()
        await client.write_gatt_char(uuids.WAHOO_CONTROL_UNVERIFIED, command, response=True)
        try:
            response = await asyncio.wait_for(responses.get(), RESPONSE_TIMEOUT)
        except TimeoutError:
            print(f">> {label}: sent {command.hex(' ')}, no response")
            return
        verdict = "accepted" if wahoo.accepted(command, response) else "NOT accepted"
        print(f">> {label}: sent {command.hex(' ')}, response {response.hex(' ')} ({verdict})")

    await client.start_notify(uuids.WAHOO_CONTROL_UNVERIFIED, lambda _, data: responses.put_nowait(bytes(data)))
    await send("unlock", wahoo.unlock())
    await send("simulation mode", wahoo.sim_mode(mass_kg))
    try:
        for label, command in STEPS:
            await send(label, command)
            for _ in range(max(1, round(seconds / len(STEPS)))):
                await pause(1)
                print(f"   {label}: {values()}")
    finally:
        await send("simulation mode", wahoo.sim_mode(mass_kg))
        await send("back to 0 %", wahoo.grade(0))
