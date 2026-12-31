"""Anahtarsız kaynaklar: taklit HTTP yanıtlarıyla ayrıştırma, doğrulama ve kanıt özeti."""
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from modules import free_sources
from modules.free_sources import FeedCache, threat_feeds
from modules.providers import fetch
from utils.evidence import evidence_summary, source_facts, source_finding
from utils.indicators import parse_indicator
from web.api import relationships


def response(status=200, payload=None):
    item = MagicMock(status_code=status, headers={})
    item.json.return_value = payload if payload is not None else {}
    return item


class RdapTests(unittest.TestCase):
    @patch("modules.free_sources._get")
    def test_ip_network_owner_and_range(self, get):
        get.return_value = response(200, {
            "name": "GOGL", "handle": "NET-8-8-8-0-2", "startAddress": "8.8.8.0", "endAddress": "8.8.8.255",
            "type": "DIRECT ALLOCATION", "events": [{"eventAction": "registration", "eventDate": "2023-12-28T17:24:33-05:00"}],
            "entities": [{"roles": ["registrant"], "vcardArray": ["vcard", [["fn", {}, "text", "Google LLC"]]]}]})
        item = fetch("rdap", parse_indicator("8.8.8.8"))
        self.assertEqual(item["status"], "ok")
        self.assertEqual(item["data"]["organization"], "Google LLC")
        self.assertEqual(item["data"]["range"], "8.8.8.0 – 8.8.8.255")
        self.assertIn("Google LLC", source_finding(item))

    @patch("modules.free_sources._get")
    def test_ip_outside_range_is_rejected(self, get):
        get.return_value = response(200, {"startAddress": "1.0.0.0", "endAddress": "1.0.0.255"})
        self.assertEqual(fetch("rdap", parse_indicator("8.8.8.8"))["status"], "invalid_response")

    @patch("modules.free_sources._get")
    def test_domain_registrar_age_and_identity(self, get):
        get.return_value = response(200, {
            "ldhName": "EXAMPLE.COM", "status": ["active"],
            "events": [{"eventAction": "registration", "eventDate": "2000-01-01T00:00:00Z"}],
            "nameservers": [{"ldhName": "A.IANA-SERVERS.NET"}],
            "entities": [{"roles": ["registrar"], "vcardArray": ["vcard", [["fn", {}, "text", "RESERVED-IANA"]]]}]})
        item = fetch("rdap", parse_indicator("example.com"))
        self.assertEqual(item["data"]["registrar"], "RESERVED-IANA")
        self.assertGreater(item["data"]["age_days"], 9000)
        self.assertEqual(item["data"]["nameservers"], ["a.iana-servers.net"])
        get.return_value = response(200, {"ldhName": "OTHER.COM"})
        self.assertEqual(fetch("rdap", parse_indicator("example.com"))["status"], "invalid_response")

    @patch("modules.free_sources._get", return_value=response(404))
    def test_missing_rdap_is_not_found(self, get):
        self.assertEqual(fetch("rdap", parse_indicator("example.tr"))["status"], "not_found")


class DnsTests(unittest.TestCase):
    @patch("modules.free_sources._get")
    def test_records_are_validated_and_grouped(self, get):
        answers = {"A": [{"type": 1, "data": "93.184.216.34"}], "AAAA": [], "MX": [{"type": 15, "data": "10 Mail.Example.com."}],
                   "NS": [{"type": 2, "data": "a.iana-servers.net."}], "TXT": [{"type": 16, "data": '"v=spf1 -all"'}]}
        get.side_effect = lambda url, params, headers: response(200, {"Status": 0, "Answer": answers[params["type"]]})
        item = fetch("dns", parse_indicator("example.com"))
        self.assertEqual(item["data"]["records"], {"A": ["93.184.216.34"], "MX": ["mail.example.com"],
                                                   "NS": ["a.iana-servers.net"], "TXT": ["v=spf1 -all"]})
        record = {"report": {"indicator": {"value": "example.com", "type": "domain"}, "sources": [item]}}
        graph = relationships(record)
        self.assertEqual({(n["value"], n["kind"]) for n in graph["nodes"][1:]},
                         {("93.184.216.34", "ip"), ("mail.example.com", "domain"), ("a.iana-servers.net", "domain")})
        self.assertIn("DNS çözümlemesi (A)", {e["label"] for e in graph["edges"]})

    @patch("modules.free_sources._get", return_value=response(200, {"Status": 3}))
    def test_nxdomain(self, get):
        self.assertEqual(fetch("dns", parse_indicator("nope.example"))["status"], "not_found")

    @patch("modules.free_sources._get")
    def test_invalid_address_is_rejected(self, get):
        get.return_value = response(200, {"Status": 0, "Answer": [{"type": 1, "data": "not-an-ip"}]})
        self.assertEqual(fetch("dns", parse_indicator("example.com"))["status"], "invalid_response")


class GreyNoiseAndHashTests(unittest.TestCase):
    @patch("modules.free_sources._get")
    def test_greynoise_states(self, get):
        get.return_value = response(404, {"ip": "8.8.8.8", "noise": False, "riot": False})
        self.assertEqual(fetch("greynoise", parse_indicator("8.8.8.8"))["status"], "not_found")
        get.return_value = response(200, {"ip": "8.8.8.8", "noise": True, "riot": False, "classification": "malicious"})
        item = fetch("greynoise", parse_indicator("8.8.8.8"))
        self.assertTrue(evidence_summary([item])["risk"])
        get.return_value = response(429)
        self.assertEqual(fetch("greynoise", parse_indicator("8.8.8.8"))["status"], "rate_limited")
        get.return_value = response(200, {"ip": "1.1.1.1"})
        self.assertEqual(fetch("greynoise", parse_indicator("8.8.8.8"))["status"], "invalid_response")

    @patch("modules.free_sources._get")
    def test_hashlookup_identity_and_wording(self, get):
        value = "d41d8cd98f00b204e9800998ecf8427e"
        get.return_value = response(200, {"MD5": value.upper(), "FileName": "empty", "db": "nsrl"})
        item = fetch("hashlookup", parse_indicator(value))
        self.assertEqual(item["status"], "ok")
        self.assertIn("kanıtlamaz", source_finding(item))
        self.assertFalse(evidence_summary([item])["risk"])
        get.return_value = response(200, {"MD5": "0" * 32})
        self.assertEqual(fetch("hashlookup", parse_indicator(value))["status"], "invalid_response")


FEED_TEXT = {
    "feodo": json.dumps([{"ip_address": "203.0.113.5", "port": 443, "malware": "QakBot", "last_online": "2026-12-01"}]),
    "tor": "198.51.100.7\n",
    "et_compromised": "# yorum\n192.0.2.9\n",
    "spamhaus_drop": '{"cidr":"203.0.113.128/25","sblid":"SBL1","rir":"apnic"}\n{"type":"metadata"}\n',
    "spamhaus_drop_v6": "",
    "urlhaus_domains": "# başlık\nbad.example\n",
    "phishing_filter": "login-bank.example\n",
    "phishing_db": "",
}


def feed_cache(**kwargs):
    by_url = {free_sources.FEEDS[k]["url"]: v for k, v in FEED_TEXT.items()}
    directory = tempfile.mkdtemp()
    return FeedCache(downloader=lambda url: by_url[url], directory=directory, **kwargs), directory


class ThreatFeedTests(unittest.TestCase):
    def test_matches_ip_lists_cidr_and_parent_domains(self):
        cache, _ = feed_cache()
        cases = {
            "203.0.113.5": ["Botnet C2 sunucusu"],
            "203.0.113.200": ["Ele geçirilmiş veya suç amaçlı ağ bloğu"],
            "192.0.2.9": ["Ele geçirilmiş / kötü niyetli host"],
            "198.51.100.7": ["Tor çıkış düğümü"],
            "8.8.8.8": [],
            "cdn.bad.example": ["Zararlı yazılım dağıtımı"],
            "login-bank.example": ["Oltalama (phishing) alan adı"],
            "example.com": [],
        }
        for value, categories in cases.items():
            with self.subTest(value=value):
                status, data, _, _ = threat_feeds(parse_indicator(value), cache)
                self.assertEqual(status, "ok")
                self.assertEqual([m["category"] for m in data["matches"]], categories)
        _, data, _, _ = threat_feeds(parse_indicator("cdn.bad.example"), cache)
        self.assertIn("Üst alan adı listede: bad.example", data["matches"][0]["detail"])

    def test_tor_alone_is_context_not_risk(self):
        cache, _ = feed_cache()
        status, data, _, _ = threat_feeds(parse_indicator("198.51.100.7"), cache)
        source = {"provider": "threatfeeds", "status": status, "data": data}
        summary = evidence_summary([source])
        self.assertFalse(summary["risk"])
        self.assertIn("Tor çıkış düğümü", summary["headline"])
        status, data, _, _ = threat_feeds(parse_indicator("203.0.113.5"), cache)
        self.assertTrue(evidence_summary([{"provider": "threatfeeds", "status": status, "data": data}])["risk"])
        self.assertTrue(source_facts({"provider": "threatfeeds", "status": status, "data": data}))

    def test_lists_are_persisted_and_reused_after_restart(self):
        cache, directory = feed_cache()
        threat_feeds(parse_indicator("8.8.8.8"), cache)
        self.assertTrue((Path(directory) / "feodo.txt").exists())
        offline = FeedCache(downloader=lambda url: (_ for _ in ()).throw(OSError("çevrimdışı")), directory=directory)
        status, data, _, _ = threat_feeds(parse_indicator("203.0.113.5"), offline)
        self.assertEqual(data["matches"][0]["list"], "abuse.ch Feodo Tracker")

    def test_slow_download_does_not_block_query(self):
        release = threading.Event()

        def slow(url):
            release.wait(5)
            return ""

        cache = FeedCache(downloader=slow, directory=tempfile.mkdtemp(), wait=0.1)
        started = time.time()
        status, data, _, message = threat_feeds(parse_indicator("example.com"), cache)
        release.set()
        self.assertLess(time.time() - started, 2)
        self.assertEqual(status, "error")
        self.assertIn("indiriliyor", message)

    def test_failed_lists_make_result_partial(self):
        by_url = {free_sources.FEEDS[k]["url"]: v for k, v in FEED_TEXT.items()}
        feodo = free_sources.FEEDS["feodo"]["url"]

        def flaky(url):
            if url == feodo:
                raise OSError("bağlantı yok")
            return by_url[url]

        cache = FeedCache(downloader=flaky, directory=tempfile.mkdtemp())
        status, data, _, message = threat_feeds(parse_indicator("8.8.8.8"), cache)
        self.assertEqual(status, "ok")
        self.assertIn("indirilemedi", message)



class FeedSnapshotTests(unittest.TestCase):
    def test_snapshot_reports_counts_and_recent_c2_without_waiting(self):
        import json as _json
        from modules.free_sources import FeedCache, FEEDS
        feodo = _json.dumps([
            {"ip_address": "203.0.113.5", "malware": "QakBot", "port": 443, "last_online": "2026-12-01"},
            {"ip_address": "203.0.113.9", "malware": "Emotet", "port": 8080, "last_online": "2026-12-20"},
        ])
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "feodo.txt").write_text(feodo, encoding="utf-8")
            started = []
            cache = FeedCache(directory=directory, downloader=lambda url: started.append(url) or (_ for _ in ()).throw(OSError()))
            snap = cache.snapshot()
        states = {row["key"]: row for row in snap["lists"]}
        self.assertEqual(states["feodo"]["state"], "ready")
        self.assertEqual(states["feodo"]["entries"], 2)
        self.assertIn(states["tor"]["state"], ("loading", "failed"))
        self.assertEqual(len(snap["lists"]), len(FEEDS))
        self.assertEqual([r["malware"] for r in snap["recent_c2"]], ["Emotet", "QakBot"])


if __name__ == "__main__":
    unittest.main()
