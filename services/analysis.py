"""Arayüzden bağımsız, kota kontrollü çok kaynaklı analiz."""

from datetime import datetime, timezone, timedelta
import hashlib
import time

from modules.providers import PROVIDERS, fetch, result
from utils.indicators import parse_indicator


def analyze(raw, selected, keys, database, force=False, progress=None, *, persist=True, on_source_result=None,
            max_interval_wait=0, sleep=time.sleep):
    """Göstergeyi seçilen kaynaklarda sorgular.

    max_interval_wait > 0 ise kısa aralık (interval) blokları için en fazla o kadar saniye
    beklenip yeniden denenir; toplu sorguda VirusTotal'ın 16 sn aralığı bu sayede hata
    yerine beklemeye dönüşür. Günlük sınır ve kaynağın 429 yanıtı beklenmez.
    """
    indicator = parse_indicator(raw)
    if indicator.kind == "ip" and not indicator.is_public_ip:
        raise ValueError("Canlı analiz için genel kullanıma açık bir IP adresi girin.")
    providers = [name for name in dict.fromkeys(selected)
                 if name in PROVIDERS and indicator.kind in PROVIDERS[name]["types"]]
    if not providers:
        raise ValueError("Bu gösterge türünü destekleyen en az bir kaynak seçin.")
    results = []

    def accept(item):
        results.append(item)
        if on_source_result:
            on_source_result(item)

    for index, provider in enumerate(providers):
        config = PROVIDERS[provider]
        if progress:
            progress(index, len(providers), config["name"])
        key = keys.get(provider, "").strip()
        if config["key"] and not key:
            accept(result(provider, "missing_key", "Kaynaklar ekranından kendi API anahtarınızı tanımlayın."))
            continue
        # Tam anahtar saklanmaz; kota ve önbellek hesap bazında ayrılır.
        identity = provider + ":" + hashlib.sha256(key.encode()).hexdigest()
        # Eski kimlik doğrulaması yapılmamış sonuçlar yeniden kullanılmaz.
        cache_key = f"v2:{identity}:{indicator.kind}:{indicator.value}:90"
        cached = None if force else database.cached(cache_key)
        if cached:
            cached["cached"] = True
            accept(cached)
            continue
        block = database.reserve_details(identity, config["interval"], config["daily"])
        for _ in range(3):
            if not (block and block["reason"] == "interval" and max_interval_wait > 0):
                break
            wait = (datetime.fromisoformat(block["retry_at"]) - datetime.now(timezone.utc)).total_seconds()
            if wait > max_interval_wait:
                break
            if sleep(max(wait, 0) + 0.05) is False:  # İptal edilebilir bekleme False döndürür.
                break
            block = database.reserve_details(identity, config["interval"], config["daily"])
        if block:
            accept({**result(provider, "rate_limited", block["message"]), "retry_at": block["retry_at"], "limit_reason": block["reason"]})
            continue
        item = fetch(provider, indicator, key)
        if item["status"] in ("ok", "not_found"):
            database.cache(cache_key, item, config["ttl"] if item["status"] == "ok" else 300)
        if item["status"] == "rate_limited":
            seconds = item.get("retry_after", 60)
            database.defer(identity, seconds)
            if item.get("retry_after_known", True):
                item["retry_at"] = (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat()
            item["limit_reason"] = "source"
        accept(item)
    success = sum(item["status"] == "ok" for item in results)
    report = {
        "schema_version": "2.0", "created_at": datetime.now(timezone.utc).isoformat(),
        "indicator": {"value": indicator.value, "type": indicator.kind, "algorithm": indicator.algorithm, "original_input": raw.strip()},
        "status": "complete" if all(item["status"] in ("ok", "not_found") for item in results) else ("partial" if success else "unavailable"),
        "sources": results,
        "risk_score": None,
        "score_note": "Birleşik risk skoru hesaplanmıyor. Kaynakların tespit ve itibar bulguları ayrı gösterilir.",
    }
    return database.save(report) if persist else report
