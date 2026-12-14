# Workbench uygulama notları

> Not: Bu belge kaldırılan Streamlit arayüzü dönemine aittir; tarihsel kayıt olarak tutulur.

## Uygulanan tasarım

Dengeli kurumsal yön, mevcut Streamlit ve SQLite yapısına uygulandı. Analiz açılış
sayfasıdır. Navigasyon Analiz / Geçmiş / Kaynaklar olarak sadeleştirildi. URL
entegrasyonu ikinci aşamadadır. Mockup resimleri uygulamaya gömülmedi; arayüz gerçek
veriyle çalışan bileşenlerden oluşur.

`utils/evidence.py` yalnızca mevcut kaynak alanlarından açıklama üretir. LLM veya
birleşik risk/güven skoru yoktur. Eksik değerler sıfır kabul edilmez. Kaynak farkları
ölçüm kapsamlarıyla birlikte açıklanır. Yerel doğrulama adımları öneridir; otomatik
engelleme veya yerel log okuma yapılmaz.

Renkler: zemin #0B1220, yüzey #141E2B, metin #E6EDF5, ikincil metin #A7B5C6,
vurgu #67D4E2, riskli bulgu #FF8D96, dikkat #F2C66D. Başarı işareti veri alındığını
belirtir; güvenli sınıflaması değildir. Düz yüzeyler, 6px köşeler, görünür odak ve
satır kaydırmalı kod alanları kullanılır. 1200px altında ayrıntı/değerlendirme,
768px altında kaynak tablosu ve kontroller dikey düzene geçer.

## Sözleşme değişiklikleri

- `analyze(..., on_source_result=None)`: kaynak sonucu hazır olduğunda callback
  çağrılır; önbellek, anahtar eksikliği ve kota nedeniyle alınamayan sonuçlar da
  bildirilir. Analiz dönüş değeri ve eski çağrılar korunur.
- `retry_at`: bilinen bekleme için ISO UTC zamanı. Eski raporlarda bulunması
  gerekmez. Kaynak geçerli süre bildirmediyse o yanıta zaman uydurulmaz; uygulamanın
  60 saniyelik yerel koruması yine uygulanır.
- `Database.reserve_details`: mesaj, neden ve zaman içeren engel veya `None`.
  Eski `reserve` metin arayüzü uyumluluk için korunur.
- `Database.list/count`: sorgu sonucu, UTC başlangıç/bitiş günleri ve tam gösterge
  filtresi. Bitiş günü dahildir. `list` sıralaması izin listesinden seçilir ve tüm
  sonuç kümesine uygulanır. JSON raporundaki mevcut durum kullanılır; şema değişmez.
- Tek kaynak tekrarı yeni kayıt oluşturur; önceki çok kaynaklı raporu ve notlarını
  değiştirmez. Aynı gösterge geçmişi bu kayıtlara dönmeyi sağlar.

## Doğrulama

Otomatik testler: kanıt dili; eksik/sıfır/hata ayrımı; callback sırası; kalıcı kota
zamanı; 250 kayıt üzerinde filtre/sıralama/sayfalama; örneklerin sorgu göndermemesi;
URL reddi; tek kaynak tekrarı; tarih ve sonuç filtrelerini temizleme; not kaydetme
hatasında formun korunması.

Bu ortamda bağlı tarayıcı bulunmadığından 390/768/1440px ekran görüntüsü, gerçek
klavye/odak ve ekran okuyucu denetimi tamamlanamadı. CSS kuralları uygulanmıştır;
görsel doğrulama yapılmış kabul edilmemelidir. Canlı istihbarat servislerine istek
atılmadı. Analistin üç temel bilgiyi 10 saniyede bulması hedefi, gerçek kullanıcıyla
kullanılabilirlik testinde ölçülmelidir.
