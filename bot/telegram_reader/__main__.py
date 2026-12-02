"""Secure one-off MTProto login and read-only connectivity check.

There is intentionally no cron, AI generation, channel join or publishing here.
"""
from __future__ import annotations
import argparse
import asyncio
import getpass
import json
import os
from pathlib import Path
import re
import sys
from . import vault


def channel_username(value: str) -> str:
    value = re.sub(r"^https://t\.me/", "", value.strip()).lstrip("@").rstrip("/")
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{4,31}", value):
        raise ValueError("Use a public channel username, such as @channel_name.")
    return value


def passphrase(confirm: bool = False) -> str:
    value = os.getenv("TELEGRAM_READER_PASSPHRASE")
    if value is None:
        if not sys.stdin.isatty():
            raise ValueError("Use a private interactive terminal or hosting secret for the vault passphrase.")
        value = getpass.getpass("Local vault passphrase (12+ characters): ")
        if confirm and value != getpass.getpass("Confirm passphrase: "):
            raise ValueError("Passphrases do not match.")
    if len(value) < 12:
        raise ValueError("Use a passphrase of at least 12 characters.")
    return value


async def run(args: argparse.Namespace) -> None:
    path = Path(args.state_dir).expanduser() / "credentials.enc.json"
    if args.command == "configure":
        if path.exists():
            raise ValueError("Credentials already exist; do not overwrite an authorized session.")
        if not sys.stdin.isatty():
            raise ValueError("Configure credentials in a private interactive terminal.")
        api_id = getpass.getpass("Telegram API ID: ").strip()
        api_hash = getpass.getpass("Telegram API Hash: ").strip()
        if not api_id.isdigit() or int(api_id) <= 0 or not re.fullmatch(r"[0-9a-fA-F]{32}", api_hash):
            raise ValueError("Telegram API ID or API Hash format is invalid.")
        vault.save(path, {"api_id": int(api_id), "api_hash": api_hash, "session": ""}, passphrase(True))
        print("Credentials encrypted. Next run: login. No Telegram request has been sent.")
        return
    if not path.exists():
        raise ValueError("Telegram API credentials are not configured. Obtain them at https://my.telegram.org/apps first.")
    password = passphrase()
    settings = vault.load(path, password)
    from telethon import TelegramClient
    from telethon.sessions import StringSession
    from telethon.errors import SessionPasswordNeededError, FloodWaitError
    from telethon.tl.types import Channel
    # No .start(): checks and reads must never send an OTP automatically.
    client = TelegramClient(StringSession(settings.get("session", "")), settings["api_id"], settings["api_hash"],
                            connection_retries=1, request_retries=0, flood_sleep_threshold=0, timeout=15,
                            device_model="Newsroom source reader", app_version="1.0")
    try:
        await client.connect()
        authorized = await client.is_user_authorized()
        if args.command == "login":
            if not sys.stdin.isatty():
                raise ValueError("Login requires a private interactive terminal. Never send OTP or 2FA password in chat.")
            if not authorized:
                phone = getpass.getpass("Telegram phone number with country code: ").strip()
                sent = await client.send_code_request(phone)
                code = getpass.getpass("Telegram login code (hidden): ").replace(" ", "")
                try:
                    await client.sign_in(phone=phone, code=code, phone_code_hash=sent.phone_code_hash)
                except SessionPasswordNeededError:
                    await client.sign_in(password=getpass.getpass("Telegram two-step password (hidden): "))
            settings["session"] = client.session.save()
            vault.save(path, settings, password)
            print("Telegram connected. Encrypted session saved. No monitoring or publishing enabled.")
        elif not authorized:
            raise ValueError("Session is not authorized. Run login once in a private terminal.")
        elif args.command == "check":
            print(json.dumps({"connected": True, "read_only": True, "publishing_enabled": False}))
        elif args.command == "read":
            name = channel_username(args.channel)
            entity = await client.get_entity(name)
            if not isinstance(entity, Channel) or entity.megagroup:
                raise ValueError("Source must be an accessible Telegram broadcast channel.")
            posts = []
            async for message in client.iter_messages(entity, min_id=args.after_id, limit=args.limit,
                                                       reverse=bool(args.after_id)):
                if message.action:
                    continue
                posts.append({"source": "@" + name, "message_id": message.id,
                              "source_url": f"https://t.me/{name}/{message.id}",
                              "text": message.message or "", "date": message.date.isoformat(),
                              "has_photo": bool(message.photo), "has_video": bool(message.video),
                              "album_id": message.grouped_id})
            posts.sort(key=lambda row: row["message_id"])
            print(json.dumps({"posts": posts, "next_after_id": max([args.after_id] + [p["message_id"] for p in posts])}, ensure_ascii=False))
    except FloodWaitError as exc:
        raise ValueError(f"Telegram rate limit: wait at least {exc.seconds} seconds; no automatic retry performed.") from exc
    finally:
        await client.disconnect()


def main() -> int:
    parser = argparse.ArgumentParser(description="Read-only Newsroom MTProto connector")
    parser.add_argument("--state-dir", default=str(Path.home() / ".local/state/newsroom-telegram"))
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("configure", "login", "check"):
        sub.add_parser(name)
    read = sub.add_parser("read")
    read.add_argument("--channel", required=True, type=channel_username)
    read.add_argument("--after-id", type=int, default=0)
    read.add_argument("--limit", type=int, choices=range(1, 101), default=10)
    args = parser.parse_args()
    if getattr(args, "after_id", 0) < 0:
        parser.error("after-id cannot be negative")
    try:
        asyncio.run(asyncio.wait_for(run(args), timeout=240))
    except (KeyboardInterrupt, asyncio.TimeoutError):
        print("Operation interrupted; no automatic retry.", file=sys.stderr)
        return 1
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except Exception as exc:
        # Telegram exceptions can contain account information: expose only the type.
        print("Telegram operation failed: " + type(exc).__name__, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
