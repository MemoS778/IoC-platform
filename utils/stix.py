"""STIX 2.1 paketi (bundle) dışa aktarımı.

Harici kütüphane kullanmaz; OASIS STIX 2.1 spesifikasyonuna uygun JSON üretir.
Platformun ilkesi korunur: kaynak bulguları hüküm değildir. Bu yüzden
`indicator_types` ve `confidence` alanları üretilmez; kaynak bulguları ve analist
notu ayrı bir `note` nesnesinde taşınır.
"""

from datetime import datetime, timezone
import ipaddress
import json
import uuid

from utils.evidence import source_finding

# STIX 2.1 §2.9: SCO kimlikleri için sabit UUIDv5 ad alanı.
SCO_NAMESPACE = uuid.UUID("00abedb4-aa42-466c-9c01-fed23315a9b7")
# Bu platforma ait SDO kimliklerini kararlı üretmek için yerel ad alanı.
PLATFORM_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://github.com/MemoS778/IoC-platform")
HASH_NAMES = {"MD5": "MD5", "SHA1": "SHA-1", "SHA256": "SHA-256"}
IDENTITY_TIME = "2026-01-01T00:00:00.000Z"


def stix_time(value):
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{parsed.microsecond // 1000:03d}Z"


def _canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _quote(value):
    return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"


def _observable(value, kind, algorithm):
    """(SCO nesnesi, STIX desen ifadesi) döndürür."""
    if kind == "ip":
        sco_type = "ipv4-addr" if ipaddress.ip_address(value).version == 4 else "ipv6-addr"
        contributing = {"value": value}
        pattern = f"[{sco_type}:value = {_quote(value)}]"
    elif kind == "domain":
        sco_type = "domain-name"
        contributing = {"value": value}
        pattern = f"[domain-name:value = {_quote(value)}]"
    elif kind == "hash":
        name = HASH_NAMES[algorithm]
        sco_type = "file"
        contributing = {"hashes": {name: value}}
        pattern = f"[file:hashes.{_quote(name)} = {_quote(value)}]"
    else:
        raise ValueError(f"Desteklenmeyen gösterge türü: {kind}")
    sco_id = f"{sco_type}--{uuid.uuid5(SCO_NAMESPACE, _canonical(contributing))}"
    return {"type": sco_type, "spec_version": "2.1", "id": sco_id, **contributing}, pattern


def export_stix(record):
    indicator_info = record["report"]["indicator"]
    value, kind = indicator_info["value"], indicator_info["type"]
    created = stix_time(record["created_at"])
    sco, pattern = _observable(value, kind, indicator_info.get("algorithm"))

    identity = {
        "type": "identity", "spec_version": "2.1",
        "id": f"identity--{uuid.uuid5(PLATFORM_NAMESPACE, 'identity')}",
        "created": IDENTITY_TIME, "modified": IDENTITY_TIME,
        "name": "IoC Platform", "identity_class": "system",
    }
    indicator = {
        "type": "indicator", "spec_version": "2.1",
        "id": f"indicator--{uuid.uuid5(PLATFORM_NAMESPACE, 'indicator:' + record['id'])}",
        "created_by_ref": identity["id"], "created": created, "modified": created,
        "name": f"{kind}: {value}",
        "description": ("IoC Platform analizi. Kaynak bulguları ekli notta yer alır; "
                        "platform birleşik risk hükmü üretmez."),
        "pattern": pattern, "pattern_type": "stix", "pattern_version": "2.1",
        "valid_from": created,
    }
    labels = [tag.strip() for tag in (record.get("tags") or "").split(",") if tag.strip()]
    if labels:
        indicator["labels"] = labels
    references = [{"source_name": s["provider"], "url": s["report_url"]}
                  for s in record["report"]["sources"] if s.get("report_url")]
    if references:
        indicator["external_references"] = references

    lines = [f"İnceleme durumu: {record.get('state', '')}", "", "Kaynak bulguları:"]
    for source in record["report"]["sources"]:
        lines.append(f"- {source['provider']} [{source['status']}] "
                     f"({source.get('retrieved_at') or 'zaman bilinmiyor'}): {source_finding(source)}")
    if (record.get("notes") or "").strip():
        lines += ["", "Analist notu:", record["notes"].strip()]
    note = {
        "type": "note", "spec_version": "2.1",
        "id": f"note--{uuid.uuid5(PLATFORM_NAMESPACE, 'note:' + record['id'])}",
        "created_by_ref": identity["id"], "created": created, "modified": created,
        "abstract": f"Kaynak bulguları: {value}",
        "content": "\n".join(lines),
        "object_refs": [indicator["id"], sco["id"]],
    }
    bundle = {"type": "bundle", "id": f"bundle--{uuid.uuid4()}",
              "objects": [identity, sco, indicator, note]}
    return json.dumps(bundle, ensure_ascii=False, indent=2)
