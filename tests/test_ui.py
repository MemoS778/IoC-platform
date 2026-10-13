"""Kullanıcı akışları: ağ erişimi gerektirmeyen Streamlit kontrolleri."""

import unittest
from pathlib import Path
from unittest.mock import patch

from streamlit.testing.v1 import AppTest

from modules.demo import demo_report


class InterfaceTests(unittest.TestCase):
    def setUp(self):
        entrypoint = Path(__file__).resolve().parents[1] / "main.py"
        self.app = AppTest.from_file(str(entrypoint), default_timeout=15).run()
        self.assertFalse(self.app.exception)

    def test_demo_scenarios_and_mode_isolation(self):
        self.app.sidebar.radio[0].set_value("Demo / örnek veri").run()
        for sample in ("IP örneği", "Domain örneği", "Hash örneği"):
            self.app.selectbox[0].set_value(sample)
            self.app.button[0].click().run()
            self.assertFalse(self.app.exception)
            self.assertEqual(len(self.app.metric), 3)
            self.assertEqual(self.app.session_state["demo_report"]["mode"], "demo")
            self.assertTrue(any("DEMO:" in item.value for item in self.app.warning))
        self.app.sidebar.radio[0].set_value("Anahtarsız canlı IP sorgusu").run()
        self.assertEqual(len(self.app.metric), 0)

    @patch("modules.internetdb.requests.get")
    def test_invalid_input_does_not_call_source(self, get):
        self.app.text_input[0].set_value("999.1.1.1")
        self.app.button[0].click().run()
        self.assertEqual(len(self.app.error), 1)
        get.assert_not_called()

    @patch("modules.internetdb.requests.get")
    def test_live_result_and_error_clears_old_result(self, get):
        report = demo_report("IP örneği")
        report.update(mode="live", source="Shodan InternetDB")
        report["indicator"]["value"] = "8.8.4.4"
        # İstemciyi taklit ederek sorgu ve eski sonuç temizliğini doğrula.
        get.return_value.status_code = 200
        get.return_value.json.return_value = {"ip": "8.8.4.4", **report["data"]}
        self.app.text_input[0].set_value("8.8.4.4")
        self.app.button[0].click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(self.app.session_state["live_report"]["mode"], "live")
        self.assertEqual(len(self.app.metric), 3)
        get.return_value.status_code = 429
        self.app.text_input[0].set_value("8.8.8.8")
        self.app.button[0].click().run()
        self.assertFalse(self.app.exception)
        self.assertEqual(len(self.app.error), 1)
        self.assertEqual(len(self.app.metric), 0)


if __name__ == "__main__":
    unittest.main()
