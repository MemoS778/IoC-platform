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


def install():
    """Canlı sağlayıcı çağrılarını kurgusal yanıtlarla değiştirir."""
    services.analysis.fetch = fixture_fetch
    web.api.analyze = fixture_analyze
    services.batch.analyze = fixture_analyze
    web.api.server_keys = lambda: {'virustotal': 'demo-only', 'abuseipdb': 'demo-only'}
