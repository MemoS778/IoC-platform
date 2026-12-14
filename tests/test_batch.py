"""Toplu sorgu: ayrıştırma, kota beklemesi ve API akışı; gerçek sağlayıcıya istek göndermez."""
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from modules.providers import result
from services.analysis import analyze
from services.batch import MAX_BATCH, split_indicators
from storage.database import Database
from web.api import create_app


class SplitTests(unittest.TestCase):
    def test_splits_on_lines_commas_and_whitespace_and_deduplicates(self):
        text = "1.1.1.1\n8.8.8.8, example[.]com\n\n  1.1.1.1\tEXAMPLE.com ;  "
        items = split_indicators(text)
        self.assertEqual([i["value"] for i in items if i["status"] == "pending"], ["1.1.1.1", "8.8.8.8", "example.com"])
        duplicates = [i for i in items if i.get("duplicate")]
        self.assertEqual([d["input"] for d in duplicates], ["1.1.1.1", "EXAMPLE.com"])

    def test_invalid_and_private_entries_are_reported_not_dropped(self):
        items = split_indicators("10.0.0.1\nnot_valid\nhttps://example.com/x\n1.1.1.1")
        invalid = [i for i in items if not i["valid"]]
        self.assertEqual([i["input"] for i in invalid], ["10.0.0.1", "not_valid", "https://example.com/x"])
        self.assertTrue(all(i["message"] for i in invalid))

    def test_limit_is_enforced(self):
        text = "\n".join(f"host{i}.example" for i in range(MAX_BATCH + 5))
        with self.assertRaises(ValueError):
            split_indicators(text)


class IntervalWaitTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Database(Path(temp.name) / "test.db")

    @patch("services.analysis.fetch", side_effect=lambda provider, *_: result(provider, "ok", data={}))
    def test_short_interval_block_waits_instead_of_failing(self, fetch):
        waits = []

        def fake_sleep(seconds):
            # Gerçek bekleme yerine zamanın geçtiğini taklit et.
            waits.append(seconds)
            with self.db.connect() as connection:
                connection.execute("UPDATE rate_limits SET next_at = 0")

        keys = {"virustotal": "k"}
        analyze("example.com", ["virustotal"], keys, self.db)
        record = analyze("example.org", ["virustotal"], keys, self.db, max_interval_wait=30, sleep=fake_sleep)
        self.assertEqual(self.db.get(record)["report"]["sources"][0]["status"], "ok")
        self.assertEqual(len(waits), 1)
        self.assertGreater(waits[0], 0)
        self.assertLessEqual(waits[0], 17)

    @patch("services.analysis.fetch", side_effect=lambda provider, *_: result(provider, "ok", data={}))
    def test_without_wait_the_block_is_reported(self, fetch):
        keys = {"virustotal": "k"}
        analyze("example.com", ["virustotal"], keys, self.db)
        record = analyze("example.org", ["virustotal"], keys, self.db)
        self.assertEqual(self.db.get(record)["report"]["sources"][0]["status"], "rate_limited")


class BatchAPITests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        keys = patch("web.api.server_keys", return_value={})
        keys.start()
        self.addCleanup(keys.stop)
        self.app = create_app(Path(self.temp.name) / "test.db")
        self.client = self.enterContext(TestClient(self.app))
        self.headers = {"x-ioc-request": "1"}

    def wait(self, job_id):
        for _ in range(300):
            job = self.client.get("/api/jobs/" + job_id).json()
            if job["state"] != "running":
                return job
            time.sleep(.01)
        self.fail("Batch did not complete")

    @patch("services.analysis.fetch")
    def test_batch_runs_each_valid_indicator_and_keeps_going_on_errors(self, fetch):
        def fake(provider, indicator, key):
            if indicator.value == "8.8.8.8":
                raise RuntimeError("beklenmeyen")
            return result(provider, "ok", data={"ports": [443]})
        fetch.side_effect = fake
        response = self.client.post("/api/batches", headers=self.headers,
                                    json={"text": "1.1.1.1\n8.8.8.8\n10.0.0.1\n1.1.1.1\n9.9.9.9",
                                          "providers": ["internetdb"]})
        self.assertEqual(response.status_code, 202, response.text)
        job = self.wait(response.json()["job_id"])
        self.assertEqual(job["state"], "done")
        statuses = {i["input"]: i["status"] for i in job["items"] if not i.get("duplicate")}
        self.assertEqual(statuses, {"1.1.1.1": "done", "8.8.8.8": "error", "10.0.0.1": "invalid", "9.9.9.9": "done"})
        done = [i for i in job["items"] if i["status"] == "done"]
        self.assertTrue(all(i["record_id"] and i["report_status"] == "complete" for i in done))
        self.assertEqual(self.app.state.database.count(), 2)

    def test_batch_validation(self):
        post = lambda body: self.client.post("/api/batches", json=body, headers=self.headers)
        self.assertEqual(post({"text": "10.0.0.1\nbad", "providers": ["internetdb"]}).status_code, 422)
        self.assertEqual(post({"text": "1.1.1.1", "providers": ["nope"]}).status_code, 422)
        self.assertEqual(self.client.post("/api/batches", json={"text": "1.1.1.1", "providers": ["internetdb"]}).status_code, 403)

    @patch("services.analysis.fetch", side_effect=lambda provider, *_: result(provider, "ok", data={}))
    def test_batch_can_be_cancelled(self, fetch):
        # InternetDB'nin 1 sn aralığı her öğede beklemeye yol açar; iptal bu beklemeyi de keser.
        text = "\n".join(f"1.1.1.{i}" for i in range(1, 21))
        job_id = self.client.post("/api/batches", headers=self.headers,
                                  json={"text": text, "providers": ["internetdb"]}).json()["job_id"]
        self.assertEqual(self.client.post(f"/api/batches/{job_id}/cancel", headers=self.headers).status_code, 200)
        started = time.time()
        job = self.wait(job_id)
        self.assertLess(time.time() - started, 2)
        self.assertEqual(job["state"], "cancelled")
        self.assertIn("cancelled", {i["status"] for i in job["items"]})
        self.assertEqual(self.client.post("/api/batches/unknown/cancel", headers=self.headers).status_code, 404)

if __name__ == "__main__":
    unittest.main()
