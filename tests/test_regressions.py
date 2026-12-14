"""İnceleme bulguları için ağ ve gerçek çalışma alanı kullanmayan kontroller."""

from datetime import datetime, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from modules.providers import fetch, result, retry_after_seconds
from services.analysis import analyze
from storage.database import Database
from ui.components import date_label
from utils.indicators import parse_indicator


class IdentityTests(unittest.TestCase):
    def test_unicode_domains_preserve_identity(self):
        self.assertEqual(parse_indicator("faß.de").value, "xn--fa-hia.de")
        self.assertNotEqual(parse_indicator("faß.de"), parse_indicator("fass.de"))
        self.assertEqual(parse_indicator("faß.de"), parse_indicator("xn--fa-hia.de"))
        self.assertEqual(parse_indicator("ÖRNEK.COM.").value, "xn--rnek-4qa.com")
        for value in ("xn--.com", "example..com", "example.com.."):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_indicator(value)

    @patch("modules.providers.requests.get")
    def test_vt_rejects_mismatched_or_missing_identity(self, get):
        get.return_value = Mock(status_code=200)
        cases = [
            ("example.com", {"id": "other.example", "type": "domain", "attributes": {}}),
            ("example.com", {"id": "example.com", "type": "file", "attributes": {}}),
            ("example.com", {"attributes": {}}),
            ("1.1.1.1", {"id": "8.8.8.8", "type": "ip_address", "attributes": {}}),
            ("a" * 32, {"id": "c" * 64, "type": "file", "attributes": {"md5": "b" * 32}}),
            ("a" * 64, {"id": "a" * 64, "type": "file", "attributes": {"sha256": "b" * 64}}),
        ]
        for value, obj in cases:
            with self.subTest(value=value, obj=obj):
                get.return_value.json.return_value = {"data": obj}
                self.assertEqual(fetch("virustotal", parse_indicator(value), "fake")["status"], "invalid_response")

    @patch("modules.providers.requests.get")
    def test_vt_accepts_canonical_hash_and_ip_variants(self, get):
        get.return_value = Mock(status_code=200)
        for length, field in ((32, "md5"), (40, "sha1"), (64, "sha256")):
            digest = "a" * length
            canonical = "a" * 64 if length == 64 else "c" * 64
            get.return_value.json.return_value = {"data": {
                "id": canonical, "type": "file", "attributes": {field: digest, "sha256": canonical}}}
            self.assertEqual(fetch("virustotal", parse_indicator(digest), "fake")["status"], "ok")
        get.return_value.json.return_value = {"data": {
            "id": "2001:4860:4860:0:0:0:0:8888", "type": "ip_address", "attributes": {}}}
        self.assertEqual(fetch("virustotal", parse_indicator("2001:4860:4860::8888"), "fake")["status"], "ok")

    @patch("modules.providers.requests.get")
    def test_unknown_provider_never_sends_request(self, get):
        with self.assertRaises(ValueError):
            fetch("typo", parse_indicator("1.1.1.1"))
        get.assert_not_called()


class TimeTests(unittest.TestCase):
    def test_retry_after_formats(self):
        now = datetime(2026, 10, 25, 12, tzinfo=timezone.utc)
        for value, expected in (("120", 120), ("172800", 172800), ("0", 0),
                                ("Sun, 25 Oct 2026 13:00:00 GMT", 3600),
                                ("Sun, 25 Oct 2026 11:00:00 GMT", 0),
                                ("invalid", 60), ("-10", 60), (None, 60)):
            with self.subTest(value=value):
                self.assertEqual(retry_after_seconds(value, now), expected)

    def test_date_labels_convert_offsets_and_mark_naive_times(self):
        self.assertEqual(date_label("2026-10-25T12:00:00+03:00"), "25.10.2026 09:00 UTC")
        self.assertEqual(date_label("2026-10-25T09:00:00Z"), "25.10.2026 09:00 UTC")
        self.assertIn("saat dilimi belirtilmedi", date_label("2026-10-25T12:00:00"))


class StorageRegressionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Database(Path(temp.name) / "test.db")

    def test_pagination_reaches_every_record_with_identical_timestamps(self):
        ids = {self.db.save({"indicator": {"value": "example.com", "type": "domain"},
                             "created_at": "2026-10-25T12:00:00+00:00"}) for _ in range(250)}
        found = [r["id"] for offset in range(0, 250, 50)
                 for r in self.db.list(query="example", limit=50, offset=offset)]
        self.assertEqual(self.db.count(query="example"), 250)
        self.assertEqual(len(found), 250)
        self.assertEqual(set(found), ids)

    def test_turkish_search_preserves_original_tags(self):
        key = self.db.save({"indicator": {"value": "example.com", "type": "domain"}, "created_at": "now"})
        self.db.update(key, "Yeni", "", "ŞÜPHELİ IŞIK")
        for query in ("şüpheli", "ŞÜPHELİ", "ışık", "IŞIK", "işik"):
            self.assertEqual(self.db.count(query=query), 1)
            self.assertEqual(self.db.list(query=query)[0]["id"], key)
        self.assertEqual(self.db.get(key)["tags"], "ŞÜPHELİ IŞIK")

    @patch("services.analysis.fetch")
    def test_connection_checks_keep_cache_and_quota_without_history(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": []})
        report = analyze("1.1.1.1", ["internetdb"], {}, self.db, persist=False)
        self.assertEqual(report["sources"][0]["status"], "ok")
        self.assertEqual(self.db.stats()["total"], 0)
        key = analyze("1.1.1.1", ["internetdb"], {}, self.db)
        self.assertTrue(self.db.get(key)["report"]["sources"][0]["cached"])
        self.assertEqual(fetch_mock.call_count, 1)
        forced = analyze("1.1.1.1", ["internetdb"], {}, self.db, force=True, persist=False)
        self.assertEqual(forced["sources"][0]["status"], "rate_limited")

    @patch("services.analysis.fetch")
    @patch("storage.database.time.time")
    def test_server_wait_persists_across_restarts(self, clock, fetch_mock):
        clock.return_value = 1000
        fetch_mock.return_value = {**result("internetdb", "rate_limited"), "retry_after": 3600}
        analyze("1.1.1.1", ["internetdb"], {}, self.db)
        clock.return_value = 1100
        key = analyze("8.8.8.8", ["internetdb"], {}, Database(self.db.path), force=True)
        self.assertEqual(self.db.get(key)["report"]["sources"][0]["status"], "rate_limited")
        self.assertEqual(fetch_mock.call_count, 1)

    @patch("services.analysis.fetch")
    @patch("storage.database.time.time")
    def test_unicode_and_ascii_domains_have_separate_caches(self, clock, fetch_mock):
        clock.return_value = 1000
        fetch_mock.return_value = result("virustotal", "ok")
        analyze("faß.de", ["virustotal"], {"virustotal": "fake"}, self.db)
        clock.return_value = 1020
        analyze("fass.de", ["virustotal"], {"virustotal": "fake"}, self.db)
        third = analyze("xn--fa-hia.de", ["virustotal"], {"virustotal": "fake"}, self.db)
        self.assertTrue(self.db.get(third)["report"]["sources"][0]["cached"])
        self.assertEqual(fetch_mock.call_count, 2)


if __name__ == "__main__":
    unittest.main()
