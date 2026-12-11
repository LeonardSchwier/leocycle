from __future__ import annotations

import keyring
from keyring.errors import KeyringError, PasswordDeleteError

from ..i18n import tr
from ..models import GarminError

SERVICE = "leocycle"
TRUSTED_BACKENDS = ("keyring.backends.macOS", "keyring.backends.SecretService", "keyring.backends.libsecret", "keyring.backends.kwallet")


class SecretStore:
    def _backend(self) -> None:
        backend = keyring.get_keyring()
        candidates = getattr(backend, "backends", None) or [backend]
        if not type(candidates[0]).__module__.startswith(TRUSTED_BACKENDS):
            raise GarminError(
                tr("No protected system keyring available (macOS Keychain or Secret Service). Credentials are never stored unencrypted.")
            )

    def get(self, name: str) -> str | None:
        self._backend()
        try:
            return keyring.get_password(SERVICE, name)
        except KeyringError as exc:
            raise GarminError(tr("Keyring cannot be read: {error}", error=exc)) from exc

    def set(self, name: str, value: str) -> None:
        self._backend()
        try:
            keyring.set_password(SERVICE, name, value)
        except KeyringError as exc:
            raise GarminError(tr("Keyring cannot be written: {error}", error=exc)) from exc

    def delete(self, name: str) -> None:
        self._backend()
        try:
            keyring.delete_password(SERVICE, name)
        except PasswordDeleteError:
            return
        except KeyringError as exc:
            raise GarminError(tr("Keyring cannot be written: {error}", error=exc)) from exc
