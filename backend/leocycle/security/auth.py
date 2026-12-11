from __future__ import annotations

import secrets

from ..config import Config

TOKEN_HEADER = "x-leocycle-token"
PUBLIC_PATHS = ("/api/health", "/api/session")


class Guard:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.token = secrets.token_urlsafe(32)

    def host_allowed(self, host: str | None) -> bool:
        return host in self.config.allowed_hosts

    def origin_allowed(self, origin: str | None, fetch_site: str | None = None) -> bool:
        if origin is not None:
            return origin in self.config.allowed_origins
        return fetch_site in (None, "same-origin", "none")

    def token_valid(self, token: str | None) -> bool:
        return token is not None and secrets.compare_digest(token.encode(), self.token.encode())
