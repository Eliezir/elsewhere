from contextlib import redirect_stdout
import http.client
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import phone_presence as phone

HOME = phone.Place(0, 0, 10)
GOOD = {"latitude": 0, "longitude": 0, "accuracy": 10, "provider": "gps", "elapsedMs": 100}
TOKEN = "ab" * 32


class PhonePresenceTests(unittest.TestCase):
    def test_near_and_far_require_accuracy_margins(self):
        self.assertEqual(phone.classify(HOME, phone.Place(0, 0.0005, 25)), "home")
        self.assertEqual(phone.classify(HOME, phone.Place(0, 0.0036, 15)), "away")
        self.assertEqual(phone.classify(HOME, phone.Place(0, 0.001, 60)), "unknown")
        self.assertEqual(phone.classify(HOME, phone.Place(0, 0.003, 70)), "unknown")

    def test_distance_handles_antimeridian_without_false_away(self):
        self.assertEqual(phone.classify(phone.Place(0, 179.9998, 10), phone.Place(0, -179.9998, 10)), "home")

    def test_timestamp_comes_from_fix_age(self):
        fix = phone.decode_fix(GOOD, 9500, 10000, 500)
        self.assertIsNotNone(fix)
        self.assertEqual(fix.observed_at_ms, 9400)

    def test_cached_clock_changed_imprecise_or_malformed_fixes_fail_closed(self):
        rejected = [
            (dict(GOOD, elapsedMs=30001), 97000, 100000, 3000),
            (dict(GOOD, elapsedMs=30000), 97000, 100000, 3000),
            (dict(GOOD, elapsedMs=False), 97000, 100000, 3000),
            (dict(GOOD, accuracy=75.1), 97000, 100000, 3000),
            (dict(GOOD, latitude=float("nan")), 97000, 100000, 3000),
            (dict(GOOD, longitude=181), 97000, 100000, 3000),
            (dict(GOOD, API_ERROR="permission"), 97000, 100000, 3000),
            (dict(GOOD, provider="passive"), 97000, 100000, 3000),
            (GOOD, 97000, 100000, 77),
            ([], 97000, 100000, 3000),
        ]
        for raw, started, finished, elapsed in rejected:
            with self.subTest(raw=raw):
                self.assertIsNone(phone.decode_fix(raw, started, finished, elapsed))
        for field in ("latitude", "longitude", "provider", "accuracy", "elapsedMs"):
            self.assertIsNone(phone.decode_fix({k: v for k, v in GOOD.items() if k != field}, 97000, 100000, 3000))

    def test_home_reference_is_private_atomic_and_has_no_history(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "elsewhere" / "home.json"
            phone.write_home(HOME, path)
            self.assertEqual(phone.read_home(path), HOME)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            phone.write_home(phone.Place(1, 2, 3), path)
            self.assertEqual(set(json.loads(path.read_bytes())), {"version", "latitude", "longitude", "accuracy"})
            self.assertEqual([path], list(path.parent.iterdir()))
            path.write_text('{"version":1}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Home reference unavailable"):
                phone.read_home(path)

    def test_only_explicit_tailscale_https_endpoint_is_valid(self):
        self.assertEqual(phone.parse_endpoint("https://pc.my-tailnet.ts.net:8443/v1/presence"), ("pc.my-tailnet.ts.net", 8443))
        for value in ("http://pc.ts.net", "https://pc.ts.net.example.org", "https://pc.ts.net@wherever.org",
                      "https://pc.ts.net/other", "https://pc.ts.net?v=1", "https://pc.ts.net:0",
                      "https://pc.ts.net:65537", "https://pc.ts.net/#host", "https://pc. ts.net"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                phone.parse_endpoint(value)

    def test_https_transport_sends_exact_coarse_payload_with_no_retry_redirect(self):
        calls = []
        class Redirect:
            status = 302
        class Connection:
            def request(self, method, path, *, body, headers):
                calls.append((method, path, json.loads(body), headers))
            def getresponse(self):
                return Redirect()
            def close(self):
                calls.append("closed")
        def open_connection(host, port, *, timeout, context):
            self.assertEqual((host, port, timeout), ("pc.example.ts.net", 443, 5))
            self.assertTrue(context.check_hostname)
            self.assertGreaterEqual(context.verify_mode, 2)
            return Connection()
        self.assertEqual(phone.send_report(("pc.example.ts.net", 443), TOKEN, "home", 1234, connect=open_connection), 302)
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0][:3], ("POST", "/v1/presence", {"state": "home", "observedAtMs": 1234}))
        self.assertEqual(calls[0][3]["Authorization"], "Bearer " + TOKEN)
        self.assertEqual(calls[-1], "closed")

    def test_unavailable_fix_publishes_unknown_not_previous_state(self):
        with patch.object(phone, "read_fix", return_value=None), patch.object(phone, "wall_ms", return_value=146), patch.object(phone, "send_report", return_value=204) as send:
            self.assertEqual(phone.report_once(HOME, ("pc.example.ts.net", 443), TOKEN), 204)
            send.assert_called_once_with(("pc.example.ts.net", 443), TOKEN, "unknown", 146)

    def test_known_fix_sends_observation_timestamp(self):
        with patch.object(phone, "read_fix", return_value=phone.Fix(HOME, 128)), patch.object(phone, "wall_ms", return_value=146), patch.object(phone, "send_report", return_value=204) as send:
            self.assertEqual(phone.report_once(HOME, ("pc.example.ts.net", 443), TOKEN), 204)
            send.assert_called_once_with(("pc.example.ts.net", 443), TOKEN, "home", 128)

    def test_revoked_key_stops_sender_without_leaking_token_or_location(self):
        class Arguments:
            endpoint = "https://pc.example.ts.net"
            once = False
        with (patch.object(phone, "read_home", return_value=HOME), patch.object(phone, "interactive_key", return_value=TOKEN),
              patch.object(phone, "report_once", return_value=401) as call, redirect_stdout(io.StringIO()) as output):
            self.assertEqual(phone.start_sender(Arguments()), 1)
        call.assert_called_once()
        self.assertNotIn(TOKEN, output.getvalue())
        self.assertNotIn("longitude", output.getvalue())
        self.assertNotIn("latitude", output.getvalue())

    def test_transient_transport_errors_do_not_include_diagnostic_details(self):
        class Arguments:
            endpoint = "https://pc.example.ts.net"
            once = True
        with (patch.object(phone, "read_home", return_value=HOME), patch.object(phone, "interactive_key", return_value=TOKEN),
              patch.object(phone, "report_once", side_effect=http.client.HTTPException("fixture sensitive network details")),
              redirect_stdout(io.StringIO()) as output):
            self.assertEqual(phone.start_sender(Arguments()), 1)
        self.assertNotIn("fixture sensitive", output.getvalue())
        self.assertNotIn(TOKEN, output.getvalue())


if __name__ == "__main__":
    unittest.main()
