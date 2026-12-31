# Yol haritası

Son güncelleme: 31 Aralık 2026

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
| 2 | Anahtarsız gerçek veri: açık tehdit listeleri, GreyNoise, RDAP, DNS, CIRCL hashlookup | ✅ |
| 2 | Arayüzün yeniden tasarımı (kanıt şeridi, kaynak ifadeleri, üst menü, açık/koyu tema) | ✅ |
| 3 | Şema sürümü ve geçiş mekanizması (`PRAGMA user_version`) | ✅ |
| 3 | Uygulama içinden yedek indirme (SQLite çevrimiçi yedekleme) | ✅ |
| 4 | README'ye mimari diyagramı ve gerçek veriyle ekran görüntüleri | ✅ |
| 4 | İnternetsiz sunum için demo modu (`python run.py --demo`) | ✅ |

## Sıradakiler

### Faz 2: Ürün özellikleri
- [ ] Anahtar gerektiren ek kaynaklar: AlienVault OTX ve abuse.ch hesap anahtarlı API'leri
  (ThreatFox, MalwareBazaar). Abuse.ch'nin anahtarsız toplu dışa aktarımları kapatıldığı için
  URLhaus şimdilik açık filtre listesi üzerinden kullanılıyor.
- [ ] URL göstergesi desteği.
- [ ] Toplu analiz sonuçlarını CSV veya STIX olarak tek dosyada dışa aktarma.

### Faz 3: Veri ve işletim güvencesi
- [ ] Uygulama içinden geri yükleme (yedek indirme var; geri yükleme şimdilik dosya değiştirerek).
- [ ] Anahtar ve yanıt gövdesi içermeyen yapılandırılmış log (kaynak, süre, HTTP kodu, hata türü).

### Faz 4: Bitirme teslimi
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
