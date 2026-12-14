"""Only for browser acceptance tests: isolated database and clearly labelled fixtures."""
from pathlib import Path
import tempfile
import time
import uvicorn
from modules.providers import result
from services.analysis import analyze as real_analyze
import services.analysis
import services.batch
import web.api


def fixture_fetch(provider, indicator, key):
    time.sleep(.15)
    if provider == 'abuseipdb':
        return result(provider, 'timeout', 'DEMO · Test için zaman aşımı.')
    data = {'ports': [80, 443], 'hostnames': ['resolver.example'], 'vulns': [], 'tags': []} if provider == 'internetdb' else {'stats': {'malicious': 2, 'suspicious': 1, 'harmless': 60, 'undetected': 8}}
    return result(provider, 'ok', 'DEMO · Otomatik test verisi; gerçek istihbarat değildir.', data=data)


def fixture_analyze(raw, selected, keys, database, *args, persist=True, **kwargs):
    report = real_analyze(raw, selected, keys, database, *args, persist=False, **kwargs)
    report['demo'] = True
    return database.save(report) if persist else report


if __name__ == '__main__':
    services.analysis.fetch = fixture_fetch
    web.api.analyze = fixture_analyze
    services.batch.analyze = fixture_analyze
    web.api.server_keys = lambda: {'virustotal': 'test-only', 'abuseipdb': 'test-only'}
    with tempfile.TemporaryDirectory(prefix='ioc-browser-') as directory:
        uvicorn.run(web.api.create_app(Path(directory) / 'test.db'), host='127.0.0.1', port=8000)
