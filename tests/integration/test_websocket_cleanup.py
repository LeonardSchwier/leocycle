import asyncio
import json

import anyio
from leocycle.api.app import create_app
from leocycle.config import Config


def test_a_cancelled_connection_is_forgotten_so_an_unwatched_ride_can_still_pause(tmp_path):
    app = create_app(Config(data_dir=tmp_path, web_dir=tmp_path), background=False)
    services = app.state.services
    scope = {
        "type": "websocket", "path": "/api/ws", "raw_path": b"/api/ws", "query_string": b"", "root_path": "", "scheme": "ws",
        "headers": [(b"host", b"127.0.0.1:3000")], "subprotocols": [], "client": ("127.0.0.1", 1), "server": ("127.0.0.1", 3000),
    }

    async def run() -> None:
        subscribed = asyncio.Event()
        incoming = [{"type": "websocket.connect"}, {"type": "websocket.receive", "text": json.dumps({"token": services.guard.token})}]

        async def receive():
            if incoming:
                return incoming.pop(0)
            await asyncio.Event().wait()

        async def send(message):
            if message["type"] == "websocket.send":
                subscribed.set()

        async with anyio.create_task_group() as group:
            group.start_soon(app, scope, receive, send)
            await subscribed.wait()
            assert services.hub.count == 1
            group.cancel_scope.cancel()
        assert services.hub.count == 0

    asyncio.run(run())
