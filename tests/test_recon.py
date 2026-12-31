"""Derin keşif kaynakları; gerçek ağa çıkmaz, yanıtlar URL'ye göre taklit edilir."""
import json
import unittest
from unittest.mock import patch

import requests

from modules import recon
from modules.free_sources import _parse_url_hosts
from modules.providers import fetch
from utils.evidence import evidence_summary, source_facts, source_finding, source_tone
from utils.indicators import parse_indicator
from web.api import relationships


recon.RETRY_WAIT = 0  # Testlerde yeniden deneme beklemesi yok.

class Fake:
    def __init__(self, payload=None, status=200, text=None):
        self.status_code, self.headers = status, {}
        self._payload = payload
        self.text = text if text is not None else json.dumps(payload)

    def json(self):
        if self._payload is None and self.text:
            return json.loads(self.text)
        return self._payload


def router(routes):
    def get(url, **kwargs):
        target = url + ('?' + '&'.join(f'{k}={v}' for k, v in kwargs.get('params', {}).items()) if kwargs.get('params') else '')
        for fragment, response in routes.items():
            if fragment in target:
                if isinstance(response, Exception):
                    raise response
                return response
        raise AssertionError('Beklenmeyen istek: ' + target)
    return get


CRT = [
    {'id': 1, 'name_value': 'example.com\nwww.example.com', 'not_before': '2019-03-01T00:00:00',
     'issuer_name': 'C=US, O=Let\'s Encrypt, CN=R3'},
    {'id': 2, 'name_value': '*.api.example.com\nmail.example.com\nevil.com', 'not_before': '2024-06-01T00:00:00',
     'issuer_name': 'C=US, O=DigiCert Inc, CN=X'},
    {'id': 2, 'name_value': 'dup.example.com', 'not_before': '2024-06-01T00:00:00', 'issuer_name': ''},
]


def dns_answer(ip=None):
    return Fake({'Status': 0, 'Answer': [{'type': 1, 'data': ip}] if ip else []})


class SubdomainTests(unittest.TestCase):
    def run_subdomains(self, routes):
        with patch('modules.recon._get', side_effect=router(routes)):
            return fetch('subdomains', parse_indicator('example.com'))

    def test_merges_sources_resolves_and_counts_certificates(self):
        source = self.run_subdomains({
            'crt.sh': Fake(CRT),
            'certspotter': Fake([{'dns_names': ['www.example.com', 'old.example.com', 'other.org']}]),
            'hackertarget': Fake(text='www.example.com,93.184.215.14\napi.example.com,93.184.215.20'),
            'name=mail.example.com': dns_answer('93.184.215.30'),
            'name=old.example.com': dns_answer(None),
            'name=dup.example.com': requests.ConnectionError(),
        })
        self.assertEqual(source['status'], 'ok')
        rows = {r['name']: r for r in source['data']['subdomains']}
        self.assertEqual(set(rows), {'www.example.com', 'api.example.com', 'mail.example.com',
                                     'old.example.com', 'dup.example.com'})
        self.assertNotIn('evil.com', rows)  # Başka alan adına ait SAN listeye girmez.
        self.assertEqual(rows['www.example.com']['sources'], ['crt.sh', 'CertSpotter', 'HackerTarget'])
        self.assertEqual(rows['mail.example.com']['ips'], ['93.184.215.30'])
        self.assertEqual(rows['old.example.com']['state'], 'no_a')
        self.assertEqual(rows['dup.example.com']['state'], 'unchecked')  # DNS hatası "kayıt yok" sayılmaz.
        certs = source['data']['certificates']
        self.assertEqual((certs['total'], certs['first_seen'], certs['by_year']), (2, '2019-03-01', {'2019': 1, '2024': 1}))
        self.assertEqual(source['data']['live'], 3)
        self.assertIn('3 tanesi çözümleniyor', source_finding(source))
        self.assertEqual(source_tone(source), 'clean')

    def test_one_failing_source_gives_partial_list(self):
        source = self.run_subdomains({
            'crt.sh': requests.Timeout(),
            'certspotter': Fake({'message': 'rate limited'}, status=429),
            'hackertarget': Fake(text='www.example.com,93.184.215.14'),
        })
        self.assertEqual(source['status'], 'ok')
        self.assertIn('crt.sh: zaman aşımı', source['message'])
        self.assertIn('CertSpotter: HTTP 429', source['message'])

    def test_all_sources_failing_is_an_error_not_an_empty_result(self):
        source = self.run_subdomains({'crt.sh': requests.Timeout(), 'certspotter': requests.ConnectionError(),
                                      'hackertarget': Fake(text='API count exceeded - Increase Quota with Membership')})
        self.assertEqual(source['status'], 'error')

    def test_no_subdomains_is_not_found(self):
        source = self.run_subdomains({'crt.sh': Fake([]), 'certspotter': Fake([]), 'hackertarget': Fake(text='No records found')})
        self.assertEqual(source['status'], 'not_found')
        self.assertEqual(source_tone(source), 'silent')

    def test_graph_has_subdomain_and_ip_layers(self):
        source = self.run_subdomains({
            'crt.sh': Fake(CRT[:1]), 'certspotter': Fake([]),
            'hackertarget': Fake(text='www.example.com,93.184.215.14\napi.example.com,93.184.215.14'),
        })
        record = {'report': {'indicator': {'value': 'example.com', 'type': 'domain'}, 'sources': [source]}}
        graph = relationships(record)
        layers = {n['value']: n['layer'] for n in graph['nodes']}
        self.assertEqual((layers['www.example.com'], layers['93.184.215.14']), (1, 2))
        shared = [e for e in graph['edges'] if e['target'] == next(n['id'] for n in graph['nodes'] if n['value'] == '93.184.215.14')]
        self.assertEqual(len(shared), 2)  # İki alt alan adı aynı IP'de: altyapı kümesi görünür.


class OtherSourceTests(unittest.TestCase):
    def test_footprint_reads_rank_archive_and_mail_policy(self):
        routes = {
            'tranco-list.eu': Fake({'ranks': [{'date': '2026-12-30', 'rank': 31}, {'date': '2026-12-29', 'rank': 29}]}),
            'cdx/search': Fake([['timestamp'], ['20080514210148']]),
            'wayback/available': Fake({'archived_snapshots': {'closest': {'timestamp': '20261231000000'}}}),
            'name=_dmarc.example.com': Fake({'AD': False, 'Answer': [{'type': 16, 'data': '"v=DMARC1; p=reject"'}]}),
            'name=example.com': Fake({'AD': True, 'Answer': [{'type': 16, 'data': '"v=spf1 -all"'}]}),
        }
        with patch('modules.recon._get', side_effect=router(routes)):
            source = fetch('footprint', parse_indicator('example.com'))
        data = source['data']
        self.assertEqual((data['tranco']['rank'], data['tranco']['best_30d']), (31, 29))
        self.assertEqual(data['wayback'], {'first': '2008-05-14', 'last': '2026-12-31'})
        self.assertEqual((data['email']['spf_all'], data['email']['dmarc_policy'], data['dnssec']), ('-all', 'reject', True))
        self.assertEqual(source_tone(source), 'clean')

    def test_unseen_domain_is_context(self):
        routes = {'tranco-list.eu': Fake({'ranks': []}), 'cdx/search': Fake(text=''),
                  'wayback/available': Fake({'archived_snapshots': {}}),
                  'dns-query': Fake({'Answer': []})}
        with patch('modules.recon._get', side_effect=router(routes)):
            source = fetch('footprint', parse_indicator('yeni-alan-adi.com'))
        self.assertEqual(source_tone(source), 'context')
        self.assertIn('web arşivinde ve popülerlik listesinde hiç görülmemiş', evidence_summary([source])['headline'])

    def test_otx_pulses_are_a_finding_unless_whitelisted(self):
        pulse = {'id': 'p1', 'name': 'Botnet_C2 | Dec 31', 'modified': '2026-12-31T01:00:00', 'tags': ['c2', 'Emotet'],
                 'malware_families': [{'display_name': 'Emotet'}], 'adversary': '', 'author': {'username': 'x'}}
        payload = {'pulse_info': {'count': 50, 'pulses': [pulse], 'related': {}}, 'validation': []}
        with patch('modules.recon._get', return_value=Fake(payload)):
            source = fetch('otx', parse_indicator('162.243.103.246'))
        self.assertEqual(source_tone(source), 'finding')
        self.assertIn('50 istihbarat raporunda', source_finding(source))
        self.assertTrue(evidence_summary([source])['risk'])
        payload['validation'] = [{'message': 'Whitelisted IP'}]
        with patch('modules.recon._get', return_value=Fake(payload)):
            source = fetch('otx', parse_indicator('162.243.103.246'))
        self.assertEqual(source_tone(source), 'context')
        self.assertFalse(evidence_summary([source])['risk'])

    def test_dshield_reports_and_list_history(self):
        payload = {'ip': {'count': 120, 'attacks': 14, 'mindate': '2026-12-01', 'maxdate': '2026-12-30', 'as': 64500,
                          'asname': 'EXAMPLE', 'network': '203.0.113.0\\/24', 'threatfeeds': {}}}
        with patch('modules.recon._get', return_value=Fake(payload)):
            source = fetch('dshield', parse_indicator('8.8.4.4'))
        self.assertEqual((source_tone(source), source['data']['network']), ('finding', '203.0.113.0/24'))
        payload = {'ip': {'count': None, 'threatfeeds': {'emergingthreats': {'firstseen': '2022-06-06', 'lastseen': '2025-04-03'}}}}
        with patch('modules.recon._get', return_value=Fake(payload)):
            source = fetch('dshield', parse_indicator('8.8.4.4'))
        self.assertEqual(source_tone(source), 'context')
        self.assertIn({'label': 'Liste geçmişi: emergingthreats', 'value': '2022-06-06 → 2025-04-03'}, source_facts(source))

    def test_ripestat_and_graph_nodes(self):
        routes = {
            'prefix-overview': Fake({'data': {'resource': '162.243.0.0/17', 'announced': True,
                                              'asns': [{'asn': 14061, 'holder': 'DIGITALOCEAN-ASN'}], 'block': {'desc': 'Administered by ARIN'}}}),
            'abuse-contact-finder': Fake({'data': {'abuse_contacts': ['abuse@digitalocean.com']}}),
            'maxmind-geo-lite': Fake({'data': {'located_resources': [{'locations': [{'country': 'US', 'city': 'Secaucus',
                                                                                     'latitude': 40.79, 'longitude': -74.05}]}]}}),
        }
        with patch('modules.recon._get', side_effect=router(routes)):
            source = fetch('ripestat', parse_indicator('162.243.103.246'))
        self.assertEqual(source['data']['geo']['city'], 'Secaucus')
        graph = relationships({'report': {'indicator': {'value': '162.243.103.246', 'type': 'ip'}, 'sources': [source]}})
        self.assertEqual({n['kind'] for n in graph['nodes'][1:]}, {'asn', 'prefix'})

    def test_hackertarget_daily_limit_is_rate_limited(self):
        with patch('modules.recon._get', return_value=Fake(text='API count exceeded - Increase Quota with Membership')):
            source = fetch('reverseip', parse_indicator('8.8.4.4'))
        self.assertEqual(source['status'], 'rate_limited')

    def test_reverse_ip_and_urlscan(self):
        with patch('modules.recon._get', return_value=Fake(text='a.example\nb.example')):
            source = fetch('reverseip', parse_indicator('8.8.4.4'))
        self.assertEqual(source['data']['domains'], ['a.example', 'b.example'])
        scan = {'_id': '01a2c9c8-6879-715b-a783-2eea79656413', 'task': {'time': '2026-12-31T00:00:00.000Z'},
                'page': {'url': 'https://example.com/', 'domain': 'example.com', 'ip': '93.184.215.14', 'country': 'US'}}
        with patch('modules.recon._get', return_value=Fake({'results': [scan, {**scan, '_id': '../x'}], 'total': 2})):
            source = fetch('urlscan', parse_indicator('example.com'))
        self.assertEqual([s['id'] for s in source['data']['scans']], [scan['_id'], None])  # Geçersiz kimlik atılır.

    def test_known_malicious_hash_from_circl(self):
        value = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f'
        payload = {'SHA-256': value.upper(), 'FileName': 'eicar.com', 'KnownMalicious': 'malshare.com', 'MD5': 'AB'}
        with patch('modules.free_sources._get', return_value=Fake(payload)):
            source = fetch('hashlookup', parse_indicator(value))
        self.assertEqual(source_tone(source), 'finding')
        self.assertIn('malshare.com', evidence_summary([source])['headline'])

    def test_openphish_hosts(self):
        hosts = _parse_url_hosts('https://www.login-bank.example/a\nhttp://x.weebly.com/\nnot a url')
        self.assertEqual(set(hosts), {'www.login-bank.example', 'login-bank.example', 'x.weebly.com'})

    def test_top_attackers(self):
        with patch('modules.recon._get', return_value=Fake([{'rank': 1, 'source': '203.0.113.9', 'reports': 10, 'targets': 1}])):
            self.assertEqual(recon.top_attackers(), [{'ip': '203.0.113.9', 'reports': 10, 'targets': 1}])



class RetryTest(unittest.TestCase):
    def test_transient_5xx_is_retried(self):
        replies = iter([Fake(status=502, text='bad gateway'), Fake([{'dns_names': ['a.example.com']}])])
        with patch('modules.recon._get', side_effect=lambda url, **kw: next(replies)) as get:
            self.assertEqual(recon._certspotter('example.com'), {'a.example.com'})
        self.assertEqual(get.call_count, 2)

    def test_persistent_5xx_gives_up(self):
        with patch('modules.recon._get', return_value=Fake(status=503, text='down')) as get:
            with self.assertRaises(Exception):
                recon._certspotter('example.com')
        self.assertEqual(get.call_count, 3)


if __name__ == '__main__':
    unittest.main()
