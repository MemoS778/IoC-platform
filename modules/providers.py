"""Kaynak çağrıları ve ortak sonuç sözleşmesi. Gizli anahtarlar kaydedilmez."""

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import ipaddress
import math
import re
from urllib.parse import quote

import requests

from modules.free_sources import FETCHERS as FEED_FETCHERS, HTTPStatus
from modules.recon import FETCHERS as RECON_FETCHERS, SourceRateLimited

FETCHERS = {**FEED_FETCHERS, **RECON_FETCHERS}
from utils.indicators import parse_indicator

PROVIDERS = {
    "threatfeeds": {"name": "Açık Tehdit Listeleri", "types": ("ip", "domain"), "key": None, "interval": 0, "daily": 100000, "ttl": 3600,
                    "category": "Tehdit listesi", "homepage": "https://feodotracker.abuse.ch/",
                    "description": "Feodo Tracker C2, Tor çıkış düğümleri, Emerging Threats, Spamhaus DROP, URLhaus ve oltalama alan adı listelerinde eşleşme."},
    "otx": {"name": "AlienVault OTX", "types": ("ip", "domain", "hash"), "key": None, "interval": 1, "daily": 1000, "ttl": 3600,
            "category": "Topluluk istihbaratı", "homepage": "https://otx.alienvault.com/",
            "description": "Göstergenin geçtiği topluluk istihbarat raporları (pulse), zararlı yazılım aileleri, tehdit aktörleri ve etiketler."},
    "subdomains": {"name": "Alt alan adları", "types": ("domain",), "key": None, "interval": 2, "daily": 300, "ttl": 86400,
                   "category": "Saldırı yüzeyi", "homepage": "https://crt.sh/",
                   "description": "Certificate Transparency (crt.sh, CertSpotter) ve HackerTarget ile pasif alt alan adı keşfi; her ad DNS ile çözülür."},
    "footprint": {"name": "Web ayak izi", "types": ("domain",), "key": None, "interval": 1, "daily": 1000, "ttl": 86400,
                  "category": "Popülerlik, geçmiş, e-posta", "homepage": "https://tranco-list.eu/",
                  "description": "Tranco popülerlik sırası, Wayback Machine ilk/son arşiv tarihi, SPF, DMARC ve DNSSEC durumu."},
    "dshield": {"name": "SANS ISC DShield", "types": ("ip",), "key": None, "interval": 1, "daily": 1000, "ttl": 3600,
                "category": "Saldırı sensörleri", "homepage": "https://isc.sans.edu/",
                "description": "Dünya genelindeki DShield sensörlerine raporlanan saldırılar ve IP'nin tehdit listesi geçmişi."},
    "ripestat": {"name": "RIPEstat", "types": ("ip",), "key": None, "interval": 1, "daily": 2000, "ttl": 86400,
                 "category": "Yönlendirme ve konum", "homepage": "https://stat.ripe.net/",
                 "description": "BGP prefix, ASN sahibi, kayıt otoritesi, abuse iletişimi ve coğrafi konum (RIPE NCC)."},
    "reverseip": {"name": "Ters IP", "types": ("ip",), "key": None, "interval": 2, "daily": 40, "ttl": 86400,
                  "category": "Ortak barındırma", "homepage": "https://hackertarget.com/reverse-ip-lookup/",
                  "description": "Aynı IP adresinde barınan alan adları (HackerTarget, günlük ücretsiz sınır)."},
    "urlscan": {"name": "urlscan.io", "types": ("ip", "domain"), "key": None, "interval": 2, "daily": 500, "ttl": 3600,
                "category": "Geçmiş taramalar", "homepage": "https://urlscan.io/",
                "description": "Göstergeyle ilgili herkese açık sayfa taramaları: sunucu, ülke, sayfa başlığı ve ekran görüntüsü."},
    "greynoise": {"name": "GreyNoise", "types": ("ip",), "key": None, "interval": 2, "daily": 50, "ttl": 21600,
                  "category": "İnternet taraması", "homepage": "https://viz.greynoise.io/",
                  "description": "IP'nin internet genelinde tarama yaparken görülüp görülmediği ve sınıflaması (Community API)."},
    "internetdb": {"name": "InternetDB", "types": ("ip",), "key": None, "interval": 1, "daily": 1000, "ttl": 3600,
                   "category": "Ağ görünürlüğü", "homepage": "https://internetdb.shodan.io/",
                   "description": "Açık portlar, host adları, CPE ve olası CVE kayıtları (Shodan, haftalık)."},
    "rdap": {"name": "RDAP", "types": ("ip", "domain"), "key": None, "interval": 1, "daily": 2000, "ttl": 86400,
             "category": "Kayıt ve sahiplik", "homepage": "https://about.rdap.org/",
             "description": "IP bloğu sahibi ve ülke; alan adı için kayıt kuruluşu, kayıt tarihi ve yaşı."},
    "dns": {"name": "DNS", "types": ("domain",), "key": None, "interval": 0, "daily": 10000, "ttl": 3600,
            "category": "Altyapı", "homepage": "https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/",
            "description": "A, AAAA, MX, NS ve TXT kayıtları (Cloudflare DNS-over-HTTPS)."},
    "hashlookup": {"name": "CIRCL hashlookup", "types": ("hash",), "key": None, "interval": 1, "daily": 2000, "ttl": 86400,
                   "category": "Bilinen dosya", "homepage": "https://hashlookup.circl.lu/",
                   "description": "Hash'in NSRL ve paket depoları gibi bilinen dosya veritabanlarında olup olmadığı."},
    "virustotal": {"name": "VirusTotal", "types": ("ip", "domain", "hash"), "key": "VIRUSTOTAL_API_KEY", "interval": 16, "daily": 500, "ttl": 3600,
                   "category": "Çoklu motor taraması", "homepage": "https://www.virustotal.com/",
                   "description": "IP, domain ve dosya hash'leri için motor tespitleri. Ücretsiz hesap anahtarı gerekir."},
    "abuseipdb": {"name": "AbuseIPDB", "types": ("ip",), "key": "ABUSEIPDB_API_KEY", "interval": 1, "daily": 1000, "ttl": 3600,
                  "category": "Kötüye kullanım raporu", "homepage": "https://www.abuseipdb.com/",
                  "description": "Topluluk kötüye kullanım raporları ve güven puanı. Ücretsiz hesap anahtarı gerekir."},
}
STATUS_LABELS = {
    "ok": "Veri alındı", "not_found": "Kayıt yok", "missing_key": "Anahtar gerekli",
    "unauthorized": "Erişim reddedildi", "rate_limited": "Kota / bekleme",
    "timeout": "Zaman aşımı", "error": "Kaynak hatası", "invalid_response": "Geçersiz yanıt",
}


def result(provider, status, message="", data=None, source_updated_at=None):
    return {
        "provider": provider, "status": status, "message": message,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "source_updated_at": source_updated_at, "cached": False, "data": data or {},
    }


def _timestamp(value):
    if value is None:
        return None
    return datetime.fromtimestamp(value, timezone.utc).isoformat()


def retry_after_seconds(value, now=None, fallback=60):
    """HTTP saniye/tarih biçimlerini sunucunun beklemesini kısaltmadan oku."""
    value = str(value).strip()
    try:
        if re.fullmatch(r"[0-9]+", value):
            return max(0, int(value))
        deadline = parsedate_to_datetime(value)
        if deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=timezone.utc)
        return max(0, math.ceil((deadline - (now or datetime.now(timezone.utc))).total_seconds()))
    except (ValueError, TypeError, OverflowError):
        return fallback


def validate_vt_identity(obj, indicator):
    expected_type = {"ip": "ip_address", "domain": "domain", "hash": "file"}[indicator.kind]
    if obj["type"] != expected_type:
        raise ValueError("Gösterge türü uyuşmazlığı")
    identity = obj["id"]
    if not isinstance(identity, str):
        raise ValueError("Geçersiz gösterge kimliği")
    if indicator.kind == "hash":
        if not re.fullmatch(r"[0-9a-fA-F]{64}", identity):
            raise ValueError("Geçersiz dosya kimliği")
        attrs = obj["attributes"]
        sha256 = attrs.get("sha256", identity)
        if not isinstance(sha256, str) or sha256.lower() != identity.lower():
            raise ValueError("SHA256 uyuşmazlığı")
        actual = identity if indicator.algorithm == "SHA256" else attrs[indicator.algorithm.lower()]
        if not isinstance(actual, str) or actual.lower() != indicator.value:
            raise ValueError("Dosya hash uyuşmazlığı")
    elif parse_indicator(identity) != indicator:
        raise ValueError("Gösterge kimliği uyuşmazlığı")


def http_error(provider, response):
    if response.status_code in (401, 403):
        return result(provider, "unauthorized", "API anahtarını ve hesabın erişim yetkisini kontrol edin.")
    if response.status_code == 429:
        item = result(provider, "rate_limited", "Kaynak istek sınırını bildirdi. Daha sonra yeniden deneyin.")
        wait = retry_after_seconds(response.headers.get("Retry-After"), fallback=None)
        item["retry_after"] = wait if wait is not None else 60
        item["retry_after_known"] = wait is not None
        return item
    return result(provider, "error", f"Kaynak HTTP {response.status_code} yanıtı verdi.")


def fetch_keyless(provider, indicator):
    try:
        status, data, updated, message = FETCHERS[provider](indicator)
        return result(provider, status, message, data=data, source_updated_at=updated)
    except HTTPStatus as exc:
        return http_error(provider, exc.response)
    except SourceRateLimited:
        item = result(provider, "rate_limited", "Kaynağın günlük ücretsiz sorgu sınırı doldu. Yarın yeniden deneyin.")
        item["retry_after"] = 3600
        item["retry_after_known"] = False
        return item
    except requests.Timeout:
        return result(provider, "timeout", "Kaynak 20 saniyelik okuma süresi içinde yanıt vermedi.")
    except requests.exceptions.JSONDecodeError:
        return result(provider, "invalid_response", "Kaynak geçerli bir JSON yanıtı döndürmedi.")
    except requests.RequestException:
        return result(provider, "error", "Kaynağa bağlanılamadı. Ağ bağlantınızı kontrol edin.")
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, OSError):
        return result(provider, "invalid_response", "Kaynak yanıtı beklenen veri sözleşmesine uymuyor.")


def fetch(provider, indicator, api_key=""):
    if provider not in PROVIDERS or indicator.kind not in PROVIDERS[provider]["types"]:
        raise ValueError("Desteklenmeyen kaynak veya gösterge türü")
    if provider in FETCHERS:
        return fetch_keyless(provider, indicator)
    value = quote(indicator.value, safe="")
    headers = {"Accept": "application/json", "User-Agent": "IoC-Platform/1.0"}
    params = None
    if provider == "internetdb":
        url = f"https://internetdb.shodan.io/{value}"
    elif provider == "virustotal":
        resource = {"ip": "ip_addresses", "domain": "domains", "hash": "files"}[indicator.kind]
        url = f"https://www.virustotal.com/api/v3/{resource}/{value}"
        headers["x-apikey"] = api_key
    elif provider == "abuseipdb":
        url = "https://api.abuseipdb.com/api/v2/check"
        headers["Key"] = api_key
        params = {"ipAddress": indicator.value, "maxAgeInDays": 90}
    try:
        response = requests.get(url, headers=headers, params=params, timeout=(5, 20))
        if response.status_code == 404:
            return result(provider, "not_found", "Kaynakta kayıt bulunamadı; güvenli olduğu anlamına gelmez.")
        if response.status_code >= 400:
            return http_error(provider, response)
        payload = response.json()
        if provider == "internetdb":
            if ipaddress.ip_address(payload["ip"]) != ipaddress.ip_address(indicator.value):
                raise ValueError("IP uyuşmazlığı")
            data = {}
            for field in ("ports", "hostnames", "cpes", "tags", "vulns"):
                items = payload.get(field)
                if items is not None:
                    if not isinstance(items, list):
                        raise ValueError("Liste bekleniyor")
                    if field == "ports":
                        if any(type(x) is not int or not 0 <= x <= 65535 for x in items):
                            raise ValueError("Geçersiz port")
                    elif any(not isinstance(x, str) for x in items):
                        raise ValueError("Geçersiz alan")
                data[field] = items
            return result(provider, "ok", data=data)
        if provider == "virustotal":
            attrs = payload["data"]["attributes"]
            if not isinstance(attrs, dict):
                raise ValueError("Nitelikler bekleniyor")
            validate_vt_identity(payload["data"], indicator)
            stats = attrs.get("last_analysis_stats")
            if stats is not None and (not isinstance(stats, dict) or any(type(x) is not int or x < 0 for x in stats.values())):
                raise ValueError("Geçersiz tespit sayıları")
            fields = ("reputation", "country", "asn", "as_owner", "categories", "type_description", "size", "meaningful_name", "sha256", "whois")
            data = {key: attrs.get(key) for key in fields}
            data["stats"] = stats
            return result(provider, "ok", data=data, source_updated_at=_timestamp(attrs.get("last_analysis_date")))
        data = payload["data"]
        if ipaddress.ip_address(data["ipAddress"]) != ipaddress.ip_address(indicator.value):
            raise ValueError("IP uyuşmazlığı")
        score = data.get("abuseConfidenceScore")
        if score is not None and (type(score) is not int or not 0 <= score <= 100):
            raise ValueError("Geçersiz kaynak skoru")
        for field in ("totalReports", "numDistinctUsers"):
            number = data.get(field)
            if number is not None and (type(number) is not int or number < 0):
                raise ValueError("Geçersiz rapor sayısı")
        fields = ("abuseConfidenceScore", "totalReports", "numDistinctUsers", "countryCode", "isp", "usageType", "domain", "lastReportedAt", "isTor")
        return result(provider, "ok", data={key: data.get(key) for key in fields})
    except requests.Timeout:
        return result(provider, "timeout", "Kaynak 20 saniyelik okuma süresi içinde yanıt vermedi.")
    except requests.exceptions.JSONDecodeError:
        return result(provider, "invalid_response", "Kaynak geçerli bir JSON yanıtı döndürmedi.")
    except requests.RequestException:
        return result(provider, "error", "Kaynağa bağlanılamadı. Ağ bağlantınızı kontrol edin.")
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, OSError):
        return result(provider, "invalid_response", "Kaynak yanıtı beklenen veri sözleşmesine uymuyor.")
