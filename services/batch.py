"""Toplu gösterge sorgusu: ayrıştırma ve sıralı, kota dostu çalıştırma."""

import re

from modules.providers import PROVIDERS
from services.analysis import analyze
from utils.indicators import parse_indicator

MAX_BATCH = 50
# Kısa kaynak aralıkları (ör. VirusTotal 16 sn) beklenir; daha uzun bloklar raporlanır.
MAX_INTERVAL_WAIT = 60


def split_indicators(text):
    """Metni satır, virgül, noktalı virgül ve boşluklardan böler.

    Geçersiz girdiler atılmaz; mesajıyla birlikte raporlanır. Aynı göstergeye
    normalleşen tekrarlar `duplicate` olarak işaretlenir ve sorgulanmaz.
    """
    items, seen = [], set()
    for raw in (part for part in re.split(r"[\s,;]+", text or "") if part):
        try:
            indicator = parse_indicator(raw)
            if indicator.kind == "ip" and not indicator.is_public_ip:
                raise ValueError("Genel kullanıma açık bir IP adresi değil.")
        except ValueError as exc:
            items.append({"input": raw, "valid": False, "status": "invalid", "message": str(exc)})
            continue
        key = (indicator.kind, indicator.value)
        if key in seen:
            items.append({"input": raw, "valid": True, "value": indicator.value, "kind": indicator.kind,
                          "duplicate": True, "status": "duplicate", "message": "Listede tekrar ediyor."})
            continue
        seen.add(key)
        items.append({"input": raw, "valid": True, "value": indicator.value, "kind": indicator.kind,
                      "status": "pending", "record_id": None, "report_status": None})
    if sum(1 for i in items if i["status"] == "pending") > MAX_BATCH:
        raise ValueError(f"Tek seferde en fazla {MAX_BATCH} benzersiz gösterge sorgulanabilir.")
    return items


def run_batch(items, providers, keys, database, *, force=False, update, cancelled):
    """Bekleyen öğeleri sırayla analiz eder.

    update(index, changes): öğe durumunu yayınlar. cancelled: threading.Event.
    Bir öğedeki hata diğerlerini durdurmaz. Döndürülen değer 'done' veya 'cancelled'.
    """
    def sleep(seconds):
        return not cancelled.wait(seconds)

    for index, item in enumerate(items):
        if item["status"] != "pending":
            continue
        if cancelled.is_set():
            update(index, {"status": "cancelled"})
            continue
        usable = [p for p in providers if item["kind"] in PROVIDERS[p]["types"]]
        if not usable:
            update(index, {"status": "skipped", "message": "Seçilen kaynaklar bu gösterge türünü desteklemiyor."})
            continue
        update(index, {"status": "running"})
        try:
            record_id = analyze(item["value"], usable, keys, database, force=force,
                                max_interval_wait=MAX_INTERVAL_WAIT, sleep=sleep)
            record = database.get(record_id)
            update(index, {"status": "done", "record_id": record_id,
                           "report_status": record["report"]["status"]})
        except Exception:  # Tek öğenin hatası toplu işi durdurmaz.
            update(index, {"status": "error", "message": "Bu gösterge sorgulanamadı."})
    return "cancelled" if cancelled.is_set() else "done"

