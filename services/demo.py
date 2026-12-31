"""Çevrimdışı demo: kaynaklara gitmeden, açıkça DEMO etiketli kurgusal yanıtlar.

İnternet olmayan bir sunumda veya tarayıcı kabul testlerinde kullanılır.
Kayıtlar geçici bir veritabanına yazılır; gerçek arşiv hiç açılmaz.
"""
import time

from modules.providers import result
from services.analysis import analyze as real_analyze
import services.analysis
import services.batch
import web.api


DEMO = 'DEMO · Kurgusal veri; gerçek istihbarat değildir.'
FIXTURES = {
    'internetdb': {'ports': [80, 443], 'hostnames': ['resolver.example'], 'vulns': [], 'tags': []},
    'virustotal': {'stats': {'malicious': 2, 'suspicious': 1, 'harmless': 60, 'undetected': 8}},
    'threatfeeds': {'matches': [{'list': 'abuse.ch Feodo Tracker', 'category': 'Botnet C2 sunucusu', 'detail': 'DEMO · port 443'}],
                    'lists': [{'name': 'abuse.ch Feodo Tracker', 'ok': True, 'entries': 5, 'fetched_at': '2026-12-14T10:00:00+00:00'}]},
    'greynoise': {'noise': True, 'riot': False, 'classification': 'unknown', 'name': None, 'last_seen': '2026-12-13'},
    'rdap': {'network_name': 'DEMO-NET', 'organization': 'Demo Kuruluşu', 'range': '1.1.1.0 – 1.1.1.255', 'country': 'TR'},
    'dns': {'records': {'A': ['203.0.113.10']}},
    'hashlookup': {'file_name': 'demo.txt', 'database': 'nsrl', 'trust': 100},
    'otx': {'pulse_count': 3, 'pulses': [
        {'id': None, 'name': 'DEMO · Kurgusal rapor A', 'modified': '2026-12-14T09:00:00', 'author': 'demo', 'tags': ['demo'],
         'tlp': 'white', 'adversary': None, 'references': 0}],
        'tags': [['demo', 3]], 'malware_families': ['DemoFamily'], 'adversaries': [], 'validation': []},
    'dshield': {'reports': 0, 'threatfeeds': [{'name': 'demo-list', 'first': '2026-01-01', 'last': '2026-06-01'}],
                'asn': 64500, 'as_name': 'DEMO-AS'},
    'ripestat': {'prefix': '203.0.113.0/24', 'asns': [{'asn': 64500, 'holder': 'DEMO-AS'}], 'registry': 'DEMO',
                 'abuse_contacts': ['abuse@demo.example'], 'geo': {'country': 'TR', 'city': 'İstanbul', 'lat': 41.01, 'lon': 28.97}},
    'reverseip': {'domains': ['demo-a.example', 'demo-b.example'], 'total': 2},
    'urlscan': {'scans': [{'id': None, 'time': '2026-12-14T09:00:00Z', 'url': 'https://demo.example/', 'domain': 'demo.example',
                           'ip': '203.0.113.10', 'country': 'TR', 'server': 'demo', 'status': 200, 'title': 'DEMO'}], 'total': 1},
    'subdomains': {'subdomains': [
        {'name': 'www.demo.example', 'ips': ['203.0.113.10'], 'sources': ['crt.sh'], 'state': 'live'},
        {'name': 'mail.demo.example', 'ips': ['203.0.113.11'], 'sources': ['crt.sh', 'HackerTarget'], 'state': 'live'},
        {'name': 'eski.demo.example', 'ips': [], 'sources': ['CertSpotter'], 'state': 'no_a'}],
        'total': 3, 'live': 2, 'unique_ips': ['203.0.113.10', '203.0.113.11'],
        'sources': [{'name': 'crt.sh', 'ok': True, 'count': 2}],
        'certificates': {'total': 12, 'first_seen': '2019-01-01', 'last_seen': '2026-12-01',
                         'by_year': {'2019': 2, '2022': 4, '2026': 6}, 'issuers': [['Demo CA', 12]]}},
    'footprint': {'tranco': {'rank': None}, 'wayback': {'first': '2020-01-01', 'last': '2026-12-01'},
                  'email': {'spf': 'v=spf1 -all', 'spf_all': '-all', 'dmarc': None, 'dmarc_policy': None}, 'dnssec': False},
}


def fixture_fetch(provider, indicator, key):
    time.sleep(.15)
    if provider == 'abuseipdb':
        return result(provider, 'timeout', 'DEMO · Test için zaman aşımı.')
    return result(provider, 'ok', DEMO, data=FIXTURES[provider])


def fixture_analyze(raw, selected, keys, database, *args, persist=True, **kwargs):
    report = real_analyze(raw, selected, keys, database, *args, persist=False, **kwargs)
    report['demo'] = True
    return database.save(report) if persist else report


def fixture_intel():
    lists = [('feodo', 'abuse.ch Feodo Tracker', 'Botnet C2 sunucusu', ['ip'], 5),
             ('tor', 'Tor Project çıkış düğümleri', 'Tor çıkış düğümü', ['ip'], 1200),
             ('urlhaus_domains', 'URLhaus zararlı yazılım alan adları', 'Zararlı yazılım dağıtımı', ['domain'], 800)]
    return {
        'lists': [{'key': k, 'name': n, 'category': c, 'types': ty, 'state': 'ready', 'entries': e,
                   'updated_at': '2026-12-14T10:00:00+00:00'} for k, n, c, ty, e in lists],
        'top_attackers': [{'ip': '198.51.100.77', 'reports': 1234, 'targets': 1}],
        'top_attackers_date': '2026-12-14',
        'recent_c2': [{'ip': '198.51.100.23', 'malware': 'DEMO', 'port': 443, 'country': 'ZZ',
                       'last_online': '2026-12-14', 'first_seen': '2026-12-01 00:00:00'}],
    }


def install():
    """Canlı sağlayıcı çağrılarını kurgusal yanıtlarla değiştirir."""
    services.analysis.fetch = fixture_fetch
    web.api.analyze = fixture_analyze
    services.batch.analyze = fixture_analyze
    web.api.intel_snapshot = fixture_intel
    web.api.server_keys = lambda: {'virustotal': 'demo-only', 'abuseipdb': 'demo-only'}
