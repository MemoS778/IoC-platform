# Yol haritası

Son güncelleme: 14 Aralık 2026

## Tamamlananlar

| Faz | İş | Durum |
|---|---|---|
| 0 | Commit edilmemiş tüm çalışmanın GitHub'a gönderilmesi | ✅ |
| 0 | MIT lisansı | ✅ |
| 0 | GitHub Actions CI (Python 3.11 + 3.13, frontend test/derleme, biçim kontrolü, Docker imajı) | ✅ |
| 1 | Frontend kodunun Prettier ile biçimlendirilmesi | ✅ |
| 1 | `App.tsx`'in sayfa bileşenlerine bölünmesi (`src/pages/`) | ✅ |
| 1 | Streamlit arayüzünün kaldırılması; tek arayüz React + FastAPI | ✅ |
| 1 | Docker / `docker compose up` ile tek komutla kurulum | ✅ |
| 2 | STIX 2.1 dışa aktarımı (hüküm alanı üretmeden) | ✅ |
| 2 | Toplu analiz (50 gösterge, kota beklemesi, iptal) | ✅ |

## Sıradakiler

### Faz 2: Ürün özellikleri
- [ ] **Ücretsiz açık kaynaklar:** abuse.ch (URLhaus, ThreatFox, MalwareBazaar) ve AlienVault OTX.
  Ücretsiz hesap ve API anahtarı gerekir; eklemeden önce her birinin güncel kullanım koşulları,
  özellikle ticari kullanım maddesi okunmalı. URLhaus ile URL desteği de gelir.
- [ ] Toplu analiz sonuçlarını CSV veya STIX olarak tek dosyada dışa aktarma.

### Faz 3: Veri ve işletim güvencesi
- [ ] Şema sürümü ve basit migration mekanizması (`PRAGMA user_version`).
- [ ] Uygulama içinden yedek alma ve geri yükleme.
- [ ] Anahtar ve yanıt gövdesi içermeyen yapılandırılmış log (kaynak, süre, HTTP kodu, hata türü).

### Faz 4: Bitirme teslimi
- [ ] README'ye mimari diyagramı ve ekran görüntüleri.
- [ ] Demo videosu (2–3 dk): tekil analiz → ilişki grafiği → toplu analiz → STIX dışa aktarımı.
- [ ] Rapor bölümleri: problem, benzer araçlar (MISP, IntelOwl, OpenCTI) ile karşılaştırma,
  mimari, "hüküm üretmeme" tasarım ilkesi, test stratejisi.

### Faz 5: Pazarlama (bütçesiz)
- Model: açık kaynak, kendi sunucusunda çalışan ürün. Kullanıcı kendi API anahtarını getirir.
- VirusTotal Public API ve InternetDB'nin ücretsiz kullanımı ticari kullanıma uygun değildir.
  Ticari sürüm düşünülürse kaynak lisansları yeniden değerlendirilmelidir.
- Ayrıştırıcı nokta: Türkçe arayüz, küçük SOC ve KOBİ ekipleri için hafif kurulum, kanıtı dürüst sunum.
- Kanallar: GitHub (topics, release'ler), LinkedIn, Türk siber güvenlik toplulukları, demo videosu.
- Kimlik doğrulama yoktur; çok kullanıcılı ya da ağa açık kullanım bunun eklenmesini gerektirir.
