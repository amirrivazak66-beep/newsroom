import json
import os
from pathlib import Path
import tempfile
import unittest
from bot.telegram_reader import vault
from bot.telegram_reader.__main__ import channel_username


class ReaderSecurityTests(unittest.TestCase):
    def test_encrypted_round_trip_and_private_permissions(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "state" / "credentials.enc.json"
            payload = {"api_id": 12345, "api_hash": "a" * 32, "session": "mock-authorized-session"}
            vault.save(path, payload, "a long local passphrase")
            self.assertEqual(vault.load(path, "a long local passphrase"), payload)
            self.assertNotIn(payload["session"], path.read_text())
            self.assertNotIn(payload["api_hash"], path.read_text())
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
            with self.assertRaises(ValueError):
                vault.load(path, "wrong local passphrase")

    def test_tampered_vault_is_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "state" / "credentials.enc.json"
            vault.save(path, {"session": "secret"}, "a long local passphrase")
            stored = json.loads(path.read_text())
            stored["ciphertext"] = stored["ciphertext"][:-6] + "AAAAAA"
            path.write_text(json.dumps(stored))
            with self.assertRaises(ValueError):
                vault.load(path, "a long local passphrase")

    def test_source_validation(self):
        self.assertEqual(channel_username("@channel_name"), "channel_name")
        self.assertEqual(channel_username("https://t.me/channel_name"), "channel_name")
        for value in ["https://evil.example/abcde", "../private", "+123456789", "t.me/+invite"]:
            with self.assertRaises(ValueError):
                channel_username(value)

    def test_symlink_vault_is_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / "target"
            target.write_text("untouched")
            link = Path(root) / "link"
            link.symlink_to(target)
            with self.assertRaises(ValueError):
                vault.save(link, {"session": "secret"}, "a long local passphrase")
            self.assertEqual(target.read_text(), "untouched")


if __name__ == "__main__":
    unittest.main()
