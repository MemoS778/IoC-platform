# Intelligence Workspace — uygulama notları

Yeni arayüz `frontend/` içinde React + TypeScript ile uygulanmıştır. `run.py`,
FastAPI üzerinden arayüzü ve mevcut Python servislerini 127.0.0.1:8000 adresinde
sunar. Önceki Streamlit arayüzü kaldırılmıştır (Git geçmişinde durur).

## Uygulananlar

- Üst menü; mobilde sağdan açılan panel, odak yönetimi, Ctrl/⌘K hızlı erişimi.
- Sorgu odaklı başlangıç, sunucuyla tür algılama, kaynak seçimi ve gelişmiş seçenekler.
- Gerçek kaynak tamamlanma durumları; bekleme, hata, eksik anahtar ve kısmi sonuç ayrımı.
- Kanıt şeridi: her kaynak tek bölüm; sonuç, geçmiş, hızlı inceleme ve canlı sorguda aynı dil.
- Kaynak ifadeleri: her kaynağın bulgusu, kaynağa özgü bilgileri ve zamanları.
- DNS kayıtları, InternetDB host adları ve AbuseIPDB domain alanlarına dayanan sürüklenebilir,
  yakınlaştırılabilir ilişki grafiği; kanıt paneli ve klavyeyle seçim.
- Gerçek arşiv özetleri, filtreli/sıralı geçmiş tablosu, hızlı inceleme paneli.
- Not, etiket ve inceleme durumu kaydı; JSON/CSV/STIX 2.1 indirme, toplu analiz, yedek indirme.
- Kaynak yapılandırma bilgisi ve test işlemi. Anahtarlar sunucuda kalır.
- Açık (varsayılan) / koyu tema, kompakt tablo tercihi, azaltılmış hareket desteği.

## Korunan sınırlar

IP, domain, MD5/SHA1/SHA256 desteklenir; URL sorgusu desteklenmez.
Birleşik risk veya değerlendirme güven skoru hesaplanmaz. İlişki verisi yoksa
sekme devre dışıdır. Veri zamanı bilinmiyorsa açıkça belirtilir. Önbellek,
kota, doğrulama ve SQLite şeması mevcut servislerden kullanılır.
Kaynak yeniden denemesi yeni kayıt oluşturur; önceki raporu değiştirmez.

## Tasarım sistemi

Fikir: operasyon merkezindeki bir analiz istasyonu. Her kaynak bir tanıktır; platform hüküm
vermez, ifadeleri yan yana koyar. İmza öğesi **kanıt şeridi**dir: bulgu, bağlam, bulgu yok,
kayıt yok (taralı) ve ulaşılamadı (kesik çizgili) bölümleri. Renk tek başına anlam taşımaz;
her bölümde metin etiketi ve desen vardır.

- Üst şerit: TLP:CLEAR paylaşım düzeyi, aktif tehdit listesi sayısı ve canlı UTC saati.
- Başlangıç: soruşturma alanı ve `/api/intel` ile beslenen tehdit görünümü (liste boyutları,
  tazelik, son görülen botnet C2'ler).
- Sorgu sırasında: kaynak sayısı kadar hedefli radar ve zaman damgalı operasyon günlüğü.
- Sonuç: "gösterge dosyası" çerçevesi, kanıt şeridi, kaynak ifadeleri.

Koyu tema varsayılandır: zemin #0a0f14 (40 px ızgara), yüzey #0f171e, metin #dce6ee, vurgu
sonar camgöbeği #3cc4cc, bulgu #ff5f4a, bağlam #f0b03c. Açık tema korunur. Yazı tipleri yerel
paketlenir: Archivo (arayüz) ve JetBrains Mono (göstergeler, kaynak adları, günlük). Azaltılmış
hareket tercihinde radar ve nabız animasyonları durur.

## Doğrulama

- 66 Python testi: servisler, doğrulama, arşiv, kota, önbellek, API, anahtarsız kaynaklar,
  şema geçişi, yedekleme, STIX ve toplu analiz.
- 9 React bileşen ve sayfa testi.
- Tarayıcı kabul testi: boş geçmiş; örneklerin yalnızca alanı doldurması; geçersiz
  giriş; geçerli sorgu; sağlayıcı zaman aşımıyla kısmi sonuç; ilişki grafiği;
  not kalıcılığı; hızlı inceleme; 390 px mobil navigasyon; 64 karakter hash;
  ham veri taşması; azaltılmış hareket tercihi.
- Üretim derlemesi ve Python bağımlılık tutarlılığı kontrolü başarılı.

Tarayıcı testi gerçek Python API/SQLite akışını, geçici veritabanıyla kullanır.
Sağlayıcı yanıtları açıkça DEMO olarak etiketlenmiş kontrollü test verisidir.
Bu testler canlı sağlayıcı erişimini veya kullanıcının API anahtarlarını doğrulamaz.
Ekran görüntüleri `frontend/test-results/` altında üretilir; Git'e dahil edilmez.

Kurulum, çalıştırma ve test komutları için ana README dosyasına bakın.
