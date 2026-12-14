"""Kaynak kanıtlarını puan üretmeden, eksik veriyi sıfıra çevirmeden özetle."""

from modules.providers import PROVIDERS

REPORT_LABELS = {"complete": "Sorgular tamamlandı", "partial": "Kısmi sonuç", "unavailable": "Veri alınamadı"}


def source_finding(source):
    if source["status"] == "not_found":
        return "Bu kaynakta kayıt yok; güvenli olduğu anlamına gelmez."
    if source["status"] != "ok":
        return "Bu kaynaktan veri alınamadı."
    data = source["data"]
    if source["provider"] == "virustotal":
        stats = data.get("stats") or {}
        if stats.get("malicious") == 0 and stats.get("suspicious") == 0:
            return "Zararlı/şüpheli tespit bildirilmedi; güvenli olduğu anlamına gelmez."
        labels = (("malicious", "zararlı"), ("suspicious", "şüpheli"), ("harmless", "zararsız sınıflaması"), ("undetected", "tespit yok"))
        parts = [f"{stats[k]} {label}" for k, label in labels if k in stats]
        return " · ".join(parts) if parts else "Tespit istatistikleri bildirilmedi."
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
    if positive or abuse_positive:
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
            "risk": positive or abuse_positive, "differences": differences, "actions": actions}
