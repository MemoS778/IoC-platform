import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import requests

from modules.providers import fetch, result
from services.analysis import analyze
from storage.database import Database
from utils.indicators import parse_indicator
from utils.reports import export_csv, export_json


class IndicatorTests(unittest.TestCase):
    def test_normalization(self):
        self.assertEqual(parse_indicator(" EXAMPLE.COM. ").value, "example.com")
        self.assertEqual(parse_indicator("example[.]com").value, "example.com")
        self.assertEqual(parse_indicator("2001:4860:4860::8888").kind, "ip")
        self.assertEqual(parse_indicator("örnek.com").value, "xn--rnek-4qa.com")
        for length, algorithm in ((32, "MD5"), (40, "SHA1"), (64, "SHA256")):
            self.assertEqual(parse_indicator("A" * length).algorithm, algorithm)

    def test_invalid_inputs(self):
        for value in ("", "999.1.1.1", "https://example.com", "-bad.com", "example..com", "example.com..", "localhost", "a" * 63, "fe80::1%eth0"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_indicator(value)

    def test_nonpublic_ips(self):
        for value in ("127.0.0.1", "192.168.1.1", "203.0.113.10", "224.0.0.1", "::1"):
            self.assertFalse(parse_indicator(value).is_public_ip)


class ProviderTests(unittest.TestCase):
    @patch("modules.providers.requests.get")
    def test_internetdb_distinguishes_missing_fields(self, get):
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {"ip": "1.1.1.1", "ports": []}
        item = fetch("internetdb", parse_indicator("1.1.1.1"))
        self.assertEqual(item["status"], "ok")
        self.assertEqual(item["data"]["ports"], [])
        self.assertIsNone(item["data"]["vulns"])

    @patch("modules.providers.requests.get")
    def test_http_failure_states(self, get):
        for status, expected in ((404, "not_found"), (401, "unauthorized"), (403, "unauthorized"), (429, "rate_limited"), (503, "error")):
            get.return_value = Mock(status_code=status, headers={"Retry-After": "120"})
            item = fetch("internetdb", parse_indicator("1.1.1.1"))
            self.assertEqual(item["status"], expected)
        self.assertEqual(item["data"], {})
        get.side_effect = requests.Timeout()
        self.assertEqual(fetch("internetdb", parse_indicator("1.1.1.1"))["status"], "timeout")

    @patch("modules.providers.requests.get")
    def test_malformed_response(self, get):
        get.return_value = Mock(status_code=200)
        for data in ([], {"ip": "1.1.1.1", "ports": "443"}, {"ip": "1.1.1.1", "ports": [70000]}, {"ip": "8.8.8.8"}):
            get.return_value.json.return_value = data
            self.assertEqual(fetch("internetdb", parse_indicator("1.1.1.1"))["status"], "invalid_response")
        get.return_value.json.side_effect = requests.exceptions.JSONDecodeError("Invalid", "x", 0)
        self.assertNotEqual(fetch("internetdb", parse_indicator("1.1.1.1"))["status"], "ok")

    @patch("modules.providers.requests.get")
    def test_virustotal_resources_and_no_key_in_result(self, get):
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {"data": {"attributes": {"last_analysis_stats": {"malicious": 2, "undetected": 60}, "last_analysis_date": 1700000000}}}
        for value, resource in (("1.1.1.1", "ip_addresses"), ("example.com", "domains"), ("a" * 64, "files")):
            obj = get.return_value.json.return_value["data"]
            obj.update(id=value, type={"ip_addresses": "ip_address", "domains": "domain", "files": "file"}[resource])
            item = fetch("virustotal", parse_indicator(value), "test-secret")
            self.assertEqual(item["status"], "ok")
            self.assertIn(resource, get.call_args.args[0])
            self.assertEqual(get.call_args.kwargs["headers"]["x-apikey"], "test-secret")
            self.assertNotIn("test-secret", json.dumps(item))

    @patch("modules.providers.requests.get")
    def test_abuseipdb(self, get):
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {"data": {"ipAddress": "1.1.1.1", "abuseConfidenceScore": 42, "totalReports": 3}}
        item = fetch("abuseipdb", parse_indicator("1.1.1.1"), "secret")
        self.assertEqual(item["data"]["abuseConfidenceScore"], 42)
        self.assertEqual(get.call_args.kwargs["params"]["maxAgeInDays"], 90)
        get.return_value.json.return_value["data"]["abuseConfidenceScore"] = 101
        self.assertEqual(fetch("abuseipdb", parse_indicator("1.1.1.1"), "secret")["status"], "invalid_response")


class AnalysisTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "test.db"
        self.db = Database(self.path)

    @patch("services.analysis.fetch")
    def test_cache_persistence_notes_exports_delete(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": [443]})
        first = analyze("1.1.1.1", ["internetdb"], {}, self.db)
        second = analyze("1.1.1.1", ["internetdb"], {}, Database(self.path))
        self.assertNotEqual(first, second)
        self.assertEqual(fetch_mock.call_count, 1)
        self.assertTrue(self.db.get(second)["report"]["sources"][0]["cached"])
        self.db.update(first, "İnceleniyor", "=test", "incident-1")
        record = Database(self.path).get(first)
        self.assertEqual(record["notes"], "=test")
        self.assertEqual(len(self.db.list(query="incident-1", state="İnceleniyor")), 1)
        self.assertEqual(json.loads(export_json(record))["review"]["notes"], "=test")
        self.assertIn("'=test", export_csv(record))
        self.db.delete(first)
        self.assertIsNone(self.db.get(first))
        self.assertEqual(self.db.stats()["total"], 1)

    @patch("services.analysis.fetch")
    def test_missing_key_and_partial_results(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": []})
        analysis_id = analyze("1.1.1.1", ["internetdb", "virustotal"], {}, self.db)
        report = self.db.get(analysis_id)["report"]
        self.assertEqual(report["status"], "partial")
        self.assertEqual(report["sources"][1]["status"], "missing_key")
        self.assertIsNone(report["risk_score"])
        self.assertEqual(fetch_mock.call_count, 1)

    @patch("services.analysis.fetch")
    def test_local_rate_limit_survives_restart_and_force(self, fetch_mock):
        fetch_mock.return_value = result("virustotal", "ok", data={})
        analyze("example.com", ["virustotal"], {"virustotal": "test-key"}, self.db)
        analysis_id = analyze("example.org", ["virustotal"], {"virustotal": "test-key"}, Database(self.path), force=True)
        self.assertEqual(self.db.get(analysis_id)["report"]["sources"][0]["status"], "rate_limited")
        self.assertEqual(fetch_mock.call_count, 1)

    @patch("services.analysis.fetch")
    def test_domains_only_use_applicable_sources(self, fetch_mock):
        analysis_id = analyze("example.com", ["internetdb", "virustotal", "abuseipdb"], {}, self.db)
        sources = self.db.get(analysis_id)["report"]["sources"]
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0]["provider"], "virustotal")
        fetch_mock.assert_not_called()

    @patch("services.analysis.fetch")
    def test_no_calls_for_private_or_no_selected_sources(self, fetch_mock):
        for raw, selected in (("127.0.0.1", ["internetdb"]), ("1.1.1.1", []), ("example.com", ["internetdb"])):
            with self.assertRaises(ValueError):
                analyze(raw, selected, {}, self.db)
        fetch_mock.assert_not_called()

    def test_expired_cache_and_daily_limit(self):
        self.db.cache("expired", {"status": "ok"}, -1)
        self.assertIsNone(self.db.cached("expired"))
        self.assertIsNone(self.db.reserve("test", 0, 1))
        self.assertIn("günlük", self.db.reserve("test", 0, 1))


if __name__ == "__main__":
    unittest.main()
