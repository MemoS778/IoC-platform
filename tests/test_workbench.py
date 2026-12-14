"""Workbench karar dili, artımlı sorgu ve arşiv davranışı."""
from datetime import date, datetime, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from modules.providers import result
from services.analysis import analyze
from storage.database import Database
from utils.evidence import evidence_summary, source_finding


class EvidenceTests(unittest.TestCase):
    def test_missing_zero_not_found_and_failure_are_distinct(self):
        missing = result("virustotal", "ok", data={"stats": {}})
        zero = result("virustotal", "ok", data={"stats": {"malicious": 0, "suspicious": 0}})
        partial = result("virustotal", "ok", data={"stats": {"malicious": 0}})
        self.assertIn("bildirilmedi", source_finding(missing))
        self.assertIn("güvenli olduğu anlamına gelmez", source_finding(zero))
        self.assertNotIn("Zararlı/şüpheli tespit bildirilmedi", source_finding(partial))
        self.assertIn("kayıt yok", source_finding(result("virustotal", "not_found")))
        self.assertIn("veri alınamadı", source_finding(result("virustotal", "timeout")))
        summary = evidence_summary([missing, result("abuseipdb", "timeout")])
        self.assertIn("1 veri alındı", summary["coverage"])
        self.assertIn("1 sorgulanamadı", summary["coverage"])
        self.assertFalse(summary["risk"])

    def test_differing_measurements_do_not_produce_a_score(self):
        sources = [result("virustotal", "ok", data={"stats": {"malicious": 4, "suspicious": 1, "harmless": 3}}),
                   result("abuseipdb", "ok", data={"totalReports": 0}),
                   result("internetdb", "ok", data={"ports": [443]})]
        summary = evidence_summary(sources)
        self.assertEqual(len(summary["differences"]), 2)
        self.assertTrue(summary["risk"])
        self.assertNotIn("score", summary)
        self.assertIn("yerel", summary["actions"][0])
        self.assertIn("zararlılık hükmü vermez", source_finding(sources[-1]))

    def test_missing_abuse_fields_are_not_zero_findings(self):
        summary = evidence_summary([result("abuseipdb", "ok", data={"totalReports": None})])
        self.assertFalse(summary["risk"])
        self.assertIn("yeterli tespit bilgisi yok", summary["headline"])


class QueryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Database(Path(temp.name) / "test.db")

    @patch("services.analysis.fetch")
    def test_callback_shows_first_result_before_next_source_is_called(self, fetch):
        events = []
        def response(provider, indicator, key):
            events.append("fetch:" + provider)
            return result(provider, "ok", data={"ports": []})
        fetch.side_effect = response
        callback = lambda item: events.append("result:" + item["provider"])
        analyze("1.1.1.1", ["internetdb", "abuseipdb"], {"abuseipdb": "fake"}, self.db, on_source_result=callback)
        self.assertEqual(events, ["fetch:internetdb", "result:internetdb", "fetch:abuseipdb", "result:abuseipdb"])
        events.clear()
        analyze("1.1.1.1", ["internetdb", "virustotal"], {}, self.db, on_source_result=callback)
        self.assertEqual(events, ["result:internetdb", "result:virustotal"])

    @patch("services.analysis.fetch")
    def test_rate_limit_exposes_real_deadline(self, fetch):
        fetch.return_value = {**result("internetdb", "rate_limited"), "retry_after": 120}
        key = analyze("1.1.1.1", ["internetdb"], {}, self.db)
        item = self.db.get(key)["report"]["sources"][0]
        self.assertEqual(item["limit_reason"], "source")
        self.assertGreater(datetime.fromisoformat(item["retry_at"]), datetime.now(timezone.utc))
        key = analyze("1.1.1.1", ["internetdb"], {}, self.db, force=True)
        self.assertIn("retry_at", self.db.get(key)["report"]["sources"][0])

    def test_filters_sort_and_count_cover_whole_history(self):
        for i in range(250):
            self.db.save({"indicator": {"value": f"host-{i:03}.example", "type": "domain"},
                          "created_at": "2026-10-26T23:00:00+00:00" if i >= 100 else "2026-10-25T23:00:00+00:00",
                          "status": "partial" if i % 2 else "complete"})
        filters = dict(date_from=date(2026, 10, 26), date_to=date(2026, 10, 26), result_status="partial")
        self.assertEqual(self.db.count(**filters), 75)
        first = self.db.list(limit=50, sort="indicator", **filters)
        second = self.db.list(limit=50, offset=50, sort="indicator", **filters)
        self.assertEqual(first[0]["indicator"], "host-101.example")
        self.assertEqual(second[-1]["indicator"], "host-249.example")
        self.assertEqual(self.db.count(exact_indicator="host-101.example"), 1)
        self.assertEqual(self.db.list(sort="oldest")[0]["created_at"], "2026-10-25T23:00:00+00:00")
        with self.assertRaises(ValueError):
            self.db.list(sort="indicator; DROP TABLE analyses")
        # UTC inclusive end day, even if a stored record uses a different offset.
        self.db.save({"indicator": {"value": "offset.example", "type": "domain"},
                      "created_at": "2026-10-27T01:00:00+03:00", "status": "partial"})
        self.assertEqual(self.db.count(**filters), 76)


if __name__ == "__main__":
    unittest.main()
