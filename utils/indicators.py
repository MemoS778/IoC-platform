"""IoC girdilerini doğrula ve standartlaştır."""

from dataclasses import dataclass
import ipaddress
import re
import idna


@dataclass(frozen=True)
class Indicator:
    value: str
    kind: str
    algorithm: str | None = None

    @property
    def is_public_ip(self) -> bool:
        if self.kind != "ip":
            return False
        address = ipaddress.ip_address(self.value)
        return address.is_global and not address.is_multicast


def parse_indicator(raw: str) -> Indicator:
    value = raw.strip().replace("[.]", ".")
    if not value:
        raise ValueError("Lütfen bir IP adresi, domain veya dosya hash'i girin.")
    if re.match(r"(?i)^(?:https?|hxxps?)://", value):
        raise ValueError("URL sorgusu henüz desteklenmiyor. IP, domain veya dosya hash’i girin.")
    if len(value) > 254:
        raise ValueError("Gösterge çok uzun. Tek bir IP, domain veya hash girin.")
    try:
        if "%" in value:
            raise ValueError("Zone ID desteklenmiyor")
        return Indicator(str(ipaddress.ip_address(value)), "ip")
    except ValueError:
        pass

    if re.fullmatch(r"[0-9a-fA-F]+", value) and len(value) in (32, 40, 64):
        algorithms = {32: "MD5", 40: "SHA1", 64: "SHA256"}
        return Indicator(value.lower(), "hash", algorithms[len(value)])

    # Hatalı IPv4 girdilerini domain olarak kabul etme.
    if re.fullmatch(r"[0-9.]+", value) or ":" in value:
        raise ValueError("IP adresi geçersiz. IPv4 veya IPv6 formatını kontrol edin.")

    try:
        domain = idna.encode(value.removesuffix("."), uts46=True, transitional=False).decode("ascii").lower()
    except UnicodeError as exc:
        raise ValueError("Domain adı geçersiz.") from exc
    labels = domain.split(".")
    valid_label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if (
        len(domain) <= 253
        and len(labels) >= 2
        and all(re.fullmatch(valid_label, label) for label in labels)
        and not labels[-1].isdigit()
    ):
        return Indicator(domain, "domain")
    raise ValueError(
        "Gösterge geçersiz. Domain için example.com biçimini kullanın "
        "(https:// veya dosya yolu eklemeyin). Hash 32, 40 veya 64 hex karakter olmalı."
    )
