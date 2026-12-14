import json
import re
import unittest
import uuid

from utils.stix import SCO_NAMESPACE, export_stix

STIX_ID = re.compile(r"^[a-z0-9-]+--[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
STIX_TIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")


def record(value, kind, algorithm=None, **extra):
    base = {
        "id": "11111111-2222-3333-4444-555555555555",
        "indicator": value,
        "kind": kind,
        "created_at": "2026-10-25T12:00:00+03:00",
        "state": "İnceleniyor",
        "notes": "Analist notu",
        "tags": "phishing, ŞÜPHELİ",
        "report": {
            "indicator": {"value": value, "type": kind, "algorithm": algorithm},
            "sources": [
                {"provider": "virustotal", "status": "ok", "message": "", "cached": False,
                 "retrieved_at": "2026-10-25T09:00:00+00:00", "source_updated_at": None,
                 "report_url": "https://www.virustotal.com/gui/x",
                 "data": {"malicious": 3, "suspicious": 0, "harmless": 50, "undetected": 10}},
                {"provider": "abuseipdb", "status": "timeout", "message": "Zaman aşımı",
                 "cached": False, "retrieved_at": "2026-10-25T09:00:00+00:00",
                 "source_updated_at": None, "data": {}},
            ],
        },
    }
    base.update(extra)
    return base


def objects(bundle, kind):
    return [o for o in bundle["objects"] if o["type"] == kind]


class StixExportTests(unittest.TestCase):
    def test_bundle_structure_ids_and_timestamps_are_valid(self):
        bundle = json.loads(export_stix(record("1.2.3.4", "ip")))
        self.assertEqual(bundle["type"], "bundle")
        self.assertRegex(bundle["id"], STIX_ID)
        for obj in bundle["objects"]:
            self.assertRegex(obj["id"], STIX_ID)
            self.assertTrue(obj["id"].startswith(obj["type"] + "--"))
            self.assertEqual(obj["spec_version"], "2.1")
            for field in ("created", "modified", "valid_from"):
                if field in obj:
                    self.assertRegex(obj[field], STIX_TIME)
        indicator = objects(bundle, "indicator")[0]
        self.assertEqual(indicator["valid_from"], "2026-10-25T09:00:00.000Z")
        self.assertEqual(indicator["pattern_type"], "stix")
        self.assertEqual(indicator["created_by_ref"], objects(bundle, "identity")[0]["id"])

    def test_patterns_for_every_indicator_type(self):
        cases = [
            (("1.2.3.4", "ip"), "[ipv4-addr:value = '1.2.3.4']", "ipv4-addr"),
            (("2606:4700::1111", "ip"), "[ipv6-addr:value = '2606:4700::1111']", "ipv6-addr"),
            (("example.com", "domain"), "[domain-name:value = 'example.com']", "domain-name"),
            (("a" * 32, "hash", "MD5"), f"[file:hashes.'MD5' = '{'a' * 32}']", "file"),
            (("b" * 40, "hash", "SHA1"), f"[file:hashes.'SHA-1' = '{'b' * 40}']", "file"),
            (("c" * 64, "hash", "SHA256"), f"[file:hashes.'SHA-256' = '{'c' * 64}']", "file"),
        ]
        for args, pattern, sco_type in cases:
            with self.subTest(pattern=pattern):
                bundle = json.loads(export_stix(record(*args)))
                self.assertEqual(objects(bundle, "indicator")[0]["pattern"], pattern)
                self.assertEqual(len(objects(bundle, sco_type)), 1)

    def test_sco_ids_are_deterministic_per_spec(self):
        bundle = json.loads(export_stix(record("1.2.3.4", "ip")))
        expected = "ipv4-addr--" + str(uuid.uuid5(SCO_NAMESPACE, '{"value":"1.2.3.4"}'))
        self.assertEqual(objects(bundle, "ipv4-addr")[0]["id"], expected)
        again = json.loads(export_stix(record("1.2.3.4", "ip")))
        self.assertEqual(objects(bundle, "indicator")[0]["id"], objects(again, "indicator")[0]["id"])

    def test_no_verdict_is_fabricated_and_review_data_is_kept(self):
        bundle = json.loads(export_stix(record("example.com", "domain")))
        indicator = objects(bundle, "indicator")[0]
        self.assertNotIn("indicator_types", indicator)
        self.assertNotIn("confidence", indicator)
        self.assertEqual(indicator["labels"], ["phishing", "ŞÜPHELİ"])
        self.assertEqual(indicator["external_references"],
                         [{"source_name": "virustotal", "url": "https://www.virustotal.com/gui/x"}])
        note = objects(bundle, "note")[0]
        self.assertIn(indicator["id"], note["object_refs"])
        self.assertIn("Analist notu", note["content"])
        self.assertIn("virustotal", note["content"])
        self.assertIn("timeout", note["content"])

    def test_empty_tags_and_notes_are_omitted(self):
        bundle = json.loads(export_stix(record("example.com", "domain", tags="", notes="")))
        self.assertNotIn("labels", objects(bundle, "indicator")[0])
        self.assertNotIn("Analist notu", objects(bundle, "note")[0]["content"])


if __name__ == "__main__":
    unittest.main()
