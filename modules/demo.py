"""Gerçek servislerden alınmamış, tamamen sentetik sunum verileri."""

from datetime import datetime, timezone

SAMPLES = {
    "IP örneği": "203.0.113.10",
    "Domain örneği": "example.com",
    "Hash örneği": "a" * 64,
}


def demo_report(sample: str) -> dict:
    value = SAMPLES[sample]
    kind = {"IP örneği": "ip", "Domain örneği": "domain", "Hash örneği": "hash"}[sample]
    data = {
        "ip": {"ports": [22, 80, 443], "hostnames": ["demo.example.com"], "cpes": [], "tags": ["örnek"], "vulns": []},
        "domain": {"categories": ["Sentetik demo kategorisi"], "malicious": 8, "suspicious": 2, "harmless": 60, "undetected": 10},
        "hash": {"algorithm": "SHA256", "file_type": "Sentetik örnek dosya", "malicious": 12, "suspicious": 1, "harmless": 0, "undetected": 57},
    }[kind]
    return {
        "schema_version": "1.0",
        "mode": "demo",
        "indicator": {"type": kind, "value": value},
        "source": "Sentetik örnek veri — gerçek API sonucu değildir",
        "status": "ok",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "risk_score": None,
        "score_note": "Risk skorlama sonraki geliştirme aşamasında eklenecek.",
        "data": data,
    }
