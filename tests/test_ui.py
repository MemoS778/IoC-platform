"""Gerçek ağ erişimi yapmadan çalışma alanının kullanıcı akışları."""

import os
import sqlite3
from datetime import date
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from streamlit.testing.v1 import AppTest

from modules.providers import result
from services.analysis import analyze
from storage.database import Database


class InterfaceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db_path = str(Path(temp.name) / "workspace.db")
        env = patch.dict(os.environ, {"IOC_DATABASE_PATH": self.db_path, "VIRUSTOTAL_API_KEY": "", "ABUSEIPDB_API_KEY": ""})
        env.start()
        self.addCleanup(env.stop)
        entrypoint = Path(__file__).resolve().parents[1] / "main.py"
        self.app = AppTest.from_file(str(entrypoint), default_timeout=15).run()
        self.assertFalse(self.app.exception)

    def navigate(self, page):
        self.app.sidebar.radio[0].set_value(page).run()
        self.assertFalse(self.app.exception)

    def button(self, label):
        return next(button for button in self.app.button if button.label == label)

    def test_navigation_and_empty_workspace(self):
        self.assertEqual(self.app.sidebar.radio[0].value, "Analiz")
        for page in ("Analiz", "Geçmiş", "Kaynaklar"):
            self.navigate(page)
        self.assertNotIn("Demo / örnek veri", self.app.sidebar.radio[0].options)

    @patch("services.analysis.fetch")
    def test_analysis_note_history_and_delete(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": [443], "hostnames": [], "cpes": None, "tags": [], "vulns": []})
        self.navigate("Analiz")
        self.app.text_input[0].set_value("1.1.1.1")
        self.button("Analizi başlat").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(fetch_mock.call_count, 1)
        self.app.text_area[0].set_value("Analist incelemesi")
        self.button("Değerlendirmeyi kaydet").click().run()
        self.assertFalse(self.app.exception)
        db = Database(self.db_path)
        analysis_id = db.list()[0]["id"]
        self.assertEqual(db.get(analysis_id)["notes"], "Analist incelemesi")
        self.assertEqual(db.stats()["total"], 1)
        self.navigate("Geçmiş")
        self.assertEqual(self.app.text_area[0].value, "Analist incelemesi")
        self.assertTrue(self.button("Bu analizi sil").disabled)
        self.app.checkbox(key=f"confirm_{analysis_id}").check().run()
        self.button("Bu analizi sil").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(db.stats()["total"], 0)

    @patch("services.analysis.fetch")
    def test_invalid_input_does_not_call_source(self, fetch_mock):
        self.navigate("Analiz")
        self.app.text_input[0].set_value("example.com..")
        self.button("Analizi başlat").click().run()
        self.assertEqual(len(self.app.error), 1)
        fetch_mock.assert_not_called()

    def test_key_settings_and_missing_key_report(self):
        self.navigate("Kaynaklar")
        self.app.text_input[0].set_value("session-test-key")
        self.app.button(key="apply_virustotal").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(self.app.session_state["secret_virustotal"], "session-test-key")
        self.app.text_input[0].set_value("")
        self.app.button(key="apply_virustotal").click().run()
        self.navigate("Analiz")
        self.app.text_input[0].set_value("example.com").run()
        self.app.multiselect[0].set_value(["virustotal"])
        self.button("Analizi başlat").click().run()
        self.assertFalse(self.app.exception)
        db = Database(self.db_path)
        report = db.get(db.list()[0]["id"])["report"]
        self.assertEqual(report["sources"][0]["status"], "missing_key")

    @patch("services.analysis.fetch")
    def test_virustotal_and_abuseipdb_rendering(self, fetch_mock):
        def response(provider, indicator, key):
            if provider == "virustotal":
                return result(provider, "ok", data={"stats": {"malicious": 2, "suspicious": 1, "undetected": 50, "harmless": 0}, "categories": {"engine": "test"}, "whois": "WHOIS record"})
            return result(provider, "ok", data={"abuseConfidenceScore": 10, "totalReports": 2, "numDistinctUsers": 1})
        fetch_mock.side_effect = response
        self.app.session_state["secret_virustotal"] = "vt-test"
        self.app.session_state["secret_abuseipdb"] = "abuse-test"
        self.navigate("Analiz")
        self.app.text_input[0].set_value("1.1.1.1")
        self.app.multiselect[0].set_value(["virustotal", "abuseipdb"])
        self.button("Analizi başlat").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(len(self.app.metric), 7)

    @patch("services.analysis.fetch")
    def test_source_connection_check(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": []})
        self.navigate("Kaynaklar")
        self.app.button(key="test_internetdb").click().run()
        self.assertFalse(self.app.exception)
        self.assertTrue(any("Bağlantı doğrulandı" in item.value for item in self.app.success))
        self.assertEqual(Database(self.db_path).stats()["total"], 0)

    @patch("services.analysis.fetch")
    def test_requery_opens_new_result_and_keeps_source_status(self, fetch_mock):
        fetch_mock.return_value = result("internetdb", "ok", data={"ports": []})
        self.navigate("Analiz")
        self.assertEqual(self.app.multiselect[0].value, ["internetdb"])
        self.app.text_input[0].set_value("1.1.1.1")
        self.button("Analizi başlat").click().run()
        old_id = self.app.session_state["active_analysis"]
        self.navigate("Geçmiş")
        self.button("Aynı göstergeyi yeniden sorgula").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(self.app.sidebar.radio[0].value, "Analiz")
        new_id = self.app.session_state["active_analysis"]
        self.assertNotEqual(new_id, old_id)
        self.assertTrue(any(new_id[:8] in item.value for item in self.app.caption))
        self.navigate("Kaynaklar")
        self.app.button(key="test_virustotal").click().run()
        self.assertEqual(self.app.session_state["active_analysis"], new_id)
        self.assertEqual(set(self.app.session_state["last_sources"]), {"internetdb", "virustotal"})
        self.assertEqual(Database(self.db_path).stats()["total"], 2)

    def test_history_pages_reach_all_250_records_and_reset_on_filter(self):
        db = Database(self.db_path)
        first = analyze("example.com", ["virustotal"], {}, db)
        report = db.get(first)["report"]
        for _ in range(249):
            db.save(report)
        self.navigate("Geçmiş")
        labels = set()
        for page in range(1, 6):
            self.app.number_input(key="history_page").set_value(page).run()
            self.assertFalse(self.app.exception)
            selector = next(item for item in self.app.selectbox if item.label == "Analizi aç")
            labels.update(selector.options)
            selector.set_value(db.list(limit=50, offset=(page - 1) * 50)[-1]["id"]).run()
            self.assertFalse(self.app.exception)
        self.assertEqual(len(labels), 250)
        self.app.text_input[0].set_value("no-match").run()
        self.assertFalse(self.app.exception)
        self.assertEqual(self.app.number_input(key="history_page").value, 1)

    def test_note_and_delete_database_errors_are_recoverable(self):
        db = Database(self.db_path)
        analysis_id = analyze("example.com", ["virustotal"], {}, db)
        self.navigate("Geçmiş")
        self.app.text_area[0].set_value("Kaybolmaması gereken not")
        with patch("storage.database.Database.update", side_effect=sqlite3.OperationalError("locked")):
            self.button("Değerlendirmeyi kaydet").click().run()
        self.assertFalse(self.app.exception)
        self.assertTrue(self.app.error)
        self.assertEqual(self.app.text_area[0].value, "Kaybolmaması gereken not")
        self.button("Değerlendirmeyi kaydet").click().run()
        self.assertEqual(db.get(analysis_id)["notes"], "Kaybolmaması gereken not")
        self.app.checkbox(key=f"confirm_{analysis_id}").check().run()
        with patch("storage.database.Database.delete", side_effect=sqlite3.OperationalError("locked")):
            self.button("Bu analizi sil").click().run()
        self.assertFalse(self.app.exception)
        self.assertTrue(self.app.error)
        self.assertIsNotNone(db.get(analysis_id))

    @patch("services.analysis.fetch")
    def test_examples_detection_and_url_do_not_query(self, fetch_mock):
        self.button("Domain örneği: example[.]com").click().run()
        self.assertEqual(self.app.text_input[0].value, "example[.]com")
        self.assertTrue(any("Domain" in c.value for c in self.app.caption))
        self.assertEqual(self.app.multiselect[0].options, ["VirusTotal · Anahtar gerekli"])
        self.app.text_input[0].set_value("https://example.com/path").run()
        self.assertTrue(any("URL sorgusu henüz desteklenmiyor" in e.value for e in self.app.error))
        self.assertTrue(self.button("Analizi başlat").disabled)
        fetch_mock.assert_not_called()

    def test_history_result_date_filters_and_reset(self):
        db = Database(self.db_path)
        first = analyze("example.com", ["virustotal"], {}, db)
        report = db.get(first)["report"]
        report["created_at"] = "2026-01-15T00:00:00+00:00"
        report["status"] = "partial"
        db.save(report)
        self.navigate("Geçmiş")
        self.app.date_input(key="history_from").set_value(date(2026, 1, 15)).run()
        self.app.date_input(key="history_to").set_value(date(2026, 1, 15)).run()
        self.app.selectbox(key="history_result").set_value("partial").run()
        self.assertFalse(self.app.exception)
        self.assertTrue(any("1 eşleşme" in c.value for c in self.app.caption))
        self.button("Filtreleri temizle").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(self.app.selectbox(key="history_result").value, "Tümü")
        self.assertIsNone(self.app.date_input(key="history_from").value)
        self.assertTrue(any("2 eşleşme" in c.value for c in self.app.caption))

    @patch("services.analysis.fetch")
    def test_retry_only_failed_source_creates_separate_analysis(self, fetch_mock):
        db = Database(self.db_path)
        first = analyze("example.com", ["virustotal"], {}, db)
        original = db.get(first)["report"]
        self.app.session_state["secret_virustotal"] = "fake"
        self.app.session_state["active_analysis"] = first
        self.app.run()
        fetch_mock.return_value = result("virustotal", "ok", data={"stats": {"malicious": 0, "suspicious": 0}})
        self.button("Bu kaynağı yeniden dene").click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(fetch_mock.call_args.args[0], "virustotal")
        self.assertNotEqual(self.app.session_state["active_analysis"], first)
        self.assertEqual(db.get(first)["report"], original)
        self.assertEqual(db.count(), 2)


if __name__ == "__main__":
    unittest.main()
