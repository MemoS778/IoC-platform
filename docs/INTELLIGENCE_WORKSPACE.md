# Intelligence Workspace — uygulama notları

Yeni arayüz `frontend/` içinde React + TypeScript ile uygulanmıştır. `run.py`,
FastAPI üzerinden arayüzü ve mevcut Python servislerini 127.0.0.1:8000 adresinde
sunar. Önceki Streamlit arayüzü kaldırılmıştır (Git geçmişinde durur).

## Uygulananlar

- Daraltılabilir navigasyon; mobil çekmece, odak yönetimi, Ctrl/⌘K hızlı erişimi.
- Sorgu odaklı başlangıç, sunucuyla tür algılama, kaynak seçimi ve gelişmiş seçenekler.
- Gerçek kaynak tamamlanma durumları; bekleme, hata, eksik anahtar ve kısmi sonuç ayrımı.
- Kaynak kapsamı, gerekçe, sonraki adım, teknik ayrıntı ve ham veri sekmeleri.
- InternetDB host adları ve AbuseIPDB domain alanlarına dayanan sürüklenebilir,
  yakınlaştırılabilir ilişki grafiği; kanıt paneli ve klavyeyle seçim.
- Gerçek arşiv özetleri, filtreli/sıralı geçmiş tablosu, hızlı inceleme paneli.
- Not, etiket ve inceleme durumu kaydı; JSON/CSV indirme ve tam gösterge kopyalama.
- Kaynak yapılandırma bilgisi ve test işlemi. Anahtarlar sunucuda kalır.
- Koyu/açık tema, kompakt tablo tercihi, azaltılmış hareket desteği.

## Korunan sınırlar

IP, domain, MD5/SHA1/SHA256 desteklenir; URL sorgusu desteklenmez.
Birleşik risk veya değerlendirme güven skoru hesaplanmaz. İlişki verisi yoksa
sekme devre dışıdır. Veri zamanı bilinmiyorsa açıkça belirtilir. Önbellek,
kota, doğrulama ve SQLite şeması mevcut servislerden kullanılır.
Kaynak yeniden denemesi yeni kayıt oluşturur; önceki raporu değiştirmez.

## Tasarım sistemi

`frontend/src/styles.css` ortak renk, tipografi, yüzey, aralık ve hareket
kurallarını içerir. Ana zemin #090E1A, panel #111A2B, yükseltilmiş yüzey #172238;
vurgu #4F8CFF ve #22D3EE. Inter yerel paketlenir; göstergeler monospace kullanır.
Kontroller 160 ms, içerik 220 ms, çekmece 240 ms geçiş kullanır. Risk ve sorgu
durumları metin/ikonla da açıklanır. Mobilde tablolar kendi içinde kaydırılır.

## Doğrulama

- 47 Python testi: mevcut servisler, doğrulama, arşiv, kota, önbellek ve yeni API.
- 4 React bileşen testi: kısmi sonuç, bekleme, hash kopyalama, grafik klavye seçimi.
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
