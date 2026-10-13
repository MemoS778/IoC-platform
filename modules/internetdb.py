"""Anahtarsız InternetDB IP sorguları. Bu servis aktif tarama yapmaz."""

from datetime import datetime, timezone
import ipaddress

import requests


class SourceError(Exception):
    """Kullanıcıya gösterilebilen kaynak hatası."""


def lookup_ip(value: str) -> dict:
    try:
        address = ipaddress.ip_address(value)
    except ValueError as exc:
        raise SourceError("Geçerli bir IP adresi gerekli.") from exc
    if not address.is_global or address.is_multicast:
        raise SourceError("Canlı sorgu için genel kullanıma açık bir IP adresi gerekli.")
    try:
        response = requests.get(
            f"https://internetdb.shodan.io/{address}",
            timeout=(5, 15),
            headers={"Accept": "application/json", "User-Agent": "CTI-IoC-Platform/0.1"},
        )
        if response.status_code == 404:
            return _result(str(address), "not_found", {})
        if response.status_code == 429:
            raise SourceError("Kaynak istek sınırına ulaştı. Bir süre sonra tekrar deneyin.")
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or data.get("ip") != str(address):
            raise SourceError("Kaynak beklenen IP verisini döndürmedi.")
        for field in ("ports", "hostnames", "cpes", "tags", "vulns"):
            items = data.get(field, [])
            if not isinstance(items, list):
                raise SourceError("Kaynak yanıtı beklenen formatta değil.")
            if field == "ports":
                if any(type(item) is not int or not 0 <= item <= 65535 for item in items):
                    raise SourceError("Kaynak geçersiz port bilgisi döndürdü.")
            elif any(not isinstance(item, str) for item in items):
                raise SourceError("Kaynak geçersiz alan bilgisi döndürdü.")
        return _result(str(address), "ok", data)
    except requests.Timeout as exc:
        raise SourceError("Kaynak zamanında yanıt vermedi. Tekrar deneyin.") from exc
    except requests.RequestException as exc:
        raise SourceError("Kaynağa erişilemedi. İnternet bağlantınızı kontrol edin veya sonra deneyin.") from exc
    except ValueError as exc:
        raise SourceError("Kaynak geçerli bir JSON yanıtı döndürmedi.") from exc


def _result(value: str, status: str, data: dict) -> dict:
    return {
        "schema_version": "1.0",
        "mode": "live",
        "indicator": {"type": "ip", "value": value},
        "source": "Shodan InternetDB",
        "status": status,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "risk_score": None,
        "score_note": "Ağ görünürlüğü verisi tek başına tehdit skoru üretmek için yeterli değildir.",
        "data": {key: data.get(key, []) for key in ("ports", "hostnames", "cpes", "tags", "vulns")},
    }
