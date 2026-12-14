"""Yerel API sözleşmesi; gerçek sağlayıcılara istek göndermez."""
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from modules.providers import result
from web.api import create_app


class WebAPITests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.keys = patch('web.api.server_keys', return_value={'virustotal': 'secret-test-token', 'abuseipdb': 'secret-test-token'})
        self.keys.start()
        self.addCleanup(self.keys.stop)
        self.app = create_app(Path(self.temp.name) / 'test.db')
        self.client = self.enterContext(TestClient(self.app))
        self.headers = {'x-ioc-request': '1'}

    def query(self, indicator, providers):
        response = self.client.post('/api/analyses', json={'indicator': indicator, 'providers': providers}, headers=self.headers)
        self.assertEqual(response.status_code, 202, response.text)
        for _ in range(100):
            job = self.client.get('/api/jobs/' + response.json()['job_id']).json()
            if job['state'] != 'running':
                self.assertEqual(job['state'], 'done', job)
                return job['record']
            time.sleep(.01)
        self.fail('Job did not complete')

    def test_empty_history_config_and_invalid_input(self):
        self.assertEqual(self.client.get('/api/history').json()['rows'], [])
        self.assertEqual(self.client.get('/api/overview').json()['total'], 0)
        self.assertNotIn('secret-test-token', self.client.get('/api/config').text)
        for value in ['not a domain', '127.0.0.1', 'https://example.com/path']:
            self.assertFalse(self.client.get('/api/validate', params={'value': value}).json()['valid'])
            self.assertEqual(self.client.post('/api/analyses', json={'indicator': value, 'providers': ['internetdb']}, headers=self.headers).status_code, 422)
        self.assertEqual(self.app.state.database.count(), 0)

    @patch('services.analysis.fetch')
    def test_partial_result_relations_review_export_and_cache(self, fetch):
        fetch.side_effect = lambda provider, *_: result(provider, 'ok', data={'hostnames': ['one.example', 'one.example'], 'ports': [443]}) if provider == 'internetdb' else result(provider, 'timeout')
        record = self.query('1.1.1.1', ['internetdb', 'abuseipdb'])
        self.assertEqual(record['report']['status'], 'partial')
        self.assertEqual([s['status'] for s in record['report']['sources']], ['ok', 'timeout'])
        self.assertEqual(len(record['relationships']['nodes']), 2)
        self.assertIsNone(record['report']['risk_score'])
        url = '/api/analyses/' + record['id']
        changed = self.client.put(url + '/review', json={'state': 'İnceleniyor', 'tags': 'olay-01', 'notes': 'Doğrulanmalı'}, headers=self.headers)
        self.assertEqual(changed.json()['notes'], 'Doğrulanmalı')
        self.assertEqual(self.client.get('/api/history', params={'query': 'olay-01'}).json()['total'], 1)
        for format in ['json', 'csv', 'stix']:
            exported = self.client.get(url + '/export/' + format)
            self.assertEqual(exported.status_code, 200)
            self.assertNotIn('secret-test-token', exported.text)
        stix = self.client.get(url + '/export/stix')
        self.assertTrue(stix.headers['content-type'].startswith('application/stix+json'))
        self.assertIn('ioc-', stix.headers['content-disposition'])
        self.assertIn("[ipv4-addr:value = '1.1.1.1']", stix.json()['objects'][2]['pattern'])
        self.assertEqual(self.client.get(url + '/export/xml').status_code, 404)
        cached = self.query('1.1.1.1', ['internetdb'])
        self.assertTrue(cached['report']['sources'][0]['cached'])
        self.assertEqual(fetch.call_count, 2)

    @patch('services.analysis.fetch', return_value=result('virustotal', 'not_found'))
    def test_long_hash_no_fake_relations(self, fetch):
        value = 'a' * 64
        record = self.query(value, ['virustotal'])
        self.assertEqual(record['indicator'], value)
        self.assertEqual(record['relationships']['edges'], [])
        self.assertFalse(record['summary']['risk'])
        self.assertEqual(record['report']['sources'][0]['status'], 'not_found')

    def test_write_boundary_and_missing_key(self):
        body = {'indicator': '1.1.1.1', 'providers': ['internetdb']}
        self.assertEqual(self.client.post('/api/analyses', json=body).status_code, 403)
        self.assertEqual(self.client.post('/api/analyses', json=body, headers={**self.headers, 'Origin': 'https://untrusted.example'}).status_code, 403)
        with patch('web.api.server_keys', return_value={}):
            record = self.query('example.com', ['virustotal'])
        self.assertEqual(record['report']['sources'][0]['status'], 'missing_key')
        self.assertEqual(record['report']['status'], 'unavailable')


if __name__ == '__main__':
    unittest.main()
