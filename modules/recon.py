"""Derin, pasif keşif kaynakları (anahtarsız).

Hiçbiri hedef sisteme doğrudan bağlanmaz: Certificate Transparency kayıtları, pasif DNS
benzeri arşivler, topluluk istihbaratı ve kayıt otoriteleri sorgulanır. Her fonksiyon
(durum, veri, kaynak_zamanı, mesaj) döndürür; HTTP ve zaman aşımı hataları
`providers.fetch_keyless` içinde ortak olarak ele alınır.

Ayrıca her kaynağın arayüz ifadesi (finding), bilgi satırları (facts) ve kanıt tonu
(tone) burada tanımlanır; `utils/evidence.py` bunları kullanır.
"""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import ipaddress
import re
import time

import requests

from modules.free_sources import HTTPStatus, _get, _json

LABEL = re.compile(r"^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$")
MAX_RESOLVE = 150  # Bir sorguda DNS ile çözülecek en fazla alt alan adı.
HT_LIMIT_MARKERS = ("API count exceeded", "Increase Quota")


class SourceRateLimited(Exception):
    """Ücretsiz katmanın günlük sınırı doldu (metin yanıtla bildirilir)."""


def _valid_name(name, domain):
    name = name.strip().lower().rstrip(".")
    if name.startswith("*."):
        name = name[2:]
    if not (name == domain or name.endswith("." + domain)):
        return None
    return name if all(LABEL.match(part) for part in name.split(".")) else None


def _ht_text(url):
    response = _get(url)
    if response.status_code >= 400:
        raise HTTPStatus(response)
    text = response.text.strip()
    if any(marker in text for marker in HT_LIMIT_MARKERS):
        raise SourceRateLimited(text)
    return text


# --- Alt alan adları: saldırı yüzeyi ---------------------------------------------------

RETRY_WAIT = 2.0


def _get_retry(url, attempts=3, **kwargs):
    """crt.sh ve CertSpotter yoğunlukta sık 502/503 verir; kısa aralıkla yeniden dener."""
    for attempt in range(attempts):
        try:
            response = _get(url, **kwargs)
        except requests.Timeout:
            if attempt == attempts - 1:
                raise
            time.sleep(RETRY_WAIT)
            continue
        if response.status_code < 500 or attempt == attempts - 1:
            return response
        time.sleep(RETRY_WAIT * (attempt + 1))
    return response


def _crtsh(domain):
    response = _get_retry(f"https://crt.sh/?q=%25.{domain}&output=json", timeout=(5, 50))
    if response.status_code >= 400:
        raise HTTPStatus(response)
    rows = response.json()
    names, certificates, years, issuers = set(), set(), Counter(), Counter()
    first = last = None
    for row in rows:
        for value in str(row.get("name_value", "")).split("\n"):
            name = _valid_name(value, domain)
            if name:
                names.add(name)
        identity = row.get("id")
        if identity in certificates:
            continue
        certificates.add(identity)
        start = str(row.get("not_before") or "")[:10]
        if start:
            years[start[:4]] += 1
            first = min(first or start, start)
            last = max(last or start, start)
        issuer = re.search(r"O=([^,]+)", str(row.get("issuer_name") or ""))
        if issuer:
            issuers[issuer.group(1).strip('"')] += 1
    stats = {"total": len(certificates), "first_seen": first, "last_seen": last,
             "by_year": dict(sorted(years.items())), "issuers": issuers.most_common(5)}
    return names, stats


def _certspotter(domain):
    payload = _json(_get_retry(f"https://api.certspotter.com/v1/issuances?domain={domain}"
                               "&include_subdomains=true&expand=dns_names"))
    names = set()
    for row in payload or []:
        for value in row.get("dns_names") or []:
            name = _valid_name(value, domain)
            if name:
                names.add(name)
    return names


def _hackertarget_hosts(domain):
    text = _ht_text(f"https://api.hackertarget.com/hostsearch/?q={domain}")
    pairs = {}
    if "," not in text:
        return pairs  # "No records found" vb.
    for line in text.splitlines():
        host, _, address = line.partition(",")
        name = _valid_name(host, domain)
        if name:
            try:
                pairs.setdefault(name, set()).add(str(ipaddress.ip_address(address.strip())))
            except ValueError:
                pairs.setdefault(name, set())
    return pairs


def _resolve(name):
    try:
        response = _get("https://cloudflare-dns.com/dns-query", params={"name": name, "type": "A"},
                        headers={"Accept": "application/dns-json"}, timeout=(4, 8))
        answers = response.json().get("Answer") or []
        return sorted({a["data"] for a in answers if a.get("type") == 1})
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return None  # Çözülemedi (ağ hatası); "kaydı yok" ile karıştırılmaz.


def subdomains(indicator):
    domain = indicator.value
    parts, found, certificates = [], {}, None

    def run(name, call):
        try:
            return name, call(domain), None
        except SourceRateLimited:
            return name, None, "günlük ücretsiz sınır doldu"
        except HTTPStatus as exc:
            return name, None, f"HTTP {exc.response.status_code}"
        except requests.Timeout:
            return name, None, "zaman aşımı"
        except (requests.RequestException, ValueError, KeyError, TypeError):
            return name, None, "bağlanılamadı"

    with ThreadPoolExecutor(3) as pool:
        outcomes = list(pool.map(lambda job: run(*job), [
            ("crt.sh", _crtsh), ("CertSpotter", _certspotter), ("HackerTarget", _hackertarget_hosts)]))
    for name, value, error in outcomes:
        if error:
            parts.append({"name": name, "ok": False, "count": 0, "message": error})
            continue
        if name == "crt.sh":
            value, certificates = value
        names = value.keys() if isinstance(value, dict) else value
        for sub in names:
            entry = found.setdefault(sub, {"name": sub, "ips": set(), "sources": []})
            entry["sources"].append(name)
            if isinstance(value, dict):
                entry["ips"].update(value[sub])
        parts.append({"name": name, "ok": True, "count": len(names)})
    if not any(p["ok"] for p in parts):
        raise requests.ConnectionError("; ".join(f"{p['name']}: {p['message']}" for p in parts))
    found.pop(domain, None)  # Sorgulanan alan adı kendisi alt alan adı sayılmaz.
    if not found:
        return "not_found", {"subdomains": [], "sources": parts, "certificates": certificates}, None, \
            "Pasif kaynaklarda alt alan adı bulunamadı; olmadığı anlamına gelmez."
    ordered = sorted(found.values(), key=lambda e: list(reversed(e["name"].split("."))))
    unresolved = [e for e in ordered if not e["ips"]]
    pending = unresolved[:MAX_RESOLVE]
    with ThreadPoolExecutor(16) as pool:
        for entry, addresses in zip(pending, pool.map(lambda e: _resolve(e["name"]), pending)):
            # None: DNS sorgusu başarısız; []: ad var ama A kaydı yok (eski/iç ad olabilir).
            entry["state"] = "unchecked" if addresses is None else "live" if addresses else "no_a"
            entry["ips"].update(addresses or [])
    rows = [{"name": e["name"], "ips": sorted(e["ips"]), "sources": e["sources"],
             "state": "live" if e["ips"] else e.get("state", "unchecked")} for e in ordered]
    unique_ips = sorted({ip for row in rows for ip in row["ips"]}, key=ipaddress.ip_address)
    data = {"subdomains": rows, "total": len(rows), "live": sum(1 for r in rows if r["ips"]),
            "unique_ips": unique_ips, "sources": parts, "certificates": certificates,
            "resolve_limit_hit": len(unresolved) > MAX_RESOLVE}
    failed = [p for p in parts if not p["ok"]]
    message = ("; ".join(f"{p['name']}: {p['message']}" for p in failed) + "; liste kısmi.") if failed else ""
    return "ok", data, None, message


# --- Web ayak izi ve e-posta güvenliği -------------------------------------------------------

def _txt(name):
    response = _get("https://cloudflare-dns.com/dns-query", params={"name": name, "type": "TXT"},
                    headers={"Accept": "application/dns-json"}, timeout=(4, 8))
    payload = response.json()
    values = ["".join(re.findall(r'"([^"]*)"', a.get("data", ""))) or a.get("data", "").strip('"')
              for a in payload.get("Answer") or [] if a.get("type") == 16]
    return values, bool(payload.get("AD"))


def _wayback_first(domain):
    response = _get(f"https://web.archive.org/cdx/search/cdx?url={domain}&output=json&limit=1&fl=timestamp",
                    timeout=(5, 15))
    rows = response.json() if response.status_code == 200 and response.text.strip() else []
    return rows[1][0] if len(rows) > 1 else None


def _wayback_last(domain):
    payload = _json(_get(f"https://archive.org/wayback/available?url={domain}&timestamp=99991231", timeout=(5, 15)))
    closest = ((payload or {}).get("archived_snapshots") or {}).get("closest") or {}
    return closest.get("timestamp")


def _stamp(value):
    return f"{value[:4]}-{value[4:6]}-{value[6:8]}" if value and len(value) >= 8 else None


def footprint(indicator):
    domain = indicator.value
    jobs = {
        "tranco": lambda: _json(_get(f"https://tranco-list.eu/api/ranks/domain/{domain}")),
        "first": lambda: _wayback_first(domain),
        "last": lambda: _wayback_last(domain),
        "txt": lambda: _txt(domain),
        "dmarc": lambda: _txt("_dmarc." + domain),
    }
    results, errors = {}, []
    with ThreadPoolExecutor(len(jobs)) as pool:
        futures = {key: pool.submit(job) for key, job in jobs.items()}
        for key, future in futures.items():
            try:
                results[key] = future.result()
            except (requests.RequestException, ValueError, KeyError, TypeError, IndexError, HTTPStatus):
                errors.append(key)
    if len(errors) == len(jobs):
        raise requests.ConnectionError("Ayak izi kaynaklarına ulaşılamadı")
    ranks = (results.get("tranco") or {}).get("ranks") or []
    txt, dnssec = results.get("txt") or ([], None)
    dmarc_values = (results.get("dmarc") or ([], None))[0]
    spf = next((v for v in txt if v.lower().startswith("v=spf1")), None)
    dmarc = next((v for v in dmarc_values if v.lower().startswith("v=dmarc1")), None)
    policy = re.search(r"\bp=([a-z]+)", dmarc or "", re.I)
    spf_all = re.search(r"([~?+-])all\b", spf or "")
    data = {
        "tranco": {"rank": ranks[0]["rank"], "date": ranks[0]["date"],
                   "best_30d": min(r["rank"] for r in ranks[:30])} if ranks else ({"rank": None} if "tranco" in results else None),
        "wayback": {"first": _stamp(results.get("first")), "last": _stamp(results.get("last"))}
        if "first" in results or "last" in results else None,
        "email": {"spf": spf, "spf_all": spf_all.group(1) + "all" if spf_all else None,
                  "dmarc": dmarc, "dmarc_policy": policy.group(1).lower() if policy else None}
        if "txt" in results or "dmarc" in results else None,
        "dnssec": dnssec,
    }
    names = {"tranco": "Tranco", "first": "Wayback", "last": "Wayback", "txt": "SPF", "dmarc": "DMARC"}
    message = (", ".join(sorted({names[e] for e in errors})) + " sorgulanamadı.") if errors else ""
    updated = ranks[0]["date"] + "T00:00:00+00:00" if ranks else None
    return "ok", data, updated, message


# --- AlienVault OTX: topluluk istihbarat raporları -----------------------------------------

def _otx_section(indicator):
    if indicator.kind == "hash":
        return "file"
    if indicator.kind == "domain":
        return "domain"
    return "IPv6" if ipaddress.ip_address(indicator.value).version == 6 else "IPv4"


def otx(indicator):
    payload = _json(_get(f"https://otx.alienvault.com/api/v1/indicators/{_otx_section(indicator)}/{indicator.value}/general",
                         headers={"Accept": "application/json"}, timeout=(5, 25)))
    if payload is None:
        return "not_found", {}, None, "OTX'te bu göstergeyle ilgili kayıt yok."
    info = payload.get("pulse_info") or {}
    pulses = sorted(info.get("pulses") or [], key=lambda p: p.get("modified") or p.get("created") or "", reverse=True)
    tags, families, adversaries = Counter(), Counter(), Counter()
    for pulse in pulses:
        tags.update(t.strip().lower() for t in pulse.get("tags") or [] if isinstance(t, str) and t.strip())
        for family in pulse.get("malware_families") or []:
            name = family.get("display_name") if isinstance(family, dict) else family
            if name:
                families[name] += 1
        if pulse.get("adversary"):
            adversaries[pulse["adversary"]] += 1
    for group in (info.get("related") or {}).values():
        for name in (group or {}).get("malware_families") or []:
            families[name if isinstance(name, str) else name.get("display_name")] += 1
    validation = [v.get("message") or v.get("name") for v in payload.get("validation") or [] if isinstance(v, dict)]
    data = {
        "pulse_count": info.get("count") or 0,
        "pulses": [{"id": p.get("id"), "name": p.get("name"), "created": p.get("created"),
                    "modified": p.get("modified"), "author": (p.get("author") or {}).get("username"),
                    "tlp": p.get("TLP") or p.get("tlp"), "tags": (p.get("tags") or [])[:6],
                    "adversary": p.get("adversary") or None,
                    "references": len(p.get("references") or [])} for p in pulses[:12]],
        "tags": tags.most_common(12), "malware_families": [f for f, _ in families.most_common(8) if f],
        "adversaries": [a for a, _ in adversaries.most_common(5)], "validation": [v for v in validation if v],
        "reputation": payload.get("reputation"), "country": payload.get("country_name"), "asn": payload.get("asn"),
    }
    updated = pulses[0].get("modified") if pulses else None
    if updated and "+" not in updated and not updated.endswith("Z"):
        updated += "+00:00"
    return "ok", data, updated, ""


# --- SANS ISC / DShield: saldırı sensörleri ------------------------------------------------

def dshield(indicator):
    payload = _json(_get(f"https://isc.sans.edu/api/ip/{indicator.value}?json", headers={"Accept": "application/json"}))
    ip = (payload or {}).get("ip") if isinstance(payload, dict) else None
    if not isinstance(ip, dict):
        return "not_found", {}, None, "SANS ISC bu IP için kayıt döndürmedi."
    feeds = ip.get("threatfeeds") if isinstance(ip.get("threatfeeds"), dict) else {}
    data = {
        "reports": ip.get("count"), "targets": ip.get("attacks"), "first": ip.get("mindate"), "last": ip.get("maxdate"),
        "risk": ip.get("maxrisk"), "asn": ip.get("as"), "as_name": ip.get("asname"), "as_country": ip.get("ascountry"),
        "network": (ip.get("network") or "").replace("\\/", "/") or None, "cloud": ip.get("cloud"),
        "abuse": ip.get("asabusecontact"), "comment": ip.get("comment"),
        "threatfeeds": [{"name": name, "first": (v or {}).get("firstseen"), "last": (v or {}).get("lastseen")}
                        for name, v in feeds.items()],
    }
    return "ok", data, (ip.get("updated") or None), ""


def top_attackers(limit=10):
    """Bugün DShield sensörlerine en çok rapor edilen kaynak IP'ler."""
    rows = _json(_get(f"https://isc.sans.edu/api/topips/records/{limit}?json")) or []
    return [{"ip": r.get("source"), "reports": r.get("reports"), "targets": r.get("targets")}
            for r in rows if isinstance(r, dict) and r.get("source")]


# --- RIPEstat: yönlendirme, sahiplik, konum ------------------------------------------------

def _ripe(call, resource):
    payload = _json(_get(f"https://stat.ripe.net/data/{call}/data.json?resource={resource}&sourceapp=ioc-platform"))
    return (payload or {}).get("data") or {}


def ripestat(indicator):
    value = indicator.value
    with ThreadPoolExecutor(3) as pool:
        prefix, abuse, geo = pool.map(lambda call: _ripe(call, value),
                                      ("prefix-overview", "abuse-contact-finder", "maxmind-geo-lite"))
    location = next((loc for res in geo.get("located_resources") or [] for loc in res.get("locations") or []), {})
    data = {
        "prefix": prefix.get("resource"), "announced": prefix.get("announced"),
        "asns": [{"asn": a.get("asn"), "holder": a.get("holder")} for a in prefix.get("asns") or []],
        "registry": (prefix.get("block") or {}).get("desc"),
        "abuse_contacts": abuse.get("abuse_contacts") or [],
        "geo": {"country": location.get("country"), "city": location.get("city") or None,
                "lat": location.get("latitude"), "lon": location.get("longitude")} if location else None,
    }
    if not data["prefix"] and not data["asns"] and not data["geo"]:
        return "not_found", data, None, "RIPEstat bu adres için yönlendirme kaydı döndürmedi."
    return "ok", data, None, ""


# --- HackerTarget ters IP: aynı adreste barınan alan adları --------------------------------

def reverseip(indicator):
    text = _ht_text(f"https://api.hackertarget.com/reverseiplookup/?q={indicator.value}")
    if not text or "No DNS A records" in text or "No records" in text or " " in text.splitlines()[0]:
        return "not_found", {"domains": []}, None, "Bu IP'de barınan alan adı kaydı bulunamadı."
    domains = sorted({line.strip().lower() for line in text.splitlines() if "." in line and " " not in line.strip()})
    return "ok", {"domains": domains, "total": len(domains)}, None, ""


# --- urlscan.io: herkese açık geçmiş taramalar ---------------------------------------------

def urlscan(indicator):
    query = f"page.domain:{indicator.value}" if indicator.kind == "domain" else f'page.ip:"{indicator.value}"'
    payload = _json(_get("https://urlscan.io/api/v1/search/", params={"q": query, "size": 10},
                         headers={"Accept": "application/json"}))
    results = (payload or {}).get("results") or []
    if not results:
        return "not_found", {"scans": [], "total": 0}, None, "urlscan.io'da herkese açık tarama yok."
    scans = []
    for r in results:
        page, task = r.get("page") or {}, r.get("task") or {}
        uuid = r.get("_id") or ""
        scans.append({"id": uuid if re.fullmatch(r"[0-9a-f-]{36}", uuid) else None, "time": task.get("time"),
                      "url": page.get("url") or task.get("url"), "domain": page.get("domain"), "ip": page.get("ip"),
                      "country": page.get("country"), "server": page.get("server"), "asn": page.get("asnname"),
                      "status": page.get("status"), "title": page.get("title")})
    return "ok", {"scans": scans, "total": (payload or {}).get("total")}, scans[0]["time"], ""


FETCHERS = {"subdomains": subdomains, "footprint": footprint, "otx": otx, "dshield": dshield,
            "ripestat": ripestat, "reverseip": reverseip, "urlscan": urlscan}


# --- Arayüz ifadeleri -------------------------------------------------------------------------

def _n(value):
    return f"{value:,}".replace(",", ".") if isinstance(value, int) else value


def finding(provider, data):
    if provider == "subdomains":
        return (f"{_n(data.get('total', 0))} alt alan adı · {_n(data.get('live', 0))} tanesi çözümleniyor · "
                f"{_n(len(data.get('unique_ips') or []))} benzersiz IP")
    if provider == "footprint":
        parts = []
        rank = (data.get("tranco") or {}).get("rank")
        parts.append(f"Tranco #{_n(rank)}" if rank else "Popülerlik listesinde yok")
        first = (data.get("wayback") or {}).get("first")
        parts.append(f"ilk arşiv {first}" if first else "web arşivinde kaydı yok")
        email = data.get("email") or {}
        parts.append("DMARC " + (email.get("dmarc_policy") or "yok"))
        return " · ".join(parts)
    if provider == "otx":
        count = data.get("pulse_count") or 0
        if not count:
            return "Hiçbir OTX istihbarat raporunda geçmiyor; güvenli olduğu anlamına gelmez."
        text = f"{_n(count)} istihbarat raporunda geçiyor"
        if data.get("malware_families"):
            text += " · " + ", ".join(data["malware_families"][:3])
        if data.get("validation"):
            text += " · OTX beyaz listesinde (" + data["validation"][0] + ")"
        return text
    if provider == "dshield":
        if data.get("reports"):
            return f"Sensörlere {_n(data['reports'])} saldırı raporu · {data.get('first')} → {data.get('last')}"
        if data.get("threatfeeds"):
            return "Saldırı raporu yok · geçmişte tehdit listesinde: " + ", ".join(f["name"] for f in data["threatfeeds"])
        return "DShield sensörlerine saldırı raporu yok."
    if provider == "ripestat":
        asn = (data.get("asns") or [{}])[0]
        geo = data.get("geo") or {}
        parts = [f"AS{asn['asn']} {asn.get('holder') or ''}".strip() if asn.get("asn") else None, data.get("prefix"),
                 ", ".join(p for p in (geo.get("city"), geo.get("country")) if p) or None]
        return " · ".join(p for p in parts if p) or "Yönlendirme kaydı alındı."
    if provider == "reverseip":
        return f"Bu IP'de {_n(data.get('total', 0))} alan adı barınıyor."
    if provider == "urlscan":
        return f"{_n(data.get('total') or len(data.get('scans') or []))} herkese açık tarama · son: {str(data['scans'][0].get('time'))[:10]}"
    return ""


def facts(provider, data, add):
    if provider == "subdomains":
        for part in data.get("sources") or []:
            add(part["name"], f"{part['count']} ad" if part["ok"] else part.get("message"))
        certs = data.get("certificates") or {}
        add("Sertifika (CT)", _n(certs.get("total")))
        add("İlk sertifika", certs.get("first_seen"))
    elif provider == "footprint":
        tranco = data.get("tranco") or {}
        add("Tranco sırası", f"#{_n(tranco['rank'])} ({tranco['date']})" if tranco.get("rank") else "Listede yok")
        wayback = data.get("wayback") or {}
        add("İlk arşiv", wayback.get("first"))
        add("Son arşiv", wayback.get("last"))
        email = data.get("email") or {}
        add("SPF", (email.get("spf_all") or "var") if email.get("spf") else "Yok")
        add("DMARC", email.get("dmarc_policy") or ("var" if email.get("dmarc") else "Yok"))
        if data.get("dnssec") is not None:
            add("DNSSEC", "Doğrulandı" if data["dnssec"] else "Yok")
    elif provider == "otx":
        add("Rapor sayısı", _n(data.get("pulse_count")))
        add("Zararlı yazılım aileleri", data.get("malware_families"))
        add("Tehdit aktörü", data.get("adversaries"))
        add("Sık etiketler", [t for t, _ in (data.get("tags") or [])[:6]])
        add("Son rapor", ((data.get("pulses") or [{}])[0].get("modified") or "")[:10] or None)
    elif provider == "dshield":
        add("Saldırı raporu", _n(data.get("reports")))
        add("Hedef sayısı", _n(data.get("targets")))
        add("İlk / son görülme", f"{data['first']} → {data['last']}" if data.get("first") else None)
        for feed in data.get("threatfeeds") or []:
            add("Liste geçmişi: " + feed["name"], f"{feed.get('first')} → {feed.get('last')}")
        add("AS", f"AS{data['asn']} {data.get('as_name') or ''}" if data.get("asn") else None)
        add("Bulut", data.get("cloud"))
    elif provider == "ripestat":
        for asn in data.get("asns") or []:
            add("ASN", f"AS{asn['asn']} · {asn.get('holder')}")
        add("Prefix", data.get("prefix"))
        add("Kayıt otoritesi", data.get("registry"))
        add("Abuse iletişimi", data.get("abuse_contacts"))
        geo = data.get("geo") or {}
        add("Konum", ", ".join(p for p in (geo.get("city"), geo.get("country")) if p) or None)
    elif provider == "reverseip":
        add("Alan adı", _n(data.get("total")))
        add("Örnekler", (data.get("domains") or [])[:6])
    elif provider == "urlscan":
        add("Toplam tarama", _n(data.get("total")))
        latest = (data.get("scans") or [{}])[0]
        add("Son tarama", str(latest.get("time") or "")[:16].replace("T", " ") or None)
        add("Sunucu", latest.get("server"))
        add("Ülke", latest.get("country"))


def tone(provider, data):
    if provider == "otx":
        if data.get("pulse_count"):
            return "context" if data.get("validation") else "finding"
    elif provider == "dshield":
        if data.get("reports"):
            return "finding"
        if data.get("threatfeeds"):
            return "context"
    elif provider == "footprint":
        if not (data.get("tranco") or {}).get("rank") and not (data.get("wayback") or {}).get("first"):
            return "context"  # Hiç görülmemiş, popüler olmayan alan adı.
    return "clean"


def headline(sources):
    """Genel özete eklenecek cümleler ve 'bulgu var' bayrağı."""
    lines, flagged = [], False
    ok = {s["provider"]: s["data"] for s in sources if s["status"] == "ok"}
    if "otx" in ok and ok["otx"].get("pulse_count"):
        text = f"AlienVault OTX'te {_n(ok['otx']['pulse_count'])} istihbarat raporunda geçiyor"
        if ok["otx"].get("validation"):
            lines.append(text + "; OTX göstergeyi beyaz listede tutuyor.")
        else:
            lines.append(text + ".")
            flagged = True
    if "dshield" in ok and ok["dshield"].get("reports"):
        lines.append(f"SANS ISC sensörleri {_n(ok['dshield']['reports'])} saldırı raporu bildiriyor.")
        flagged = True
    if "subdomains" in ok:
        lines.append(f"Pasif kaynaklarda {_n(ok['subdomains'].get('total', 0))} alt alan adı bulundu.")
    footprint_data = ok.get("footprint")
    if footprint_data and tone("footprint", footprint_data) == "context":
        lines.append("Alan adı web arşivinde ve popülerlik listesinde hiç görülmemiş.")
    return lines, flagged


def report_url(provider, indicator):
    value = indicator["value"]
    kind = indicator["type"]
    if provider == "otx":
        section = {"hash": "file", "domain": "domain"}.get(kind, "ip")
        return f"https://otx.alienvault.com/indicator/{section}/{value}"
    if provider == "dshield":
        return f"https://isc.sans.edu/ipinfo/{value}"
    if provider == "ripestat":
        return f"https://stat.ripe.net/{value}"
    if provider == "subdomains":
        return f"https://crt.sh/?q=%25.{value}"
    if provider == "footprint":
        return f"https://web.archive.org/web/*/{value}"
    if provider == "urlscan":
        return f"https://urlscan.io/search/#{'page.domain' if kind == 'domain' else 'page.ip'}:{value}"
    if provider == "reverseip":
        return None
    return None
