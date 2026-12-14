# IoC Platform — teknik inceleme

## Düzeltme durumu — 26 Ekim 2026

F1–F6 kodda düzeltildi. Unicode domain kimliği korunuyor; geçmiş 50 kayıtlık
sayfalardan tamamen gezilebiliyor; Türkçe etiket araması çalışıyor; VirusTotal
yanıtının türü ve kimliği doğrulanıyor; HTTP tarihli bekleme başlığı uygulanıyor;
zamanlar UTC'ye dönüştürülerek gösteriliyor. Saat dilimsiz zamanlar açıkça etiketleniyor.

Yeniden sorgulama yeni sonucu açıyor. Kaynak testleri yeni analiz kaydı oluşturmuyor
ve açık analiz seçimini değiştirmiyor; kaynak durumları ayrı ayrı korunuyor.
Varsayılan seçim yalnızca anahtarsız veya yapılandırılmış kaynakları içeriyor.
Silme onayı, veritabanı hata mesajları ve not kaydetme hatasında formu koruma eklendi.

Doğrulama: **34/34 test başarılı**; 250 kayıtla hem veritabanı hem UI sayfalaması,
yanlış kaynak kimlikleri, üç hash türü, Unicode önbellek ayrımı, kalıcı kota beklemesi,
not/silme hataları ve yeniden sorgulama akışı test edildi. `pip check` ve
`git diff --check` başarılı. Canlı API veya tarayıcıda görsel test yapılmadı.
VirusTotal hash kimlik kontrolü [resmi dosya sözleşmesine](https://docs.virustotal.com/reference/files)
göre MD5/SHA1 sorgularında ilgili nitelikleri, SHA256 sorgusunda dosya kimliğini karşılaştırır.

Mevcut arşiv kayıtları değiştirilmedi. Yeni kimlik kontrolünden geçmemiş eski
önbellekleri kullanmamak için önbellek anahtar sürümü artırıldı. Önceden kaydedilmiş
bağlantı testleri otomatik silinmedi. IDNA doğrudan bağımlılık olarak eklendi.

Aşağıdaki metin ilk incelemenin tarihsel bulgularıdır. CI, şema geçiş sistemi,
yedekleme/geri yükleme ve lisans gibi geliştirme önerileri bu hata düzeltme
çalışmasının parçası değildir; tamamlanmış kabul edilmemelidir.

---

25 Ekim 2026 • Çalışma dizininin mevcut hali; commit edilmemiş değişiklikler dahil.

**Karar:** Tek kullanıcılı, yerel CTI çalışma alanı için iyi bir MVP temeli var. Öncelik yeni kaynak eklemekten önce gösterge kimliğini korumak, arşive erişimi tamamlamak ve hata senaryolarını test etmek olmalı. Ekip kullanımına hazır olduğu sonucu bu incelemeden çıkarılamaz.

## Kapsam ve doğrulama

- Yaklaşık 1.013 satırlık Python uygulaması ve testleri, README, bağımlılıklar, Git durumu ve Streamlit ayarları incelendi.
- `.venv/bin/python -m unittest discover -s tests -v`: **20/20 başarılı**, yaklaşık 1,05 saniye.
- `.venv/bin/python -m pip check`: bağımlılık uyumsuzluğu bulunmadı. Bu, güvenlik açığı taraması değildir.
- Ortam: Python 3.14.8, Streamlit 1.65.0, Requests 2.34.2. README'deki Python 3.11 alt sınırı ayrı ortamda doğrulanmadı.
- Ek kontroller taklit HTTP yanıtları ve geçici veritabanlarıyla çalıştırıldı; gerçek API kotası kullanılmadı, mevcut çalışma alanı verileri okunmadı/değiştirilmedi.
- Tarayıcı üzerinden görsel kalite, mobil kullanım ve erişilebilirlik denetimi yapılmadı. UI değerlendirmesi kaynak kodu ve Streamlit AppTest akışlarına dayanıyor.
- Canlı servis davranışları, güncel plan kotaları, kullanım koşulları ve bağımlılık CVE'leri doğrulanmadı.

## Güçlü taraflar

1. **Katman ayrımı yerinde:** `main.py`/`ui` → `services.analysis` → `modules.providers`/`storage.database`. Analiz servisi Streamlit'e bağlı değil; test etmek ve başka arayüze taşımak kolay.
2. **İstihbaratın anlamı korunuyor:** bulunamayan kayıt veya sıfır tespit güvenli diye sunulmuyor. Birbirinden farklı kaynak skorlarından temelsiz birleşik puan üretilmiyor.
3. **Yerel saklama basit:** SQLite bu kapsam için uygun; ayrı sunucu ve ek operasyon yükü yok.
4. **Güvenlik temelleri düşünülmüş:** SQL parametreleri bağlı, HTML üreten yardımcılar metni escape ediyor, CSV'de formül başlangıçlarına koruma var, API anahtarı normal rapor sözleşmesine eklenmiyor.
5. **Kota tasarımı güçlü:** `BEGIN IMMEDIATE` ile atomik rezervasyon, kalıcı günlük sayaç, anahtar bazında önbellek ayrımı ve zorla sorgulamada da kota denetimi var.
6. **Testler yalnızca fonksiyon örneklerinden oluşmuyor:** analiz–not–geçmiş–silme akışı ve kaynakların ekranda gösterimi de test ediliyor.
7. **Dokümantasyon kapsamı dürüst:** tek kullanıcı, yerel veri, dosya yüklememe, önbellek ve kota davranışları açıkça anlatılmış.

## Öncelikli bulgular

### F1 — Yüksek: Unicode domain normalizasyonu sorgulanan varlığı değiştirebiliyor

**Konum:** `utils/indicators.py:44`.

Çalıştırılan örneklerde `faß.de → fass.de`, `straße.de → strasse.de` çıktı. Böylece kullanıcı girdisi başka bir ASCII domaine dönüşüyor; sorgu, önbellek ve arşiv bu değiştirilmiş değer üzerinden kuruluyor. CTI aracında yanlış varlığın istihbaratını sunmak temel doğruluk problemidir.

Python'un yerleşik codec'i eski IDNA davranışını kullanır; resmi belge IDNA 2008 için ayrı uygulamaya işaret eder: [Python codecs belgesi](https://docs.python.org/3/library/codecs.html#module-encodings.idna).

**Öneri:** Açık bir IDNA politikası belirle; IDNA 2008 / geçişsiz UTS #46 yaklaşımını test et ve kullanılan paketi doğrudan bağımlılık olarak bildir. Mevcut ortamda `idna.encode('faß.de', uts46=True, transitional=False)` sonucu `xn--fa-hia.de`. Özgün girdi ile sorgulanan ASCII değerini ekranda birlikte göster. Eski kayıtları sessizce yeniden yorumlama.

**Kabul ölçütü:** `faß.de` ve `fass.de` farklı sorgu ve önbellek kimlikleri üretmeli; Unicode ve ona karşılık gelen punycode aynı göstergeye ulaşmalı.

### F2 — Orta: Arşivde 200 eşleşme sonrasına erişilemiyor

**Konum:** `storage/database.py:57`, `main.py:127`.

Geçici veritabanında aynı gösterge için 201 kayıt oluşturuldu; toplam 201, liste uzunluğu 200 çıktı. Arayüzde sayfalama, tarih aralığı veya kayıt kimliğiyle açma yok. Aynı gösterge/durum/etikete sahip eski kayıtları mevcut filtrelerle ayırmak mümkün olmayabilir. Veri kaybolmuyor, fakat arayüzden erişilemez hale geliyor.

**Öneri:** Kararlı sıralama ile sayfalama, tarih filtresi ve toplam eşleşme sayısı ekle.

**Kabul ölçütü:** Aynı göstergeye ait 250 kaydın tamamı UI üzerinden açılabilmeli.

### F3 — Orta: Türkçe etiket araması büyük/küçük harfte sonuç kaçırıyor

**Konum:** `storage/database.py:60`.

`ŞÜPHELİ` etiketi kaydedilip `şüpheli` arandığında sıfır sonuç alındı. Kullanılan `lower()` işlemi bu ortamda Türkçe eşleşmeyi sağlamıyor.

**Öneri:** Türkçe `I/İ/ı/i` davranışını tanımlayan, kayıt ve sorguda aynı uygulanan Unicode arama normalizasyonu kullan; özgün etiketi görüntülemek için koru.

**Kabul ölçütü:** Ş/ş, Ü/ü ve I/İ/ı/i örnekleri için açık beklentili regresyon testleri geçmeli.

### F4 — Orta: VirusTotal yanıtı sorgulanan göstergeyle eşleştirilmiyor

**Konum:** `modules/providers.py:79`.

`example.com` sorgusuna taklit yanıtta `data.id=other.example` verildi; sonuç `ok` oldu. InternetDB ve AbuseIPDB IP eşleşmesini kontrol ederken VirusTotal yalnızca nitelikleri denetliyor. Bu, gerçek servisin yanlış yanıt verdiği iddiası değil; yanlış yanıt geldiğinde uygulamanın bunu kabul ettiğinin kanıtı.

**Öneri:** Yanıt türünü ve gösterge kimliğini doğrula. Hash sorgularında MD5/SHA1 isteğine karşılık kanonik SHA256 kimliği gelebileceğinden ham kimlik eşitliği yerine ilgili hash alanını karşılaştır.

**Kabul ölçütü:** Yanlış domain/IP ve ilgisiz hash yanıtı `invalid_response` olmalı; doğru MD5/SHA1/SHA256 eşleşmeleri çalışmalı.

### F5 — Orta: Tarih biçimindeki Retry-After yok sayılıyor

**Konum:** `modules/providers.py:55`.

`Retry-After: Sun, 25 Oct 2026 23:59:59 GMT` verilen taklit 429 yanıtı her durumda 60 saniyeye düşürüldü. Oysa başlık saniye veya HTTP tarihi olabilir: [RFC 9110, 10.2.3](https://datatracker.ietf.org/doc/html/rfc9110#section-10.2.3). Servisin bildirdiğinden erken yeniden sorguya izin verilebilir. Sayısal beklemeyi 86.400 saniyeye kırpmak da daha uzun beklemeleri kısaltır.

**Öneri:** İki biçimi de ayrıştır, geçmiş tarihleri ve hatalı değerleri ayrı işle; sunucunun beklemesini sessizce kısaltma.

**Kabul ölçütü:** Sabit saatle saniye, gelecek tarih, geçmiş tarih ve bozuk başlık testleri.

### F6 — Düşük: Saat etiketi dönüştürmeden UTC yazıyor

**Konum:** `ui/components.py:25`.

`2026-10-25T12:00:00+03:00` girdisi `25.10.2026 12:00 UTC` gösteriliyor; UTC karşılığı 09:00. Mevcut uygulama üretimli zamanlar UTC olduğundan olağan akışta etkisi sınırlı; yardımcı fonksiyon farklı ofsetli zamanlarda yanlış bilgi verir.

**Öneri:** Önce UTC'ye dönüştür veya gerçek ofseti göster; zaman dilimsiz değerler için de politika belirle.

## Eksikler ve kullanıcı deneyimi

| Alan | Mevcut durum / etkisi | Önerilen küçük adım |
|---|---|---|
| Yeniden sorgulama | `main.py:134` yeni kayıt oluşturuyor ancak aşağıda eski kayıt gösteriliyor. Kullanıcı sonuç için başka sayfaya gitmeli. | Yeni analiz sonucunu aynı ekranda aç. |
| Kaynak testleri | `main.py:167` bağlantı testini normal analiz olarak kaydediyor; genel bakış ve inceleme bekleyen sayısı şişiyor. README bunu açıklıyor ama ürün davranışı tartışmalı. | Test kayıtlarını ayrı amaç alanıyla işaretle ve operasyon metriklerinden çıkar. |
| Varsayılan kaynak seçimi | Anahtarsız kullanımda tüm kaynaklar seçili; çalıştırılabilen IP sorgusu yanında iki `missing_key` ve kısmi sonuç oluşuyor. | Varsayılanları yapılandırılmış ve uygun kaynaklardan oluştur. |
| Son kaynak durumu | `main.py:40` son kaynaklar sözlüğünü tamamen değiştiriyor. Bir kaynağı test etmek diğerlerinin önceki durumunu unutturuyor. | Kaynak bazında güncelle; durumun hangi sorguya ait olduğunu göster. |
| Silme | Bir düğme kaydı ve analist notlarını kalıcı kaldırıyor. | Geri al veya kısa bir ikinci onay sun. |
| Hata yönetimi | Başlatma ve analiz hataları ele alınmış; listeleme, not kaydetme ve silme aynı korumaya sahip değil. | Bu yazma/okuma akışlarında anlaşılır hata ve güvenli yeniden deneme sun. |
| Veri yaşam döngüsü | Şema geçiş mekanizması ve uygulama içi geri yükleme yok; yedekleme manuel. | Şema sürümü ve yedekten geri yükleme doğrulaması ekle. |
| Tanılama | Kaynak hataları kullanıcıya güvenli ama genel metinle dönüyor; uygulama loglaması yok. | Anahtar/yanıt gövdesi içermeyen kaynak, süre, HTTP kodu ve hata türü logları ekle. |
| Sürüm güvencesi | CI yapılandırması, transitif bağımlılık kilidi ve Python sürüm matrisi görünmüyor. | Temiz kurulum + test CI'ı; ilan edilen minimum Python sürümünde de çalıştır. |
| Lisans | Depoda proje lisans dosyası görünmüyor. | Paylaşım amacına uygun lisansı seç ve ekle. |

## Fazla olanlar / sadeleştirme

- **Ciddi bir aşırı mimari yok.** Yaklaşık bin satırlık uygulamada mevcut katmanlar anlaşılır. Bu aşamada mikroservis, ayrı frontend, Redis veya görev kuyruğu eklemek için ölçülmüş gereksinim yok.
- **Her kayda yazılan `risk_score: null`** kullanılmayan bir alan. Dış tüketici yoksa sonraki şema sürümünde kaldırılabilir; tüketici varsa geriye uyumluluk korunmalı.
- **Sabit bilgi birkaç yerde tekrarlanıyor:** sürüm `v0.2`, kota sayıları ve kaynak açıklamaları kod/README/UI içinde dağılmış. Ekran metinlerini mümkün olduğunca `PROVIDERS` yapılandırmasından üret.
- **`fetch()` içindeki genel `else` AbuseIPDB anlamına geliyor.** Bugünkü servis bilinmeyen kaynakları süzüyor; dolayısıyla normal akışta hata değil. Açık `elif` ve bilinmeyen sağlayıcı hatası bakımı kolaylaştırır.
- **İç DOM seçicilerine bağlı CSS** (`data-testid`, `data-baseweb`) görünümü bağımlılık güncellemelerine hassas hale getiriyor. Tema ayarlarıyla çözülebilen stilleri oraya taşı; özel CSS'yi dar tut.
- **Sıralı kaynak çağrıları** toplam beklemeyi artırabilir; şu anda performans ölçümü yok. Önce süreleri ölç, ancak ihtiyaç görülürse kota kurallarını koruyan sınırlı eşzamanlılık ekle.
- **Toplu sorgu, STIX/TAXII ve IDS çıktısı** mevcut söz verilen kapsamın eksik uygulanması değil; sonraki ürün tercihleri. Önceliklerini gerçek analist iş akışları belirlemeli.

## Testlerde tamamlanması gerekenler

Mevcut 20 test değerli; test sayısı kapsama oranı değildir. Öncelikle F1–F6 için regresyon testleri eklenmeli. Ardından hesaplar arası önbellek ayrımı, 429 sonrasında kalıcı bekleme, UTC gün değişimi, eşzamanlı kota rezervasyonu, veritabanı kilidi/yazma hataları ve yeniden sorgulama ekran geçişi doğrulanmalı. Gerçek servis yerine gerçekçi, anonimleştirilmiş yanıt örnekleri sözleşme testlerinde kullanılabilir.

## Uygulama sırası

| Sıra | Paket | Tamamlanma ölçütü |
|---|---|---|
| 1 | Gösterge kimliği ve yanıt doğruluğu | F1 ve F4 düzeltildi; Unicode/hash regresyonları geçiyor. |
| 2 | Arşiv erişimi ve arama | F2/F3 düzeltildi; 250 kayıt UI'dan açılıyor, Türkçe etiketler bulunuyor. |
| 3 | Kota ve zaman | F5/F6 düzeltildi; saat kontrollü testler geçiyor. |
| 4 | Analist akışı | Yeniden sorgu yeni sonucu açıyor; kaynak testleri iş metriklerinden ayrılıyor; not/silme hataları yönetiliyor. |
| 5 | Sürüm ve veri güvencesi | CI, temiz kurulum, desteklenen Python kontrolü, şema sürümü ve yedekten dönüş provası var. |

İnceleme sırasında zaten değiştirilmiş ve Git'e henüz eklenmemiş dosyalar vardı; özellikle `modules/providers.py`, `services/`, `storage/`, `ui/`, `utils/reports.py`. Yayın öncesinde bunların sürüme dahil edildiği doğrulanmalı. Bunlara müdahale edilmedi; bu incelemenin tek kalıcı çıktısı bu rapordur.
