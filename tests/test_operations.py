"""Şema geçişi, yedekleme ve çevrimdışı demo modu."""
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from storage.database import Database, SCHEMA_VERSION
from web.api import create_app


class OperationsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'workspace.db'

    def version(self, path):
        with sqlite3.connect(path) as connection:
            return connection.execute('PRAGMA user_version').fetchone()[0]

    def test_new_database_gets_current_schema_version(self):
        Database(self.path)
        self.assertEqual(self.version(self.path), SCHEMA_VERSION)
        Database(self.path)  # İkinci açılış hiçbir adımı tekrar etmez.
        self.assertEqual(self.version(self.path), SCHEMA_VERSION)

    def test_unversioned_archive_is_upgraded_without_losing_records(self):
        with sqlite3.connect(self.path) as connection:  # Sürüm numarasından önceki şema.
            connection.executescript("""
                CREATE TABLE analyses (id TEXT PRIMARY KEY, indicator TEXT NOT NULL,
                    kind TEXT NOT NULL, created_at TEXT NOT NULL, report TEXT NOT NULL,
                    state TEXT NOT NULL DEFAULT 'Yeni', notes TEXT NOT NULL DEFAULT '',
                    tags TEXT NOT NULL DEFAULT '');
                INSERT INTO analyses(id, indicator, kind, created_at, report)
                    VALUES ('a1', '8.8.8.8', 'ip', '2026-01-01T00:00:00+00:00', '{}');
            """)
        Database(self.path)
        self.assertEqual(self.version(self.path), SCHEMA_VERSION)
        with sqlite3.connect(self.path) as connection:
            self.assertEqual(connection.execute('SELECT indicator FROM analyses').fetchall(), [('8.8.8.8',)])

    def test_newer_schema_is_refused(self):
        with sqlite3.connect(self.path) as connection:
            connection.execute(f'PRAGMA user_version = {SCHEMA_VERSION + 1}')
        with self.assertRaisesRegex(RuntimeError, 'uygulamayı güncelleyin'):
            Database(self.path)

    def test_backup_download_is_a_complete_sqlite_copy(self):
        with patch('web.api.server_keys', return_value={}):
            client = self.enterContext(TestClient(create_app(self.path)))
        with sqlite3.connect(self.path) as connection:
            connection.execute("INSERT INTO analyses(id, indicator, kind, created_at, report) "
                               "VALUES ('b1', 'example.com', 'domain', '2026-01-01T00:00:00+00:00', '{}')")
        response = client.get('/api/backup')
        self.assertEqual(response.status_code, 200)
        self.assertIn('attachment; filename="ioc-yedek-', response.headers['content-disposition'])
        copy = Path(self.temp.name) / 'copy.db'
        copy.write_bytes(response.content)
        with sqlite3.connect(copy) as connection:
            self.assertEqual(connection.execute('SELECT indicator FROM analyses').fetchall(), [('example.com',)])
        self.assertEqual(self.version(copy), SCHEMA_VERSION)

    def test_screenshot_proxy_validates_id_and_caches(self):
        from unittest.mock import MagicMock
        with patch('web.api.server_keys', return_value={}):
            client = self.enterContext(TestClient(create_app(self.path)))
        self.assertEqual(client.get('/api/screenshots/..%2F..%2Fetc').status_code, 404)
        png = MagicMock(status_code=200, content=b'\x89PNG\r\n\x1a\nfake')
        scan = '01a2c9c8-6879-715b-a783-2eea79656413'
        with patch.dict('os.environ', {'IOC_FEED_DIR': str(Path(self.temp.name) / 'feeds')}), \
                patch('web.api.free_get', return_value=png) as get:
            first = client.get('/api/screenshots/' + scan)
            second = client.get('/api/screenshots/' + scan)
        self.assertEqual((first.status_code, first.headers['content-type']), (200, 'image/png'))
        self.assertEqual(second.content, png.content)
        self.assertEqual(get.call_count, 1)  # İkinci istek diskteki kopyadan.

    def test_demo_mode_never_calls_live_sources(self):
        import services.analysis
        import services.batch
        import web.api
        from services import demo
        originals = (services.analysis.fetch, web.api.analyze, services.batch.analyze, web.api.server_keys,
                     web.api.intel_snapshot)

        def restore():
            (services.analysis.fetch, web.api.analyze, services.batch.analyze, web.api.server_keys,
             web.api.intel_snapshot) = originals
        self.addCleanup(restore)
        demo.install()
        with patch('modules.free_sources._get', side_effect=AssertionError('canlı istek')), \
                patch('requests.get', side_effect=AssertionError('canlı istek')):
            report = web.api.analyze('8.8.8.8', ['threatfeeds', 'rdap'], {}, Database(self.path), persist=False)
        self.assertTrue(report['demo'])
        self.assertEqual(web.api.intel_snapshot()['recent_c2'][0]['malware'], 'DEMO')
        self.assertTrue(all(s['message'].startswith('DEMO') for s in report['sources']))
        self.assertEqual(len(report['sources']), 2)


if __name__ == '__main__':
    unittest.main()
