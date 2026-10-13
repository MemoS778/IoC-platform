import unittest
from unittest.mock import Mock, patch

import requests

from modules.demo import SAMPLES, demo_report
from modules.internetdb import SourceError, lookup_ip
from utils.indicators import parse_indicator


class IndicatorTests(unittest.TestCase):
    def test_normalization(self):
        self.assertEqual(parse_indicator(" EXAMPLE.COM. ").value, "example.com")
        self.assertEqual(parse_indicator("2001:4860:4860::8888").kind, "ip")
        self.assertEqual(parse_indicator("A" * 64).algorithm, "SHA256")
        self.assertEqual(parse_indicator("örnek.com").value, "xn--rnek-4qa.com")

    def test_invalid_inputs(self):
        for value in ("", "999.1.1.1", "https://example.com", "-bad.com", "example..com", "localhost", "a" * 63):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_indicator(value)

    def test_nonpublic_ips(self):
        for value in ("127.0.0.1", "192.168.1.1", "203.0.113.10", "224.0.0.1", "::1"):
            self.assertFalse(parse_indicator(value).is_public_ip)


class InternetDBTests(unittest.TestCase):
    @patch("modules.internetdb.requests.get")
    def test_success(self, get):
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {"ip": "1.1.1.1", "ports": [443]}
        report = lookup_ip("1.1.1.1")
        self.assertEqual(report["data"]["ports"], [443])
        self.assertIsNone(report["risk_score"])
        self.assertEqual(get.call_args.kwargs["timeout"], (5, 15))

    @patch("modules.internetdb.requests.get")
    def test_not_found_is_not_clean(self, get):
        get.return_value = Mock(status_code=404)
        report = lookup_ip("1.1.1.1")
        self.assertEqual(report["status"], "not_found")
        self.assertIsNone(report["risk_score"])

    @patch("modules.internetdb.requests.get")
    def test_failures(self, get):
        for status in (429, 503):
            get.return_value = Mock(status_code=status)
            if status == 503:
                get.return_value.raise_for_status.side_effect = requests.HTTPError()
            with self.assertRaises(SourceError):
                lookup_ip("1.1.1.1")
        get.side_effect = requests.Timeout()
        with self.assertRaises(SourceError):
            lookup_ip("1.1.1.1")

    @patch("modules.internetdb.requests.get")
    def test_malformed_response(self, get):
        get.return_value = Mock(status_code=200)
        for data in ([], {"ip": "1.1.1.1", "ports": "443"}, {"ip": "1.1.1.1", "ports": [70000]}, {"ip": "8.8.8.8"}):
            get.return_value.json.return_value = data
            with self.assertRaises(SourceError):
                lookup_ip("1.1.1.1")

    @patch("modules.internetdb.requests.get")
    def test_local_address_never_sent(self, get):
        with self.assertRaises(SourceError):
            lookup_ip("127.0.0.1")
        get.assert_not_called()


class DemoTests(unittest.TestCase):
    def test_every_demo_explicitly_labeled(self):
        for sample in SAMPLES:
            report = demo_report(sample)
            self.assertEqual(report["mode"], "demo")
            self.assertIsNone(report["risk_score"])
            self.assertEqual(parse_indicator(report["indicator"]["value"]).kind, report["indicator"]["type"])


if __name__ == "__main__":
    unittest.main()
