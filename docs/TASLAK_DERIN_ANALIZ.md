# Taslak: Derin istihbarat analizi (v2)

Durum: taslak, onay bekliyor. Tarih: 31 Aralık 2026.

## 1. Sorun

Mevcut sürüm her göstergeye birkaç kaynaktan kısa bir cevap veriyor. Gerçek bir analist ise
şunları ister:

- **Domain için:** saldırı yüzeyi (alt alan adları ve nereye çözümlendikleri), sertifika
  geçmişi, ilk görülme tarihi, popülerlik, e-posta güvenliği ve istihbarat raporlarında geçip geçmediği.
- **IP için:** kime ait (ASN, prefix, abuse iletişimi), nerede olduğu, üzerinde hangi
  domainlerin barındığı, saldırı sensörlerine düşüp düşmediği ve hangi raporlarda adının geçtiği.
- **Hash için:** bilinen bir dosya mı, zararlı mı, hangi aileye ait, hangi raporlarda geçiyor.

Ayrıca arayüzdeki süsler (yanıp sönen "Canlı" etiketi, radar, parlamalar) ciddiyeti azaltıyor.
İstihbarat araçları (VirusTotal, Shodan, Censys, Maltego) yoğun, veri odaklı ve sade görünür.

## 2. Doğrulanmış ücretsiz kaynaklar

31.12.2026'da bu makineden gerçek sorgularla test edildi. Hepsi **hesap gerektirmez**.

| Kaynak | Gösterge | Ne verir | Test sonucu |
|---|---|---|---|
| **crt.sh** (Certificate Transparency) | domain | Alt alan adları, sertifika geçmişi | github.com → **119 alt alan adı**, 1.238 sertifika, ilki 2008. Yavaş (~20 sn) |
| **CertSpotter** (SSLMate) | domain | Alt alan adları, güncel sertifikalar | 64 ad, 3 sn. Saatlik sınırlı |
| **HackerTarget** hostsearch | domain | Alt alan adı → IP eşleşmesi | 52 kayıt, 1 sn. Günlük sınırlı |
| **HackerTarget** reverse IP | IP | Aynı IP'de barınan domainler | 11 domain |
| **AlienVault OTX** | domain, IP, hash | Topluluk istihbarat raporları (pulse), etiketler, beyaz liste | C2 IP → **50 rapor**, en yenisi bugün: "Botnet_C2 · Dec 31, 2026" |
| **SANS ISC / DShield** | IP + genel | Saldırı sensörü raporları, ASN, tehdit listesi geçmişi; **günün en çok saldıran IP'leri** | Çalışıyor, bugünün verisi |
| **RIPEstat** (RIPE NCC) | IP | Prefix, ASN sahibi, abuse e-postası, konum | Çalışıyor, resmî RIR verisi |
| **ipinfo.io** | IP | Şehir, koordinat, ASN, saat dilimi | Çalışıyor |
| **Wayback Machine** (CDX) | domain | İlk arşivlenme tarihi, arşiv sayısı | github.com → 2008-05-14 |
| **Tranco** (akademik popülerlik listesi) | domain | Popülerlik sırası ve geçmişi | github.com → **#31** |
| **urlscan.io** arama | domain, IP | Geçmiş taramalar, **sayfa ekran görüntüleri** | Çalışıyor |
| **blocklist.de** | IP | Son 48 saatte saldırı yapan IP'ler (~30 bin) | Çalışıyor |
| **OpenPhish** | domain | Aktif oltalama URL'leri | Çalışıyor |
| Mevcut kaynaklar | | Feodo, Tor, ET, Spamhaus, URLhaus, RDAP, DNS, GreyNoise, InternetDB, CIRCL | Çalışıyor |

**Çalışmayan veya anahtar isteyenler:**
- OTX pasif DNS (403).
- MalwareBazaar, ThreatFox ve URLhaus API'si (abuse.ch artık ücretsiz bir **Auth-Key**
  istiyor). Bunlar VirusTotal gibi isteğe bağlı anahtar olarak eklenir.
- Anubis (403).

## 3. Yeni rapor yapısı

Her gösterge türü için kaynak ifadelerinin yanında konu başlıklı bölümler olur. Bölümler,
kaynaklar yanıt verdikçe dolar. Yavaş kaynak (crt.sh) sayfayı bekletmez.

### Domain raporu

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ github.com                                    [Yeniden] [STIX] [PDF rapor]   │
│ Alan adı · Kayıt: MarkMonitor · 2007-10-09 (19 yıl) · Tranco #31             │
├──────────────────────────────────────────────────────────────────────────────┤
│ KANIT ŞERİDİ  [Tehdit listeleri][OTX: 0 rapor][URLhaus][Oltalama][...]       │
├────────────────────┬─────────────────────────────────────────────────────────┤
│ Özet               │ Saldırı yüzeyi                       119 alt alan adı   │
│ İlk görülme  2008  │ ┌───────────────────────────────┬──────────────┬──────┐ │
│ Sertifika   1.238  │ │ api.github.com                │ 140.82.112.6 │ crt  │ │
│ Alt alan     119   │ │ copilot-proxy.github.com      │ 140.82.113.21│ crt  │ │
│ Benzersiz IP  23   │ │ ...  [ara] [CSV indir]        │              │      │ │
│ ASN            4   │ └───────────────────────────────┴──────────────┴──────┘ │
├────────────────────┼─────────────────────────────────────────────────────────┤
│ E-posta güvenliği  │ Sertifika zaman çizelgesi (yıl başına sertifika sayısı) │
│ SPF   ✓ -all       │ 2008 ▏ 2012 ▎ 2016 ▍ 2020 ▆ 2024 █                      │
│ DMARC ✓ reject     │                                                         │
│ MX    outlook      │ Geçmiş taramalar (urlscan): ekran görüntüsü kartları    │
└────────────────────┴─────────────────────────────────────────────────────────┘
```

### IP raporu

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 162.243.103.246                                                              │
│ AS14061 DigitalOcean · 162.243.0.0/17 · Secaucus, US · abuse@digitalocean.com│
├──────────────────────────────────────────────────────────────────────────────┤
│ KANIT ŞERİDİ [Feodo: Emotet C2][OTX: 50 rapor][DShield][blocklist.de][...]   │
├───────────────────────────────┬──────────────────────────────────────────────┤
│ Konum (dünya haritası, nokta) │ İstihbarat raporları (OTX)                   │
│        ·                      │ 2026-12-31  Botnet_C2 · Part 1/4             │
│                               │ 2026-12-30  Botnet_C2 · Part 1/4  [→ OTX]    │
├───────────────────────────────┼──────────────────────────────────────────────┤
│ Ağ                            │ Açık portlar (InternetDB)  22                │
│ ASN, prefix, RIR, bulut: DO   │ Barınan domainler (reverse IP)  11           │
│ Tehdit listesi geçmişi:       │ Saldırı sensörü (DShield): rapor yok         │
│ ET 2022-06-06 → 2025-04-03    │                                              │
└───────────────────────────────┴──────────────────────────────────────────────┘
```

### Hash raporu

- CIRCL: dosya adı, boyutu, `KnownMalicious` alanı (örn. EICAR → malshare.com).
- OTX: kaç raporda geçtiği ve rapor adları (njRAT, BazarLoader…).
- İsteğe bağlı ücretsiz anahtarla: MalwareBazaar (aile, imza, ilk görülme), VirusTotal (motorlar).
- MD5, SHA1 ve SHA256 karşılıkları birbirine bağlanır.

### İlişki grafiği (geliştirilmiş)

- Katmanlı görünüm: **domain → alt alan adları → IP'ler → ASN**. github.com örneğinde
  119 alt alan adı 23 IP'ye ve birkaç ASN'ye toplanır, altyapı kümeleri görünür hale gelir.
- Düğüme tıklayınca kanıt paneli açılır. **"Bu düğümü araştır"** ile pivot yapılır; bu, analistin
  en temel hareketidir.
- Kenarlar kaynağına göre işaretlenir: crt.sh, DNS ya da reverse IP.

### Başlangıç ekranı: gerçek, tarihli veri

- "Canlı" etiketi ve radar kaldırılır. Her sayının yanında **kaynak adı ve verinin tarihi** yazar.
- **SANS ISC DShield, bugünün en çok saldıran IP'leri** (rapor sayısıyla). Tıklayınca araştırılır.
- Tehdit listeleri tablosu: liste, kayıt sayısı, son güncelleme zamanı (mutlak saat).
- **OpenPhish**'te görülen son oltalama domainleri.

### PDF / yazdırılabilir rapor

Tek tıkla yazdırma düzeninde bir rapor: başlık, özet, bulgular, kaynak listesi, zaman damgaları,
analist notu. Hocaya veya bir ekibe iletilebilen somut bir çıktı olur.

## 4. Görsel yön: süsten veriye

Kaldırılacaklar:
- Yanıp sönen "Canlı" etiketi ve radar animasyonu.
- Kırmızı parlamalar ve köşe süsleri.
- "GÖSTERGE DOSYASI" etiketi.

Gelecekler:
- Yoğun tablolar ve sabit genişlikli sayılar.
- Bölüm başlıkları ve kaynak atıfları.
- Mutlak zaman damgaları.

Renkleri yalnızca kanıt taşır. Koyu tema kalır, ama sakin ve kurumsal olur.

## 5. Teknik yaklaşım

- `modules/recon.py`: domain ve IP için çok kaynaklı zenginleştirme. Kaynaklar paralel
  sorgulanır, sonuçlar birleştirilip tekilleştirilir. Her alt alan adının hangi kaynaktan
  geldiği saklanır.
- Alt alan adları DoH ile toplu çözülür (en fazla 150 ad, 16 paralel istek). Çözülemeyenler
  "çözülmüyor" olarak işaretlenir ama silinmez.
- Her yeni kaynak mevcut kota, önbellek ve "kayıt yok ≠ temiz" kurallarına uyar. Testler taklit
  yanıtlarla yazılır, demo modunun da kurgusal karşılığı eklenir.
- **Pasif ve aktif ayrımı:** Bütün kaynaklar pasiftir, hedefe doğrudan dokunulmaz. Bu
  istihbaratta önemli bir ilkedir ve sunumda vurgulanabilir.

## 6. Uygulama sırası

| Adım | İş | Etki |
|---|---|---|
| 1 | Görsel sadeleştirme, başlangıç ekranında SANS ISC + tarihli veri | Yüksek, hızlı |
| 2 | Domain: alt alan adları (crt.sh + CertSpotter + HackerTarget) + DNS çözümleme + tablo | Çok yüksek |
| 3 | Domain: Tranco, Wayback, SPF/DMARC, sertifika zaman çizelgesi | Yüksek |
| 4 | IP: RIPEstat, ipinfo, OTX, DShield, reverse IP, blocklist.de | Çok yüksek |
| 5 | Hash: OTX, CIRCL ayrıntıları; abuse.ch isteğe bağlı anahtar | Orta |
| 6 | Katmanlı ilişki grafiği ve pivot | Yüksek (görsel) |
| 7 | PDF/yazdırılabilir rapor | Orta |
| 8 | urlscan ekran görüntüleri (sunucu üzerinden aktarılır) | Orta (görsel) |

**Durum (31.12.2026):** 1–4 ve 6–8 tamamlandı. 5'te OTX ve CIRCL ayrıntıları eklendi;
abuse.ch (MalwareBazaar/ThreatFox) ücretsiz Auth-Key gerektirdiği için bilinçli olarak dışarıda
bırakıldı. ipinfo yerine anahtarsız RIPEstat (maxmind-geo-lite) kullanıldı. crt.sh ve CertSpotter
yoğunlukta 502/503 verebildiği için iki kez yeniden denenir; biri düşerse liste kısmi olarak
işaretlenir.

Kullanım koşulları: OTX, SANS ISC, RIPEstat, crt.sh ve Tranco akademik/kişisel kullanım için
açıktır. ipinfo ve HackerTarget ücretsiz katmanı sınırlıdır. urlscan aramaları herkese açık
taramaları gösterir. Ticari kullanımda her biri ayrıca değerlendirilmelidir.
