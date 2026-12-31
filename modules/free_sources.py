"""Anahtar gerektirmeyen, ücretsiz gerçek veri kaynakları.

Her fonksiyon doğrulanmış bir göstergeyi alır ve (durum, veri, kaynak_zamanı, mesaj)
döndürür. HTTP/zaman aşımı hataları `providers.fetch` içinde ortak olarak ele alınır.

Kaynaklar ve kullanım koşulları: README'deki "Ücretsiz kaynaklar" bölümü.
"""

from datetime import datetime, timezone
import ipaddress
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
import threading
import time

import requests

from utils.indicators import parse_indicator

USER_AGENT = "IoC-Platform/1.0 (+https://github.com/MemoS778/IoC-platform)"
TIMEOUT = (5, 20)


def _get(url, **kwargs):
    headers = {"User-Agent": USER_AGENT, **kwargs.pop("headers", {})}
    return requests.get(url, headers=headers, timeout=kwargs.pop("timeout", TIMEOUT), **kwargs)


class HTTPStatus(Exception):
    """Kaynağın HTTP durumunu ortak hata eşlemesine taşır."""

    def __init__(self, response):
        super().__init__(response.status_code)
        self.response = response


def _json(response):
    if response.status_code == 404:
        return None
    if response.status_code >= 400:
        raise HTTPStatus(response)
    return response.json()


# --- RDAP: kayıt ve sahiplik bilgisi --------------------------------------------------

def _vcard_name(entity):
    for item in (entity.get("vcardArray") or [None, []])[1]:
        if isinstance(item, list) and len(item) >= 4 and item[0] in ("fn", "org") and isinstance(item[3], str):
            return item[3].strip()
    return None


def _events(payload):
    events = {}
    for event in payload.get("events") or []:
        action, date = event.get("eventAction"), event.get("eventDate")
        if isinstance(action, str) and isinstance(date, str):
            events[action] = date
    return events


def _entities(payload, depth=0):
    for entity in payload.get("entities") or []:
        if isinstance(entity, dict):
            yield entity
            if depth < 2:
                yield from _entities(entity, depth + 1)


def rdap(indicator):
    kind = "ip" if indicator.kind == "ip" else "domain"
    payload = _json(_get(f"https://rdap.org/{kind}/{indicator.value}",
                         headers={"Accept": "application/rdap+json, application/json"}))
    if payload is None:
        return "not_found", {}, None, "RDAP kaydı bulunamadı; bu uzantı RDAP hizmeti vermiyor olabilir."
    events = _events(payload)
    roles = {}
    for entity in _entities(payload):
        name = _vcard_name(entity)
        for role in entity.get("roles") or []:
            if name and role in ("registrar", "registrant", "abuse", "technical", "administrative") and role not in roles:
                roles[role] = name
    if kind == "ip":
        start, end = payload.get("startAddress"), payload.get("endAddress")
        if start and end:
            low, high = ipaddress.ip_address(start), ipaddress.ip_address(end)
            if not low <= ipaddress.ip_address(indicator.value) <= high:
                raise ValueError("RDAP aralığı göstergeyi kapsamıyor")
        data = {
            "network_name": payload.get("name"), "handle": payload.get("handle"),
            "range": f"{start} – {end}" if start and end else None,
            "country": payload.get("country"), "allocation": payload.get("type"),
            "organization": roles.get("registrant") or roles.get("administrative") or roles.get("technical"),
            "abuse_contact": roles.get("abuse"),
            "registered": events.get("registration"), "last_changed": events.get("last changed"),
        }
        return "ok", data, events.get("last changed"), ""
    name = (payload.get("ldhName") or "").lower().rstrip(".")
    if name and parse_indicator(name) != indicator:
        raise ValueError("RDAP alan adı uyuşmazlığı")
    data = {
        "registrar": roles.get("registrar"), "registrant": roles.get("registrant"),
        "registered": events.get("registration"), "expires": events.get("expiration"),
        "last_changed": events.get("last changed"),
        "status": [s for s in payload.get("status") or [] if isinstance(s, str)],
        "nameservers": sorted({(n.get("ldhName") or "").lower().rstrip(".")
                               for n in payload.get("nameservers") or [] if isinstance(n, dict) and n.get("ldhName")}),
    }
    if data["registered"]:
        try:
            created = datetime.fromisoformat(data["registered"].replace("Z", "+00:00"))
            data["age_days"] = (datetime.now(timezone.utc) - created).days
        except ValueError:
            pass
    return "ok", data, events.get("last changed"), ""


# --- DNS: Cloudflare DNS-over-HTTPS ------------------------------------------------------

DNS_TYPES = {"A": 1, "AAAA": 28, "MX": 15, "NS": 2, "TXT": 16}


def dns(indicator):
    records = {}
    for name, number in DNS_TYPES.items():
        payload = _json(_get("https://cloudflare-dns.com/dns-query",
                             params={"name": indicator.value, "type": name},
                             headers={"Accept": "application/dns-json"}))
        if payload is None:
            raise ValueError("DNS yanıtı yok")
        status = payload.get("Status")
        if status == 3:
            return "not_found", {"rcode": "NXDOMAIN"}, None, "Alan adı DNS'te çözümlenmiyor (NXDOMAIN)."
        if status != 0:
            raise ValueError("DNS hata kodu")
        values = []
        for answer in payload.get("Answer") or []:
            if answer.get("type") != number or not isinstance(answer.get("data"), str):
                continue
            value = answer["data"].strip()
            if name in ("A", "AAAA"):
                ipaddress.ip_address(value)
            elif name == "MX":
                value = value.split()[-1]
            if name in ("MX", "NS"):
                value = value.lower().rstrip(".")
            if name == "TXT":
                value = value.strip('"')[:300]
            values.append(value)
        if values:
            records[name] = sorted(set(values))
    if not records:
        return "not_found", {"records": {}}, None, "Alan adı var ancak sorgulanan kayıt türleri boş."
    return "ok", {"records": records}, None, ""


# --- GreyNoise Community ------------------------------------------------------------------

def greynoise(indicator):
    response = _get(f"https://api.greynoise.io/v3/community/{indicator.value}",
                    headers={"Accept": "application/json"})
    if response.status_code not in (200, 404):
        raise HTTPStatus(response)
    payload = response.json()
    if payload.get("ip") and ipaddress.ip_address(payload["ip"]) != ipaddress.ip_address(indicator.value):
        raise ValueError("IP uyuşmazlığı")
    data = {key: payload.get(key) for key in ("noise", "riot", "classification", "name", "last_seen", "link")}
    if response.status_code == 404:
        return "not_found", data, None, "GreyNoise bu IP'yi internet taraması yaparken gözlemlemedi."
    return "ok", data, payload.get("last_seen"), ""


# --- CIRCL hashlookup -----------------------------------------------------------------------

HASH_PATHS = {"MD5": "md5", "SHA1": "sha1", "SHA256": "sha256"}
HASH_FIELDS = {"MD5": "MD5", "SHA1": "SHA-1", "SHA256": "SHA-256"}


def hashlookup(indicator):
    payload = _json(_get(f"https://hashlookup.circl.lu/lookup/{HASH_PATHS[indicator.algorithm]}/{indicator.value}",
                         headers={"Accept": "application/json"}))
    if payload is None:
        return "not_found", {}, None, "Hash bilinen dosya veritabanlarında yok; zararlı olduğu anlamına gelmez."
    echoed = payload.get(HASH_FIELDS[indicator.algorithm])
    if not isinstance(echoed, str) or echoed.lower() != indicator.value:
        raise ValueError("Hash uyuşmazlığı")
    data = {
        "file_name": payload.get("FileName"), "file_size": payload.get("FileSize"),
        "mimetype": payload.get("mimetype"), "database": payload.get("db") or payload.get("source"),
        "trust": payload.get("hashlookup:trust"), "known_parents": payload.get("hashlookup:parent-total"),
        "sha256": (payload.get("SHA-256") or "").lower() or None,
        "md5": (payload.get("MD5") or "").lower() or None, "sha1": (payload.get("SHA-1") or "").lower() or None,
        "known_malicious": payload.get("KnownMalicious") or None,
    }
    return "ok", data, None, ""


# --- Açık tehdit listeleri ---------------------------------------------------------------------

def _lines(text):
    for line in text.splitlines():
        line = line.split("#", 1)[0].split(";", 1)[0].strip()
        if line:
            yield line


def _parse_feodo(text):
    entries = {}
    for item in json.loads(text):
        entries[str(ipaddress.ip_address(item["ip_address"]))] = {
            "malware": item.get("malware"), "port": item.get("port"), "country": item.get("country"),
            "last_online": item.get("last_online"), "first_seen": item.get("first_seen"),
            "detail": " · ".join(str(x) for x in (item.get("malware"), f"port {item.get('port')}" if item.get("port") else None,
                                                  f"son çevrimiçi {item['last_online']}" if item.get("last_online") else None) if x)}
    return entries


def _parse_ip_lines(text):
    entries = {}
    for line in _lines(text):
        try:
            entries[str(ipaddress.ip_address(line.split()[0]))] = {"detail": ""}
        except ValueError:
            continue
    return entries


def _parse_spamhaus(text):
    networks = []
    for line in text.splitlines():
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if "cidr" in item:
            networks.append((ipaddress.ip_network(item["cidr"], strict=False), item.get("sblid", "")))
    return networks


def _parse_url_hosts(text):
    hosts = {}
    for line in _lines(text):
        host = urlsplit(line).hostname
        if host and "." in host:
            for name in {host.lower(), host.lower().removeprefix("www.")}:
                hosts.setdefault(name, {"detail": line[:200]})
    return hosts


def _parse_domains(text):
    return {line.lower().rstrip(".") for line in _lines(text) if "." in line and " " not in line}


FEEDS = {
    "feodo": {"name": "abuse.ch Feodo Tracker", "category": "Botnet C2 sunucusu", "types": ("ip",),
              "url": "https://feodotracker.abuse.ch/downloads/ipblocklist.json", "parse": _parse_feodo},
    "tor": {"name": "Tor Project çıkış düğümleri", "category": "Tor çıkış düğümü", "types": ("ip",),
            "url": "https://check.torproject.org/torbulkexitlist", "parse": _parse_ip_lines},
    "et_compromised": {"name": "Emerging Threats ele geçirilmiş IP'ler", "category": "Ele geçirilmiş / kötü niyetli host",
                       "types": ("ip",), "url": "https://rules.emergingthreats.net/blockrules/compromised-ips.txt",
                       "parse": _parse_ip_lines},
    "spamhaus_drop": {"name": "Spamhaus DROP", "category": "Ele geçirilmiş veya suç amaçlı ağ bloğu", "types": ("ip",),
                      "url": "https://www.spamhaus.org/drop/drop_v4.json", "parse": _parse_spamhaus},
    "spamhaus_drop_v6": {"name": "Spamhaus DROP (IPv6)", "category": "Ele geçirilmiş veya suç amaçlı ağ bloğu",
                         "types": ("ip",), "url": "https://www.spamhaus.org/drop/drop_v6.json", "parse": _parse_spamhaus},
    "urlhaus_domains": {"name": "URLhaus zararlı yazılım alan adları", "category": "Zararlı yazılım dağıtımı",
                        "types": ("domain",),
                        "url": "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-domains.txt",
                        "parse": _parse_domains},
    "phishing_filter": {"name": "phishing-filter alan adları", "category": "Oltalama (phishing) alan adı",
                        "types": ("domain",),
                        "url": "https://malware-filter.gitlab.io/malware-filter/phishing-filter-domains.txt",
                        "parse": _parse_domains},
    "blocklist_de": {"name": "blocklist.de saldırganları (48 saat)", "category": "Son 48 saatte saldırı raporu",
                     "types": ("ip",), "url": "https://lists.blocklist.de/lists/all.txt", "parse": _parse_ip_lines},
    "openphish": {"name": "OpenPhish oltalama URL'leri", "category": "Oltalama (phishing) alan adı", "types": ("domain",),
                  "url": "https://openphish.com/feed.txt", "parse": _parse_url_hosts},
    "phishing_db": {"name": "Phishing.Database aktif alan adları", "category": "Oltalama (phishing) alan adı",
                    "types": ("domain",),
                    "url": "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt",
                    "parse": _parse_domains},
}
FEED_TTL = 3600
FEED_WAIT = 8  # Sorgu, henüz inmemiş bir listeyi en fazla bu kadar saniye bekler.


def default_feed_dir():
    if os.environ.get("IOC_FEED_DIR"):
        return Path(os.environ["IOC_FEED_DIR"])
    database = os.environ.get("IOC_DATABASE_PATH")
    base = Path(database).parent if database else Path(__file__).resolve().parents[1] / "data"
    return base / "feeds"


def _iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat(timespec="seconds")


class FeedCache:
    """Listeleri arka planda indirir, diske yazar ve bellekte tutar.

    Sorgu hiçbir zaman uzun indirmeyi beklemez: liste hazır değilse en fazla FEED_WAIT
    saniye beklenir, sonra "yükleniyor" olarak raporlanır. Süresi dolan liste arka
    planda yenilenirken eski kopya kullanılmaya devam eder.
    """

    def __init__(self, ttl=FEED_TTL, downloader=None, directory=None, wait=FEED_WAIT):
        self.ttl, self.wait = ttl, wait
        self.downloader = downloader or self._download
        self.directory = directory
        self.entries, self.loading, self.lock = {}, {}, threading.Lock()

    @staticmethod
    def _download(url):
        response = _get(url, timeout=(10, 120))
        response.raise_for_status()
        return response.text

    def _dir(self):
        return Path(self.directory) if self.directory else default_feed_dir()

    def _load_disk(self, key):
        path = self._dir() / f"{key}.txt"
        try:
            return {"data": FEEDS[key]["parse"](path.read_text(encoding="utf-8")), "at": path.stat().st_mtime, "ok": True}
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def _refresh(self, key, done):
        try:
            text = self.downloader(FEEDS[key]["url"])
            parsed = FEEDS[key]["parse"](text)
            try:
                directory = self._dir()
                directory.mkdir(parents=True, exist_ok=True)
                temporary = directory / f"{key}.tmp"
                temporary.write_text(text, encoding="utf-8")
                temporary.replace(directory / f"{key}.txt")
            except OSError:
                pass  # Disk yazılamasa da bellek kopyası kullanılır.
            with self.lock:
                self.entries[key] = {"data": parsed, "at": time.time(), "ok": True}
        except Exception:
            with self.lock:
                if key not in self.entries:
                    self.entries[key] = {"data": None, "at": time.time(), "ok": False}
                else:
                    self.entries[key] = {**self.entries[key], "failed_refresh": True}
        finally:
            with self.lock:
                self.loading.pop(key, None)
            done.set()

    def _start(self, key):
        with self.lock:
            if key in self.loading:
                return self.loading[key]
            done = threading.Event()
            self.loading[key] = done
        threading.Thread(target=self._refresh, args=(key, done), daemon=True, name=f"feed-{key}").start()
        return done

    def get(self, key):
        with self.lock:
            cached = self.entries.get(key)
        if cached is None:
            cached = self._load_disk(key)
            if cached:
                with self.lock:
                    self.entries.setdefault(key, cached)
        if cached and cached["ok"]:
            if time.time() - cached["at"] >= self.ttl:
                self._start(key)
                return {**cached, "stale": True}
            return cached
        if cached and not cached["ok"] and time.time() - cached["at"] < 300:
            return cached  # Başarısız indirmeyi beş dakika boyunca yeniden deneme.
        self._start(key).wait(self.wait)
        with self.lock:
            fresh = self.entries.get(key)
        if fresh and fresh["ok"]:
            return fresh
        if key in self.loading:
            return {"data": None, "at": time.time(), "ok": False, "loading": True}
        return fresh or {"data": None, "at": time.time(), "ok": False}

    def snapshot(self):
        """Panel için listelerin anlık durumu; hiçbir zaman indirme beklemez."""
        lists = []
        for key, feed in FEEDS.items():
            with self.lock:
                cached, loading = self.entries.get(key), key in self.loading
            if cached is None:
                cached = self._load_disk(key)
                if cached:
                    with self.lock:
                        self.entries.setdefault(key, cached)
                elif not loading:
                    self._start(key)
                    loading = True
            ok = bool(cached and cached["ok"])
            stale = ok and time.time() - cached["at"] >= self.ttl
            if stale and not loading:
                self._start(key)
            lists.append({
                "key": key, "name": feed["name"], "category": feed["category"], "types": list(feed["types"]),
                "state": "ready" if ok and not stale else "stale" if ok else "loading" if loading else "failed",
                "entries": len(cached["data"]) if ok else None,
                "updated_at": _iso(cached["at"]) if ok else None,
            })
        with self.lock:
            feodo = self.entries.get("feodo")
        recent = []
        if feodo and feodo["ok"]:
            rows = [{"ip": ip, **{k: v for k, v in item.items() if k != "detail"}} for ip, item in feodo["data"].items()]
            recent = sorted(rows, key=lambda r: r.get("last_online") or r.get("first_seen") or "", reverse=True)[:8]
        with self.lock:
            phish = self.entries.get("openphish")
        phishing, seen = [], set()
        if phish and phish["ok"]:
            for host, item in phish["data"].items():
                bare = host.removeprefix("www.")
                if bare not in seen:
                    seen.add(bare)
                    phishing.append({"host": host, "url": item.get("detail")})
                if len(phishing) == 8:
                    break
        return {"lists": lists, "recent_c2": recent, "recent_phishing": phishing}

    def warm(self):
        """Uygulama açılışında tüm listeleri arka planda hazırla."""
        for key in FEEDS:
            if not self._load_disk(key):
                self._start(key)


feed_cache = FeedCache()


def _feed_match(key, data, indicator):
    if key.startswith("spamhaus"):
        address = ipaddress.ip_address(indicator.value)
        for network, sbl in data:
            if address.version == network.version and address in network:
                return f"{network} · {sbl}"
        return None
    if FEEDS[key]["types"] == ("domain",):
        labels = indicator.value.split(".")
        for i in range(len(labels) - 1):
            candidate = ".".join(labels[i:])
            if candidate in data:
                label = "Alan adının kendisi listede" if i == 0 else f"Üst alan adı listede: {candidate}"
                detail = data[candidate].get("detail") if isinstance(data, dict) else None
                return f"{label} · {detail}" if detail else label
        return None
    hit = data.get(indicator.value)
    return None if hit is None else (hit.get("detail") or "Listede")


def threat_feeds(indicator, cache=None):
    cache = cache or feed_cache
    matches, lists = [], []
    for key, feed in FEEDS.items():
        if indicator.kind not in feed["types"]:
            continue
        snapshot = cache.get(key)
        fetched = datetime.fromtimestamp(snapshot["at"], timezone.utc).isoformat()
        lists.append({"name": feed["name"], "ok": snapshot["ok"], "fetched_at": fetched,
                      "entries": len(snapshot["data"]) if snapshot["ok"] else 0, "stale": bool(snapshot.get("stale")),
                      "loading": bool(snapshot.get("loading"))})
        if not snapshot["ok"]:
            continue
        detail = _feed_match(key, snapshot["data"], indicator)
        if detail:
            matches.append({"list": feed["name"], "category": feed["category"], "detail": detail})
    usable = [item for item in lists if item["ok"]]
    if not usable:
        if any(item["loading"] for item in lists):
            return "error", {"matches": [], "lists": lists}, None, "Tehdit listeleri ilk kez indiriliyor; birkaç dakika sonra yeniden deneyin."
        raise requests.ConnectionError("Hiçbir liste indirilemedi")
    oldest = min(item["fetched_at"] for item in usable)
    loading = sum(item["loading"] for item in lists)
    failed = len(lists) - len(usable) - loading
    notes = []
    if loading:
        notes.append(f"{loading} liste henüz indiriliyor")
    if failed:
        notes.append(f"{failed} liste indirilemedi")
    message = ("; ".join(notes) + "; sonuç kısmi.") if notes else ""
    return "ok", {"matches": matches, "lists": lists}, oldest, message


FETCHERS = {"rdap": rdap, "dns": dns, "greynoise": greynoise, "hashlookup": hashlookup, "threatfeeds": threat_feeds}
