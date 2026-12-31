"""React istemcisi için aynı-origin yerel API; sağlayıcı anahtarları sunucuda kalır."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from threading import Event, Lock, Thread
from urllib.parse import quote
import json
import os
import sqlite3
import tempfile
import time
import tomllib
import re
import uuid

import requests

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from modules.free_sources import _get as free_get, default_feed_dir, feed_cache
from modules.recon import FETCHERS as RECON_FETCHERS, report_url as recon_report_url, top_attackers
from modules.providers import PROVIDERS, STATUS_LABELS
from services.analysis import analyze
from services.batch import run_batch, split_indicators
from storage.database import Database, DEFAULT_PATH, STATES
from utils.indicators import parse_indicator
from utils.evidence import evidence_summary, source_facts, source_finding, source_tone
from utils.reports import export_csv, export_json
from utils.stix import export_stix

ROOT = Path(__file__).resolve().parents[1]


def server_keys():
    secrets = {}
    # Kök dizindeki secrets.toml önceliklidir; .streamlit/secrets.toml eski kurulumlar için okunur.
    for path in (ROOT / '.streamlit' / 'secrets.toml', ROOT / 'secrets.toml'):
        if path.exists():
            with path.open('rb') as stream:
                secrets.update(tomllib.load(stream))
    return {name: str(os.environ.get(config['key']) or secrets.get(config['key'], '')).strip()
            for name, config in PROVIDERS.items() if config['key']}


SCAN_ID = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
GRAPH_SUBDOMAINS = 60  # Grafik okunur kalsın; tam liste Keşif sekmesindeki tablodadır.


def relationships(record):
    """Yalnızca kaynakların açıkça bildirdiği bağlantılar; her kenar kaynağını taşır.

    Düğümlerin `layer` alanı katmanlı yerleşim içindir: 0 kök, 1 doğrudan, 2 ikinci adım.
    """
    indicator = record['report']['indicator']
    nodes = [{'id': 'root', 'value': indicator['value'], 'kind': indicator['type'], 'layer': 0}]
    edges, by_value, seen = [], {indicator['value']: 'root'}, set()

    def node(value, kind, layer):
        if value not in by_value:
            by_value[value] = 'n' + str(len(nodes))
            nodes.append({'id': by_value[value], 'value': value, 'kind': kind, 'layer': layer})
        return by_value[value]

    def edge(source_id, target_id, source, label):
        key = (source_id, target_id, label)
        if source_id != target_id and key not in seen:
            seen.add(key)
            edges.append({'source': source_id, 'target': target_id, 'provider': source['provider'],
                          'label': label, 'retrieved_at': source['retrieved_at']})

    def indicator_node(value, allowed, layer):
        try:
            parsed = parse_indicator(value)
        except (ValueError, TypeError, AttributeError):
            return None
        if parsed.kind not in allowed or parsed.value == indicator['value']:
            return None
        return node(parsed.value, parsed.kind, layer)

    for source in record['report']['sources']:
        if source['status'] != 'ok':
            continue
        data, provider = source['data'], source['provider']
        pairs = []
        if provider == 'internetdb':
            pairs = [(v, 'Bildirilen host adı', ('domain',)) for v in data.get('hostnames') or []]
        elif provider == 'abuseipdb' and data.get('domain'):
            pairs = [(data['domain'], 'Bildirilen domain', ('domain',))]
        elif provider == 'dns':
            records = data.get('records') or {}
            pairs = ([(v, 'DNS çözümlemesi (A)', ('ip',)) for v in records.get('A') or []]
                     + [(v, 'DNS çözümlemesi (AAAA)', ('ip',)) for v in records.get('AAAA') or []]
                     + [(v, 'Ad sunucusu (NS)', ('domain',)) for v in records.get('NS') or []]
                     + [(v, 'Posta sunucusu (MX)', ('domain',)) for v in records.get('MX') or []])
        elif provider == 'reverseip':
            pairs = [(v, 'Aynı IP üzerinde barınıyor', ('domain',)) for v in data.get('domains') or []]
        for value, label, allowed in pairs[:40]:
            target = indicator_node(value, allowed, 1)
            if target:
                edge('root', target, source, label)
        if provider == 'subdomains':
            rows = sorted(data.get('subdomains') or [], key=lambda r: (not r.get('ips'), r['name']))
            for row in rows[:GRAPH_SUBDOMAINS]:
                sub = indicator_node(row['name'], ('domain',), 1)
                if not sub:
                    continue
                edge('root', sub, source, 'Alt alan adı (' + ', '.join(row.get('sources') or []) + ')')
                for address in row.get('ips') or []:
                    target = indicator_node(address, ('ip',), 2)
                    if target:
                        edge(sub, target, source, 'DNS çözümlemesi (A)')
        elif provider == 'ripestat':
            for asn in data.get('asns') or []:
                if asn.get('asn'):
                    edge('root', node(f"AS{asn['asn']} {asn.get('holder') or ''}".strip(), 'asn', 1), source,
                         'BGP ile duyuran otonom sistem')
            if data.get('prefix'):
                edge('root', node(data['prefix'], 'prefix', 1), source, 'İçinde bulunduğu prefix')
        elif provider == 'otx':
            for family in data.get('malware_families') or []:
                edge('root', node(family, 'aile', 1), source, 'OTX raporlarında ilişkilendirilen zararlı yazılım ailesi')
            for actor in data.get('adversaries') or []:
                edge('root', node(actor, 'aktör', 1), source, 'OTX raporlarında adı geçen tehdit aktörü')
    return {'nodes': nodes, 'edges': edges}


def decorate(record):
    record['summary'] = evidence_summary(record['report']['sources'])
    record['relationships'] = relationships(record)
    for source in record['report']['sources']:
        source['finding'] = source_finding(source)
        source['facts'] = source_facts(source)
        source['tone'] = source_tone(source)
        # Links target the provider, never the investigated domain itself.
        value = quote(record['indicator'], safe='')
        provider = source['provider']
        if provider == 'virustotal':
            resource = {'ip': 'ip-address', 'domain': 'domain', 'hash': 'file'}[record['kind']]
            source['report_url'] = f'https://www.virustotal.com/gui/{resource}/{value}'
        elif provider == 'abuseipdb':
            source['report_url'] = f'https://www.abuseipdb.com/check/{value}'
        elif provider == 'internetdb':
            source['report_url'] = f'https://internetdb.shodan.io/{value}'
        elif provider == 'greynoise':
            source['report_url'] = f'https://viz.greynoise.io/ip/{value}'
        elif provider in RECON_FETCHERS:
            url = recon_report_url(provider, record['report']['indicator'])
            if url:
                source['report_url'] = url
        elif provider == 'hashlookup':
            algorithm = {32: 'md5', 40: 'sha1', 64: 'sha256'}.get(len(record['indicator']), 'sha256')
            source['report_url'] = f'https://hashlookup.circl.lu/lookup/{algorithm}/{value}'
    return record


class AnalysisInput(BaseModel):
    indicator: str = Field(min_length=1, max_length=2048)
    providers: list[str] = Field(min_length=1, max_length=len(PROVIDERS))
    force: bool = False


class BatchInput(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    providers: list[str] = Field(min_length=1, max_length=len(PROVIDERS))
    force: bool = False


class ReviewInput(BaseModel):
    state: str
    notes: str = Field(max_length=10000)
    tags: str = Field(max_length=300)


ATTACKERS = {'rows': None, 'at': 0.0, 'date': None, 'loading': False}
ATTACKERS_LOCK = Lock()


def _refresh_attackers():
    try:
        rows = top_attackers(10)
        with ATTACKERS_LOCK:
            ATTACKERS.update(rows=rows, at=time.time(), date=datetime.now(timezone.utc).date().isoformat())
    except Exception:
        with ATTACKERS_LOCK:
            ATTACKERS['at'] = time.time() - 3300  # Başarısızsa 5 dakika sonra yeniden dene.
    finally:
        with ATTACKERS_LOCK:
            ATTACKERS['loading'] = False


def intel_snapshot():
    """Ana ekran: listelerin gerçek kayıt sayısı ve tazeliği, son C2'ler, son oltalama
    adresleri ve SANS ISC'nin bugünkü en çok saldıran IP'leri. Hiçbir zaman ağı beklemez."""
    snapshot = feed_cache.snapshot()
    with ATTACKERS_LOCK:
        stale = time.time() - ATTACKERS['at'] > 3600
        if stale and not ATTACKERS['loading']:
            ATTACKERS['loading'] = True
            Thread(target=_refresh_attackers, daemon=True, name='isc-top').start()
        snapshot['top_attackers'] = ATTACKERS['rows'] or []
        snapshot['top_attackers_date'] = ATTACKERS['date']
    return snapshot


def create_app(database_path=None):
    executor = ThreadPoolExecutor(max_workers=3, thread_name_prefix='ioc')
    @asynccontextmanager
    async def lifespan(app):
        yield
        executor.shutdown(wait=True, cancel_futures=True)
    app = FastAPI(title='IoC Intelligence Workspace', docs_url=None, redoc_url=None, lifespan=lifespan)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1', 'localhost', '[::1]', 'testserver'])
    db = Database(database_path or os.environ.get('IOC_DATABASE_PATH', DEFAULT_PATH))
    jobs, lock = {}, Lock()
    app.state.database = db
    app.state.jobs = jobs

    @app.middleware('http')
    async def local_boundary(request: Request, call_next):
        if request.method in ('POST', 'PUT', 'DELETE', 'PATCH'):
            origin = request.headers.get('origin')
            allowed = {f'http://{host}:{port}' for host in ('localhost', '127.0.0.1') for port in (8000, 5173)}
            if request.headers.get('x-ioc-request') != '1' or (origin and origin not in allowed):
                return JSONResponse({'detail': 'Yalnızca yerel uygulama istekleri kabul edilir.'}, status_code=403)
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['X-Frame-Options'] = 'DENY'
        if request.url.path.startswith('/api'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.exception_handler(sqlite3.Error)
    async def database_error(request, exc):
        return JSONResponse({'detail': 'Yerel veritabanına erişilemedi. Yeniden deneyin.'}, status_code=503)

    @app.get('/api/config')
    def config():
        keys = server_keys()
        return {'providers': [{'id': name, 'name': config['name'], 'types': config['types'],
                                'configured': not config['key'] or bool(keys.get(name)),
                                'requires_key': bool(config['key']), 'env': config['key'],
                                'description': config['description'], 'category': config['category'],
                                'homepage': config['homepage']}
                               for name, config in PROVIDERS.items()], 'states': STATES, 'statuses': STATUS_LABELS,
                'types': ['ip', 'domain', 'hash']}

    @app.get('/api/validate')
    def validate(value: str):
        try:
            item = parse_indicator(value)
            if item.kind == 'ip' and not item.is_public_ip:
                raise ValueError('Canlı analiz için genel kullanıma açık bir IP adresi girin.')
            return {'valid': True, 'value': item.value, 'kind': item.kind, 'algorithm': item.algorithm}
        except ValueError as exc:
            return {'valid': False, 'message': str(exc)}

    @app.get('/api/overview')
    def overview():
        total, flagged, recent = 0, 0, 0
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
        with db.connect() as connection:
            for row in connection.execute('SELECT report, created_at FROM analyses'):
                report = json.loads(row['report'])
                total += 1
                flagged += bool(evidence_summary(report['sources'])['risk'])
                stamp = datetime.fromisoformat(row['created_at'])
                if stamp.tzinfo is None:
                    stamp = stamp.replace(tzinfo=timezone.utc)
                recent += stamp >= cutoff
        return {'total': total, 'flagged': flagged, 'last24': recent,
                'flagged_note': 'VirusTotal zararlı/şüpheli tespiti veya AbuseIPDB raporu içeren analizler. Platform risk sınıflaması değildir.'}

    @app.get('/api/history')
    def history(query: str = '', kind: str = 'Tümü', state: str = 'Tümü', result_status: str = 'Tümü',
                date_from: date | None = None, date_to: date | None = None, sort: str = 'newest', page: int = 1):
        if page < 1 or sort not in ('newest', 'oldest', 'indicator') or (date_from and date_to and date_from > date_to):
            raise HTTPException(422, 'Filtreleri ve tarih aralığını kontrol edin.')
        args = dict(query=query, kind=kind, state=state, result_status=result_status, date_from=date_from, date_to=date_to)
        rows = db.list(**args, limit=20, offset=(page - 1) * 20, sort=sort)
        for row in rows:
            report = db.get(row['id'])['report']
            summary = evidence_summary(report['sources'])
            row.update(flagged=summary['risk'], coverage=summary['coverage'], headline=summary['headline'],
                       strip=[{'provider': s['provider'], 'tone': source_tone(s)} for s in report['sources']])
        return {'rows': rows, 'total': db.count(**args), 'page_size': 20}

    def get_record(record_id):
        record = db.get(record_id)
        if not record:
            raise HTTPException(404, 'Analiz bulunamadı.')
        return record

    @app.get('/api/analyses/{record_id}')
    def detail(record_id: str):
        return decorate(get_record(record_id))

    @app.put('/api/analyses/{record_id}/review')
    def review(record_id: str, body: ReviewInput):
        get_record(record_id)
        if body.state not in STATES:
            raise HTTPException(422, 'Geçersiz inceleme durumu.')
        db.update(record_id, body.state, body.notes, body.tags)
        return decorate(get_record(record_id))

    @app.get('/api/analyses/{record_id}/export/{format}')
    def export(record_id: str, format: str):
        record = get_record(record_id)
        exporters = {'json': (export_json, 'application/json', 'json'),
                     'csv': (export_csv, 'text/csv', 'csv'),
                     'stix': (export_stix, 'application/stix+json;version=2.1', 'stix.json')}
        if format not in exporters:
            raise HTTPException(404)
        exporter, media_type, extension = exporters[format]
        return Response(exporter(record), media_type=media_type,
                        headers={'Content-Disposition': f'attachment; filename="ioc-{record_id[:8]}.{extension}"'})

    @app.get('/api/screenshots/{scan_id}')
    def screenshot(scan_id: str):
        """urlscan.io ekran görüntüsünü sunucu üzerinden aktarır; tarayıcı üçüncü tarafa gitmez."""
        if not SCAN_ID.fullmatch(scan_id):
            raise HTTPException(404)
        folder = default_feed_dir().parent / 'screenshots'
        path = folder / f'{scan_id}.png'
        if not path.exists():
            try:
                response = free_get(f'https://urlscan.io/screenshots/{scan_id}.png', timeout=(5, 20))
            except requests.RequestException:
                raise HTTPException(504, 'Ekran görüntüsü alınamadı.')
            if response.status_code != 200 or not response.content.startswith(b'\x89PNG'):
                raise HTTPException(404)
            folder.mkdir(parents=True, exist_ok=True)
            path.write_bytes(response.content)
        return Response(path.read_bytes(), media_type='image/png', headers={'Cache-Control': 'max-age=86400'})

    @app.get('/api/intel')
    def intel():
        return intel_snapshot()

    @app.get('/api/backup')
    def backup():
        """Arşivin tamamını tek SQLite dosyası olarak indirir."""
        with tempfile.TemporaryDirectory(prefix='ioc-backup-') as directory:
            target = Path(directory) / 'backup.db'
            db.backup(target)
            content = target.read_bytes()
        stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M')
        return Response(content, media_type='application/vnd.sqlite3',
                        headers={'Content-Disposition': f'attachment; filename="ioc-yedek-{stamp}.db"'})

    def start(body, persist):
        validation = validate(body.indicator)
        if not validation['valid']:
            raise HTTPException(422, validation['message'])
        providers = list(dict.fromkeys(body.providers))
        if any(p not in PROVIDERS for p in providers):
            raise HTTPException(422, 'Bilinmeyen kaynak.')
        if not any(validation['kind'] in PROVIDERS[p]['types'] for p in providers):
            raise HTTPException(422, 'Bu gösterge türünü destekleyen kaynak seçin.')
        keys = server_keys()
        job_id = uuid.uuid4().hex
        with lock:
            for old in [key for key, job in jobs.items() if job['state'] != 'running' and time.time() - job['created'] > 1800]:
                jobs.pop(old)
            if sum(job['state'] == 'running' for job in jobs.values()) >= 3:
                raise HTTPException(429, 'Üç sorgu sürüyor; tamamlanmasını bekleyin.')
            jobs[job_id] = {'state': 'running', 'sources': [], 'created': time.time()}
        def received(source):
            with lock:
                jobs[job_id]['sources'].append({**source, 'finding': source_finding(source), 'facts': source_facts(source), 'tone': source_tone(source)})
        def work():
            try:
                outcome = analyze(body.indicator, providers, keys, db, force=body.force, persist=persist, on_source_result=received)
                payload = {'record': decorate(db.get(outcome))} if persist else {'report': outcome}
                with lock:
                    jobs[job_id].update(state='done', **payload)
            except Exception:
                with lock:
                    jobs[job_id].update(state='error', error='Sorgu tamamlanamadı. Bağlantıyı ve veri klasörünü kontrol edin.')
        executor.submit(work)
        return {'job_id': job_id}

    @app.post('/api/analyses', status_code=202)
    def submit(body: AnalysisInput):
        return start(body, True)

    @app.post('/api/providers/{provider}/test', status_code=202)
    def test_provider(provider: str):
        if provider not in PROVIDERS:
            raise HTTPException(404)
        samples = {'ip': '1.1.1.1', 'domain': 'example.com',
                   'hash': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}
        sample = samples[PROVIDERS[provider]['types'][0]]
        return start(AnalysisInput(indicator=sample, providers=[provider]), False)

    cancels = {}

    @app.post('/api/batches', status_code=202)
    def submit_batch(body: BatchInput):
        providers = list(dict.fromkeys(body.providers))
        if any(p not in PROVIDERS for p in providers):
            raise HTTPException(422, 'Bilinmeyen kaynak.')
        try:
            items = split_indicators(body.text)
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        if not any(item['status'] == 'pending' for item in items):
            raise HTTPException(422, 'Sorgulanabilir geçerli gösterge bulunamadı.')
        keys = server_keys()
        job_id = uuid.uuid4().hex
        cancelled = Event()
        with lock:
            if sum(job['state'] == 'running' for job in jobs.values()) >= 3:
                raise HTTPException(429, 'Üç sorgu sürüyor; tamamlanmasını bekleyin.')
            jobs[job_id] = {'state': 'running', 'kind': 'batch', 'items': items, 'sources': [], 'created': time.time()}
            cancels[job_id] = cancelled

        def update(index, changes):
            with lock:
                jobs[job_id]['items'][index].update(changes)

        def work():
            try:
                state = run_batch(items, providers, keys, db, force=body.force, update=update, cancelled=cancelled)
                with lock:
                    jobs[job_id]['state'] = state
            except Exception:
                with lock:
                    jobs[job_id].update(state='error', error='Toplu sorgu tamamlanamadı.')
            finally:
                with lock:
                    cancels.pop(job_id, None)
        executor.submit(work)
        return {'job_id': job_id}

    @app.post('/api/batches/{job_id}/cancel')
    def cancel_batch(job_id: str):
        with lock:
            if job_id not in jobs or jobs[job_id].get('kind') != 'batch':
                raise HTTPException(404, 'Toplu sorgu bulunamadı.')
            event = cancels.get(job_id)
        if event:
            event.set()
        return {'cancelled': True}

    @app.get('/api/jobs/{job_id}')
    def job(job_id: str):
        with lock:
            if job_id not in jobs:
                raise HTTPException(404, 'Sorgu bulunamadı; geçmişi kontrol edin.')
            return json.loads(json.dumps(jobs[job_id]))

    dist = ROOT / 'frontend' / 'dist'
    if dist.exists():
        app.mount('/', StaticFiles(directory=dist, html=True), name='frontend')
    else:
        @app.get('/')
        def build_required():
            return JSONResponse({'message': 'Önce npm --prefix frontend run build komutunu çalıştırın.'}, status_code=503)
    return app
