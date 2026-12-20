#!/usr/bin/env python3
"""Opt-in Android location-to-presence sender. Never sends or logs coordinates."""

import argparse
from dataclasses import dataclass
from getpass import GetPassWarning, getpass
import http.client
import json
import math
import os
from pathlib import Path
import re
import shutil
import ssl
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
import warnings

PATH = "/v1/presence"
TOKEN = re.compile(r"[0-9a-f]{64}\Z")
HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+ts\.net\Z")
HOME_RADIUS_M = 125
AWAY_RADIUS_M = 300
MAX_FIX_ACCURACY_M = 75
MAX_HOME_ACCURACY_M = 35
MAX_FIX_AGE_MS = 30_000
TICK_SECONDS = 60
FIX_TIMEOUT_SECONDS = 35
CONFIG_PATH = Path.home() / ".config" / "elsewhere" / "phone-home-v1.json"


@dataclass(frozen=True, repr=False)
class Place:
    latitude: float
    longitude: float
    accuracy_m: float


@dataclass(frozen=True, repr=False)
class Fix:
    place: Place
    observed_at_ms: int


def bounded_number(value, minimum, maximum):
    if type(value) not in (int, float) or not minimum <= value <= maximum:
        raise ValueError("Invalid location fields.")
    return float(value)


def decode_place(data, max_accuracy):
    return Place(
        bounded_number(data["latitude"], -90, 90),
        bounded_number(data["longitude"], -180, 180),
        bounded_number(data["accuracy"], 0.1, max_accuracy),
    )


def decode_fix(data, started_wall_ms, finished_wall_ms, elapsed_monotonic_ms):
    """Use Termux's measured age, not command completion, as the report time."""
    if (not isinstance(data, dict) or data.get("provider") != "gps"
            or "API_ERROR" in data
            or abs(finished_wall_ms - started_wall_ms - elapsed_monotonic_ms) > 2_000):
        return None
    try:
        age_ms = data["elapsedMs"]
        if type(age_ms) is not int or age_ms < 0 or elapsed_monotonic_ms < 0 or age_ms + elapsed_monotonic_ms > MAX_FIX_AGE_MS:
            return None
        if finished_wall_ms - age_ms < started_wall_ms - 1_000:
            return None
        # Android reports age when it serializes the reply. Budget the full
        # command transit time so delivery lag cannot make an old fix newer.
        observed_at_ms = min(started_wall_ms, finished_wall_ms - elapsed_monotonic_ms) - age_ms
        return Fix(decode_place(data, MAX_FIX_ACCURACY_M), observed_at_ms)
    except (ValueError, KeyError, TypeError):
        return None


def wall_ms():
    return time.time_ns() // 1_000_000


def read_fix():
    start_wall, start_mono = wall_ms(), time.monotonic_ns()
    try:
        result = subprocess.run(
            ["termux-location", "-p", "gps", "-r", "once"],
            capture_output=True, check=True, timeout=FIX_TIMEOUT_SECONDS,
        )
        now_wall = wall_ms()
        elapsed = (time.monotonic_ns() - start_mono) // 1_000_000
        if len(result.stdout) > 4_096:
            return None
        return decode_fix(json.loads(result.stdout), start_wall, now_wall, elapsed)
    except (OSError, subprocess.SubprocessError, UnicodeError, json.JSONDecodeError, RecursionError):
        return None


def distance_m(home, fix):
    rad = math.radians
    sin = math.sin
    haversine = sin(rad(fix.latitude - home.latitude) / 2) ** 2 + (
        math.cos(rad(home.latitude)) * math.cos(rad(fix.latitude))
        * sin(rad(fix.longitude - home.longitude) / 2) ** 2
    )
    return 2 * 6_371_000 * math.asin(math.sqrt(min(1, max(0, haversine))))


def classify(home, fix):
    distance = distance_m(home, fix)
    margin = home.accuracy_m + fix.accuracy_m
    if distance + margin <= HOME_RADIUS_M:
        return "home"
    if distance - margin >= AWAY_RADIUS_M:
        return "away"
    return "unknown"


def read_home(path=CONFIG_PATH):
    try:
        with path.open("rb") as stream:
            raw = stream.read(1025)
        data = json.loads(raw)
        if len(raw) > 1024 or type(data) is not dict or set(data) != {"version", "latitude", "longitude", "accuracy"} or type(data["version"]) is not int or data["version"] != 1:
            raise ValueError()
        return decode_place(data, MAX_HOME_ACCURACY_M)
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
        raise ValueError("Home reference unavailable. Run set-home while at home.") from error


def write_home(place, path=CONFIG_PATH):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # mkstemp creates a private file; publish atomically so an interruption leaves the old value.
    descriptor, name = tempfile.mkstemp(prefix=".phone-home-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            json.dump({"version": 1, "latitude": place.latitude, "longitude": place.longitude, "accuracy": place.accuracy_m}, output)
            output.flush()
            os.fsync(output.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def parse_endpoint(value):
    if any(ord(char) <= 32 or ord(char) >= 127 for char in value):
        raise ValueError("Use a private HTTPS .ts.net URL for your Windows PC.")
    parts = urlsplit(value)
    host = parts.hostname or ""
    if (parts.scheme != "https" or not HOST.fullmatch(host) or parts.username is not None
            or parts.password is not None or parts.path not in ("", "/", PATH)
            or parts.query or parts.fragment or len(host) > 253):
        raise ValueError("Use a private HTTPS .ts.net URL for your Windows PC.")
    port = parts.port if parts.port is not None else 443
    if port == 0:
        raise ValueError("Invalid HTTPS port.")
    return host, port


def send_report(endpoint, token, state, observed_at_ms, connect=http.client.HTTPSConnection):
    if not TOKEN.fullmatch(token):
        raise ValueError("Invalid pairing key.")
    if state not in ("home", "away", "unknown") or type(observed_at_ms) is not int:
        raise ValueError("Invalid presence report.")
    # HTTPSConnection verifies CA and host, bypasses environment proxies, and never follows redirects.
    connection = connect(endpoint[0], endpoint[1], timeout=5, context=ssl.create_default_context())
    try:
        connection.request("POST", PATH, body=json.dumps({"state": state, "observedAtMs": observed_at_ms}, separators=(",", ":")).encode("ascii"),
                           headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "Connection": "close"})
        return connection.getresponse().status
    finally:
        connection.close()


def report_once(home, endpoint, token):
    fix = read_fix()
    state = "unknown" if fix is None else classify(home, fix.place)
    observed_at = wall_ms() if fix is None else fix.observed_at_ms
    return send_report(endpoint, token, state, observed_at)


def interactive_key():
    # Refuse getpass's fallback instead of displaying the bearer token in terminal input.
    with warnings.catch_warnings():
        warnings.simplefilter("error", GetPassWarning)
        token = getpass("Pairing key (not saved): ").strip()
    if not TOKEN.fullmatch(token):
        raise ValueError("Invalid pairing key.")
    return token


def start_sender(args):
    home = read_home()
    endpoint = parse_endpoint(args.endpoint or input("Private Windows HTTPS URL: ").strip())
    token = interactive_key()
    print("Sending coarse presence only. Press Ctrl+C to stop.")
    while True:
        started = time.monotonic()
        try:
            status = report_once(home, endpoint, token)
        except (OSError, http.client.HTTPException):
            status = None
        if status == 401:
            print("The pairing key was rejected. Enable phone reports in Elsewhere and pair again.")
            return 1
        if status == 204:
            # Do not emit Home/Away history into the terminal transcript.
            if args.once:
                print("Report accepted. Check the current state in Elsewhere.")
        else:
            print("Report not accepted. Elsewhere will expire the old state.")
        if args.once:
            return 0 if status == 204 else 1
        time.sleep(max(1, TICK_SECONDS - (time.monotonic() - started)))


def main():
    parser = argparse.ArgumentParser(description="Elsewhere's optional Android presence sender.")
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("set-home", help="Replace the on-phone Home reference with a precise fix at home.")
    sub.add_parser("forget-home", help="Delete the on-phone Home reference only.")
    run = sub.add_parser("run", help="Report Home/Away to the Windows app until stopped.")
    run.add_argument("--endpoint", help="Private Windows Tailscale HTTPS URL; otherwise prompt.")
    run.add_argument("--once", action="store_true", help="Send one report to test pairing.")
    args = parser.parse_args()
    try:
        if args.action == "forget-home":
            CONFIG_PATH.unlink(missing_ok=True)
            print("Home reference removed.")
            return 0
        if shutil.which("termux-location") is None:
            print("Install the Termux:API app and termux-api package before using this sender.")
            return 1
        if args.action == "set-home":
            fix = read_fix()
            if fix is None or fix.place.accuracy_m > MAX_HOME_ACCURACY_M:
                print("No sufficiently precise fresh GPS reading. Move near a window and try again.")
                return 1
            write_home(fix.place)
            print("Home reference saved on this phone only.")
            return 0
        return start_sender(args)
    except KeyboardInterrupt:
        print("\nPhone reporting stopped. Elsewhere will expire the old state.")
        return 0
    except ValueError as error:
        print(str(error))
        return 1
    except (EOFError, GetPassWarning):
        print("Pairing requires an interactive Termux session.")
        return 1
    except OSError:
        print("Couldn't read or update the phone configuration.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
