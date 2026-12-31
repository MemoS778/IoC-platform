"""Kaynak kanıtlarını puan üretmeden, eksik veriyi sıfıra çevirmeden özetle."""

from modules import recon
from modules.providers import PROVIDERS

REPORT_LABELS = {"complete": "Sorgular tamamlandı", "partial": "Kısmi sonuç", "unavailable": "Veri alınamadı"}


def source_finding(source):
    if source["status"] == "not_found":
        return source.get("message") or "Bu kaynakta kayıt yok; güvenli olduğu anlamına gelmez."
    if source["status"] != "ok":
        return "Bu kaynaktan veri alınamadı."
    data = source["data"]
    if source["provider"] in recon.FETCHERS:
        return recon.finding(source["provider"], data)
    if source["provider"] == "virustotal":
        stats = data.get("stats") or {}
        if stats.get("malicious") == 0 and stats.get("suspicious") == 0:
            return "Zararlı/şüpheli tespit bildirilmedi; güvenli olduğu anlamına gelmez."
        labels = (("malicious", "zararlı"), ("suspicious", "şüpheli"), ("harmless", "zararsız sınıflaması"), ("undetected", "tespit yok"))
        parts = [f"{stats[k]} {label}" for k, label in labels if k in stats]
        return " · ".join(parts) if parts else "Tespit istatistikleri bildirilmedi."
    if source["provider"] == "threatfeeds":
        matches = data.get("matches") or []
        checked = [item for item in data.get("lists") or [] if item.get("ok")]
        if matches:
            return " · ".join(f"{m['category']} ({m['list']})" for m in matches)
        return f"Kontrol edilen {len(checked)} listede yer almıyor; güvenli olduğu anlamına gelmez."
    if source["provider"] == "greynoise":
        if data.get("riot"):
            return f"Bilinen iş servisi (RIOT): {data.get('name') or 'adı bildirilmedi'}."
        if data.get("noise"):
            labels = {"malicious": "kötü niyetli", "benign": "zararsız", "unknown": "bilinmiyor"}
            return f"İnternet taraması yapıyor · sınıflama: {labels.get(data.get('classification'), data.get('classification'))}."
        return "Tarama faaliyeti gözlenmedi."
    if source["provider"] == "rdap":
        if "network_name" in data or "range" in data:
            parts = [data.get("organization") or data.get("network_name"), data.get("range"), data.get("country")]
            return " · ".join(str(p) for p in parts if p) or "Ağ kaydı alındı."
        parts = [data.get("registrar")]
        if data.get("age_days") is not None:
            parts.append(f"{data['age_days']} günlük alan adı")
        return " · ".join(str(p) for p in parts if p) or "Kayıt bilgisi alındı."
    if source["provider"] == "dns":
        records = data.get("records") or {}
        addresses = (records.get("A") or []) + (records.get("AAAA") or [])
        return (f"{len(addresses)} IP adresine çözümleniyor" if addresses else "A/AAAA kaydı yok") + \
            (f" · {len(records.get('NS') or [])} ad sunucusu" if records.get("NS") else "")
    if source["provider"] == "hashlookup":
        if data.get("known_malicious"):
            return f"Bilinen zararlı dosya · kaynak: {data['known_malicious']}"
        return (f"Bilinen dosya ({data.get('database') or 'veritabanı bildirilmedi'}); "
                "bilinen olması zararsız olduğunu kanıtlamaz.")
    if source["provider"] == "abuseipdb":
        parts = []
        if data.get("abuseConfidenceScore") is not None:
            parts.append(f"abuseConfidenceScore: {data['abuseConfidenceScore']}/100 (kaynak ölçümü)")
        if data.get("totalReports") is not None:
            parts.append(f"{data['totalReports']} rapor · 90 gün")
        return " · ".join(parts) if parts else "Kötüye kullanım alanları bildirilmedi."
    ports = data.get("ports")
    prefix = "Port bilgisi bildirilmedi" if ports is None else (", ".join(map(str, ports[:8])) if ports else "Port listesi boş")
    if ports and len(ports) > 8:
        prefix += f" (+{len(ports) - 8})"
    return prefix + " · Ağ görünürlüğü; zararlılık hükmü vermez."


def evidence_summary(sources):
    ok = [s for s in sources if s["status"] == "ok"]
    missing = [s for s in sources if s["status"] == "not_found"]
    failed = [s for s in sources if s["status"] not in ("ok", "not_found")]
    vt = next((s["data"].get("stats") or {} for s in ok if s["provider"] == "virustotal"), {})
    abuse = next((s["data"] for s in ok if s["provider"] == "abuseipdb"), {})
    feeds = next((s["data"] for s in ok if s["provider"] == "threatfeeds"), {})
    feed_hits = [m for m in feeds.get("matches") or [] if m.get("category") != "Tor çıkış düğümü"]
    tor_hits = [m for m in feeds.get("matches") or [] if m.get("category") == "Tor çıkış düğümü"]
    noise = next((s["data"] for s in ok if s["provider"] == "greynoise"), {})
    noise_malicious = noise.get("classification") == "malicious"
    rdap = next((s["data"] for s in ok if s["provider"] == "rdap"), {})
    young = rdap.get("age_days") is not None and rdap["age_days"] < 30
    positive = vt.get("malicious", 0) > 0 or vt.get("suspicious", 0) > 0
    abuse_positive = abuse.get("totalReports", 0) is not None and abuse.get("totalReports", 0) > 0
    headline = []
    if positive:
        counts = [f"{vt[key]} {label}" for key, label in (("malicious", "zararlı"), ("suspicious", "şüpheli")) if vt.get(key, 0) > 0]
        headline.append("VirusTotal " + " ve ".join(counts) + " tespit bildiriyor.")
    elif vt.get("malicious") == 0 and vt.get("suspicious") == 0:
        headline.append("VirusTotal zararlı/şüpheli tespit bildirmedi; güvenli olduğu anlamına gelmez.")
    if abuse_positive:
        headline.append(f"AbuseIPDB son 90 günde {abuse['totalReports']} rapor bildiriyor.")
    if feed_hits:
        headline.append("Tehdit listesi eşleşmesi: " + ", ".join(sorted({m["category"] for m in feed_hits})) + ".")
    if tor_hits:
        headline.append("Tor çıkış düğümü; trafik çok sayıda kullanıcıya ait olabilir.")
    if noise_malicious:
        headline.append("GreyNoise bu IP'yi kötü niyetli tarama yapan olarak sınıflıyor.")
    elif noise.get("riot"):
        headline.append(f"GreyNoise bu IP'yi bilinen bir iş servisine ait görüyor ({noise.get('name') or 'adı bildirilmedi'}).")
    if young:
        headline.append(f"Alan adı yalnızca {rdap['age_days']} günlük; yeni kayıtlar oltalamada sık kullanılır.")
    recon_lines, recon_flag = recon.headline(sources)
    headline.extend(recon_lines)
    hash_known = next((s["data"] for s in ok if s["provider"] == "hashlookup"), {})
    if hash_known.get("known_malicious"):
        headline.append(f"CIRCL bu dosyayı bilinen zararlı olarak işaretliyor ({hash_known['known_malicious']}).")
    if not headline:
        headline.append("Kaynak verileri alındı; zararlılık hakkında yeterli tespit bilgisi yok." if ok else ("Seçili kaynaklarda kayıt bulunamadı." if missing else "Kaynak bulguları alınamadı."))
    if failed:
        headline.append(", ".join(PROVIDERS[s["provider"]]["name"] for s in failed) + " sorgulanamadı.")
    differences = []
    if positive and vt.get("harmless", 0) > 0:
        differences.append("VirusTotal içinde zararlı/şüpheli ve zararsız sınıflamaları birlikte var.")
    if (positive and abuse.get("totalReports") == 0) or (abuse_positive and vt.get("malicious") == 0 and vt.get("suspicious") == 0):
        differences.append("Kaynak bulguları farklılaşıyor; VirusTotal tespitleri ile AbuseIPDB raporları aynı olguyu ölçmez.")
    actions = []
    flagged = positive or abuse_positive or bool(feed_hits) or noise_malicious or recon_flag or bool(hash_known.get("known_malicious"))
    if flagged:
        actions.append("Bildirilen bulgular nedeniyle göstergeyi ilgili zaman aralığındaki yerel bağlantı veya dosya kayıtlarıyla eşleştirin.")
    elif ok:
        actions.append("Tespit yokluğu güvenlik kanıtı değildir; kaynak zamanını ve incelemenin yerel bağlamını doğrulayın.")
    else:
        actions.append("Kanıt yetersiz; uygun başka bir kaynak veya yerel kayıtlarla araştırmayı sürdürün.")
    if any(s["status"] in ("missing_key", "unauthorized") for s in failed):
        actions.append("Eksik veya reddedilen API anahtarını Kaynaklar ekranında kontrol edin.")
    if any(s["status"] == "rate_limited" for s in failed):
        actions.append("Bekleme süresi dolduğunda yalnızca kota nedeniyle eksik kalan kaynağı yeniden deneyin.")
    if any(s["status"] in ("timeout", "error", "invalid_response") for s in failed):
        actions.append("Sorgulanamayan kaynağı yeniden deneyin; doğrulanamayan yanıtı kanıt olarak kullanmayın.")
    return {"headline": " ".join(headline), "coverage": f"{len(sources)} seçili kaynak · {len(ok)} veri alındı · {len(missing)} kayıt yok · {len(failed)} sorgulanamadı",
            "risk": flagged, "differences": differences, "actions": actions}


def _date(value):
    return value[:10] if isinstance(value, str) and len(value) >= 10 else value


def source_facts(source):
    """Arayüzde gösterilecek, kaynağa özgü kısa bilgi satırları: [{label, value}]."""
    if source["status"] != "ok":
        return []
    data, provider, facts = source["data"], source["provider"], []

    def add(label, value):
        if value not in (None, "", [], {}):
            facts.append({"label": label, "value": ", ".join(map(str, value)) if isinstance(value, list) else str(value)})

    if provider in recon.FETCHERS:
        recon.facts(provider, data, add)
    elif provider == "threatfeeds":
        for match in data.get("matches") or []:
            add(match["list"], f"{match['category']} · {match['detail']}")
        lists = data.get("lists") or []
        add("Kontrol edilen liste", f"{sum(1 for l in lists if l.get('ok'))} / {len(lists)}")
    elif provider == "greynoise":
        add("Tarama gözlendi", "Evet" if data.get("noise") else "Hayır")
        add("Sınıflama", {"malicious": "Kötü niyetli", "benign": "Zararsız", "unknown": "Bilinmiyor"}.get(
            data.get("classification"), data.get("classification")))
        add("Ad", data.get("name"))
        add("Son görülme", _date(data.get("last_seen")))
    elif provider == "rdap":
        for label, key in (("Kuruluş", "organization"), ("Ağ adı", "network_name"), ("Aralık", "range"), ("Ülke", "country"),
                           ("Tahsis", "allocation"), ("Kayıt kuruluşu", "registrar"), ("Kayıt sahibi", "registrant")):
            add(label, data.get(key))
        add("Kayıt tarihi", _date(data.get("registered")))
        add("Bitiş", _date(data.get("expires")))
        if data.get("age_days") is not None:
            add("Alan adı yaşı", f"{data['age_days']} gün")
    elif provider == "dns":
        for record, values in (data.get("records") or {}).items():
            if record == "TXT":  # Uzun doğrulama kayıtları özeti boğar; ham veride kalır.
                add("TXT kaydı", f"{len(values)} adet")
                continue
            add(record, values[:6] + ([f"+{len(values) - 6}"] if len(values) > 6 else []))
    elif provider == "hashlookup":
        for label, key in (("Dosya adı", "file_name"), ("Boyut (bayt)", "file_size"), ("Tür", "mimetype"),
                           ("Bilinen zararlı", "known_malicious"), ("MD5", "md5"), ("SHA1", "sha1"),
                           ("Veritabanı", "database"), ("Güven", "trust"), ("Bilinen üst paket", "known_parents")):
            add(label, data.get(key))
    elif provider == "internetdb":
        add("Açık portlar", data.get("ports"))
        add("Host adları", (data.get("hostnames") or [])[:5])
        add("Olası CVE", (data.get("vulns") or [])[:6])
        add("Etiketler", data.get("tags"))
    elif provider == "virustotal":
        stats = data.get("stats") or {}
        add("Zararlı / şüpheli", f"{stats.get('malicious', 0)} / {stats.get('suspicious', 0)}" if stats else None)
        add("İtibar", data.get("reputation"))
        add("AS sahibi", data.get("as_owner"))
        add("Ülke", data.get("country"))
    elif provider == "abuseipdb":
        add("Güven puanı (kaynak)", f"{data['abuseConfidenceScore']}/100" if data.get("abuseConfidenceScore") is not None else None)
        add("Rapor (90 gün)", data.get("totalReports"))
        add("ISP", data.get("isp"))
        add("Kullanım türü", data.get("usageType"))
    return facts


def source_tone(source):
    """Kanıt şeridi için kaynak tonu: finding, context, clean, silent, unreachable.

    finding: kaynak olumsuz bir bulgu bildirdi. context: dikkat gerektiren ama tek başına
    zararlılık bildirmeyen bağlam (Tor, tarama, genç alan adı, olası CVE).
    """
    status = source["status"]
    if status == "not_found":
        return "silent"
    if status != "ok":
        return "unreachable"
    data, provider = source["data"], source["provider"]
    if provider in recon.FETCHERS:
        return recon.tone(provider, data)
    if provider == "hashlookup" and data.get("known_malicious"):
        return "finding"
    if provider == "virustotal":
        stats = data.get("stats") or {}
        if stats.get("malicious", 0) > 0 or stats.get("suspicious", 0) > 0:
            return "finding"
    elif provider == "abuseipdb":
        if (data.get("totalReports") or 0) > 0:
            return "finding"
    elif provider == "threatfeeds":
        categories = [m.get("category") for m in data.get("matches") or []]
        if any(c != "Tor çıkış düğümü" for c in categories):
            return "finding"
        if categories:
            return "context"
    elif provider == "greynoise":
        if data.get("classification") == "malicious":
            return "finding"
        if data.get("noise"):
            return "context"
    elif provider == "rdap":
        if data.get("age_days") is not None and data["age_days"] < 30:
            return "context"
    elif provider == "internetdb":
        if data.get("vulns"):
            return "context"
    return "clean"
