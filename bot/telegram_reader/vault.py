"""Encrypted Telegram credentials and authorization session; never log contents."""
from __future__ import annotations
import base64
import json
import os
import tempfile
from pathlib import Path
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt


def _cipher(passphrase: str, salt: bytes) -> Fernet:
    if len(passphrase) < 12:
        raise ValueError("Use a passphrase of at least 12 characters.")
    key = Scrypt(salt=salt, length=32, n=2**14, r=8, p=1).derive(passphrase.encode())
    return Fernet(base64.urlsafe_b64encode(key))


def save(path: Path, payload: dict, passphrase: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if path.parent.is_symlink() or path.is_symlink():
        raise ValueError("Vault path must not be a symbolic link.")
    os.chmod(path.parent, 0o700)
    salt = os.urandom(16)
    data = {"version": 1, "salt": base64.b64encode(salt).decode(),
            "ciphertext": _cipher(passphrase, salt).encrypt(json.dumps(payload).encode()).decode()}
    name = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as handle:
            name = handle.name
            os.fchmod(handle.fileno(), 0o600)
            json.dump(data, handle)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        if name and os.path.exists(name):
            os.unlink(name)


def load(path: Path, passphrase: str) -> dict:
    if path.is_symlink():
        raise ValueError("Vault path must not be a symbolic link.")
    data = json.loads(path.read_text())
    if data.get("version") != 1:
        raise ValueError("Unsupported credential vault version.")
    try:
        return json.loads(_cipher(passphrase, base64.b64decode(data["salt"])).decrypt(data["ciphertext"]))
    except InvalidToken as exc:
        raise ValueError("Could not unlock Telegram credentials.") from exc
