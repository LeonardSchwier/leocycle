from __future__ import annotations

import keyring
from keyring.errors import KeyringError, PasswordDeleteError

from ..models import GarminError

SERVICE = "leocycle"
TRUSTED_BACKENDS = ("keyring.backends.macOS", "keyring.backends.SecretService", "keyring.backends.libsecret", "keyring.backends.kwallet")


class SecretStore:
    def _backend(self) -> None:
        backend = keyring.get_keyring()
        candidates = getattr(backend, "backends", None) or [backend]
        if not type(candidates[0]).__module__.startswith(TRUSTED_BACKENDS):
            raise GarminError(
                "Kein geschützter System-Schlüsselbund verfügbar (macOS Keychain oder Secret Service). "
                "Zugangsdaten werden nicht unverschlüsselt gespeichert."
            )

    def get(self, name: str) -> str | None:
        self._backend()
        try:
            return keyring.get_password(SERVICE, name)
        except KeyringError as exc:
            raise GarminError(f"Schlüsselbund nicht lesbar: {exc}") from exc

    def set(self, name: str, value: str) -> None:
        self._backend()
        try:
            keyring.set_password(SERVICE, name, value)
        except KeyringError as exc:
            raise GarminError(f"Schlüsselbund nicht beschreibbar: {exc}") from exc

    def delete(self, name: str) -> None:
        self._backend()
        try:
            keyring.delete_password(SERVICE, name)
        except PasswordDeleteError:
            return
        except KeyringError as exc:
            raise GarminError(f"Schlüsselbund nicht beschreibbar: {exc}") from exc
