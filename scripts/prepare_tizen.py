"""Prepare a Samsung TV launcher for the address of a running Frame server."""

import argparse
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "apps" / "tizen"
OUTPUT = ROOT / ".data" / "tizen" / "Frame"
HOST_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.ASCII | re.IGNORECASE)


def server_origin(address: str) -> tuple[str, str]:
    server = urlsplit(address)
    hostname = server.hostname
    port = server.port
    if (
        server.scheme not in {"http", "https"}
        or hostname is None
        or len(hostname) > 253
        or not all(HOST_LABEL.fullmatch(label) for label in hostname.split("."))
        or server.netloc.lower() != (f"{hostname}:{port}" if port is not None else hostname)
        or server.path not in {"", "/"}
        or server.query
        or server.fragment
        or re.search(r"[\s?#]", address)
    ):
        raise ValueError("Use the server origin, such as http://192.168.1.10 or http://frame:8080.")
    return f"{server.scheme}://{server.netloc.lower()}", hostname


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", help="Frame server origin on your LAN")
    args = parser.parse_args()
    try:
        origin, host = server_origin(args.server)
    except ValueError as error:
        parser.error(str(error))

    OUTPUT.mkdir(parents=True, exist_ok=True)
    config = (SOURCE / "config.xml.in").read_text(encoding="utf-8")
    (OUTPUT / "config.xml").write_text(
        config.replace("@HOST@", host).replace("@ORIGIN@", origin), encoding="utf-8"
    )
    index = (SOURCE / "index.html.in").read_text(encoding="utf-8")
    (OUTPUT / "index.html").write_text(
        index.replace("@DISPLAY_URL@", f"{origin}/display"), encoding="utf-8"
    )
    shutil.copyfile(SOURCE / "launcher.js", OUTPUT / "launcher.js")
    shutil.copyfile(SOURCE / "icon.png", OUTPUT / "icon.png")
    print(f"Prepared Frame for {origin}/display in {OUTPUT}")


if __name__ == "__main__":
    main()
