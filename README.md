# IoC Platform

![IoC Platform](docs/brand/ioc-platform-kapak.png)

**Intelligence Workspace — React + TypeScript arayüzü ve Python analiz servisi.**

IP, domain ve dosya hash'lerini sorgulayın; kaynak bulgularını karşılaştırın,
inceleme notları ekleyin ve analizlerinizi arşivleyin. Veriler SQLite ile
kendi bilgisayarınızda saklanır. Ayrı veritabanı sunucusu gerekmez.

![Başlangıç: soruşturma alanı, SANS ISC'nin günün saldırgan IP'leri ve tarihli tehdit listeleri](docs/img/baslangic.png)

## Özellikler

Kurulumdan hemen sonra, **hiçbir hesap veya anahtar olmadan** gerçek veriyle çalışır:

| Kaynak | Gösterge | Ne söyler |
|---|---|---|
| **Açık tehdit listeleri** | IP, alan adı | abuse.ch Feodo Tracker (botnet C2), Tor çıkış düğümleri, Emerging Threats ele geçirilmiş IP'ler, Spamhaus DROP, URLhaus ve oltalama alan adı listeleri |
| **GreyNoise Community** | IP | İnternet taraması yapıp yapmadığı ve sınıflaması |
| **InternetDB** | IP | Açık portlar, host adları, CPE ve olası CVE kayıtları |
| **RDAP** | IP, alan adı | Ağ sahibi ve aralığı; kayıt kuruluşu, kayıt tarihi ve alan adı yaşı |
| **DNS** (Cloudflare DoH) | Alan adı | A, AAAA, MX, NS, TXT kayıtları; ilişki grafiğine IP ve sunucu bağlantıları |
| **CIRCL hashlookup** | Hash | Dosyanın NSRL gibi bilinen dosya veritabanlarında olup olmadığı; bilinen zararlı kaydı, MD5/SHA1 |
| **Alt alan adları** | Alan adı | crt.sh + CertSpotter sertifika şeffaflığı ve HackerTarget birleşimi; her ad DNS ile çözülür, sertifika geçmişi yıllara dökülür |
| **Web ayak izi** | Alan adı | Tranco popülerlik sırası, Wayback Machine ilk/son arşiv, SPF / DMARC / DNSSEC durumu |
| **AlienVault OTX** | IP, alan adı, hash | Göstergenin geçtiği topluluk istihbarat raporları, zararlı yazılım aileleri ve tehdit aktörleri |
| **SANS ISC DShield** | IP | Sensör saldırı raporları ve geçmiş tehdit listesi kayıtları |
| **RIPEstat** | IP | ASN, BGP prefix, abuse iletişimi ve konum (dünya haritasında) |
| **Ters IP** (HackerTarget) | IP | Aynı IP'de barınan alan adları |
| **urlscan.io** | IP, alan adı | Herkese açık geçmiş taramalar ve sayfa ekran görüntüleri |

İsteğe bağlı, ücretsiz hesap anahtarıyla:

- **VirusTotal:** IP, domain ve MD5/SHA1/SHA256 için motor tespitleri.
- **AbuseIPDB:** IP kötüye kullanım raporları.

Tehdit listelerine blocklist.de ve OpenPhish de eklidir. Tüm kaynaklar **pasiftir**: hedefe
doğrudan bağlanılmaz, yalnızca üçüncü tarafların daha önce topladığı kayıtlar okunur.

Tehdit listeleri uygulama açılırken arka planda indirilir, `data/feeds/` altında saklanır
ve saatte bir yenilenir; sorgu hiçbir zaman uzun bir indirmeyi beklemez.
- Kaynak bazlı sonuç, hata, zaman ve önbellek bilgisi.
- Kalıcı analiz geçmişi; gösterge, tür, etiket ve duruma göre filtreleme.
- Analist notları, etiketler ve inceleme durumu.
- **Bulgu sinyali:** canlı sorguda bir kaynak bulgu bildirdiğinde (ör. oltalama, zararlı yazılım veya C2 listesi) bir kez radar sinyali ve “Signal detected” anonsu çalar; üst menüdeki zil düğmesiyle kapatılır.
- **Nasıl kullanılır:** gerçek ekranlar ve gerçek göstergelerle hazırlanmış, Türkçe seslendirmeli 1 dakika 40 saniyelik tanıtım videosu (altyazılı).
- **Soruşturma dosyası:** sonuç sekmesiz tek bir dosya olarak okunur; solda sabit bölüm menüsü (bölüm başına ton noktası ve sayı), üstte künye bandı (sekiz temel bilgi) ve karar kutusu, ardından zaman çizelgesi, ağ, raporlar, ilişkiler, kaynak kanıtı tablosu ve analist notu.
- **Keşif bölümleri:** alt alan adı tablosu (arama, çözümlenen/çözümlenmeyen filtresi, CSV),
  en çok paylaşılan IP'ler, sertifika zaman çizelgesi, dünya haritası, OTX rapor listesi.
- **Soruşturma tuvali:** kuvvet yerleşimli varlık ağı (IP, alan adı, ASN, prefix, zararlı yazılım
  ailesi, tehdit aktörü; her tür kendi renginde), katmanları aç/kapat, yakınlaştır/kaydır/tam ekran,
  seçilen varlığın hangi kaynaktan ve ne zaman geldiğini gösteren kanıt paneli ve
  "Bu varlığı araştır" ile yeni soruşturmaya geçiş (pivot).
- **Zaman çizelgesi:** RDAP kaydı, liste girişleri, sertifikalar, arşiv kayıtları, OTX raporları gibi
  tüm kaynak tarihleri tek eksende; tarih uydurulmaz, yalnızca kaynakta olanlar gösterilir.
- **PDF rapor:** tarayıcının "PDF olarak kaydet" özelliğiyle beyaz zeminli A4 çıktı.
- JSON raporu, CSV özeti ve **STIX 2.1** paketi (MISP, OpenCTI gibi platformlara aktarım için).
- Kaynak bazlı yerel istek sınırlaması ve kalıcı önbellek.
- `example[.]com` gibi göstergelerin normalizasyonu; Unicode domainlerde IDNA 2008 / geçişsiz UTS #46 ile kimliğin korunması.

- **Toplu analiz:** En fazla 50 göstergeyi yapıştırıp sırayla sorgulama; geçersiz, tekrar eden ve
  desteklenmeyen girdiler ayrı raporlanır, VirusTotal aralığı beklenir, iş yarıda durdurulabilir.

Birleşik risk skoru hesaplanmaz; kaynakların tespit ve itibar verileri ayrı
gösterilir. IDS kuralı üretimi bu sürüme dahil değildir.

## Ekran görüntüleri

Görüntüler 31 Aralık 2026'da gerçek kaynak yanıtlarıyla alınmıştır. Başlangıç ekranı SANS ISC
DShield'ın o günkü en çok saldıran IP'lerini, OpenPhish'in son oltalama adreslerini ve indirilen
listelerin kayıt sayısı ile indirme saatini gösterir; bir satıra tıklamak o göstergeyi araştırır.
Üst şeritteki TLP:CLEAR, raporların paylaşım düzeyini (Traffic Light Protocol) belirtir.

| IP keşfi: ağ, konum ve OTX raporları | Alan adı keşfi: alt alan adları ve e-posta güvenliği |
|---|---|
| ![IP keşfi](docs/img/kesif-ip.png) | ![Alan adı keşfi](docs/img/kesif-domain.png) |

| Botnet C2 IP: soruşturma dosyası, künye bandı ve zaman çizelgesi | Sorgu sırasında zaman damgalı günlük |
|---|---|
| ![Sonuç](docs/img/sonuc.png) | ![Sorgu](docs/img/sorgu.png) |
| **github.com: 100+ varlıklı ağ** | **Kaynaklar** |
| ![İlişki grafiği](docs/img/iliski-grafigi.png) | ![Kaynaklar sayfası](docs/img/kaynaklar.png) |
| **Toplu analiz** | **Açık tema** |
| ![Toplu analiz](docs/img/toplu-analiz.png) | ![Açık tema](docs/img/acik-tema.png) |

## Kurulum

Python 3.11 veya üzeri ve Node.js 22.16+ gerekir. GitHub'dan ZIP indirip çıkarın veya depoyu klonlayın:

```bash
git clone https://github.com/MemoS778/IoC-platform.git
cd IoC-platform
```

### Docker ile (en kolay yol)

Python veya Node.js kurmadan, yalnızca Docker ile:

```bash
docker compose up --build
```

Tarayıcıdan **http://127.0.0.1:8000** adresini açın. Arşiv `ioc-data` adlı Docker
volume'unda saklanır. API anahtarları için komutu çalıştırmadan önce
`VIRUSTOTAL_API_KEY` / `ABUSEIPDB_API_KEY` ortam değişkenlerini tanımlayın.
Port yalnızca `127.0.0.1` üzerinde açılır; uygulamada kimlik doğrulama olmadığı için
ağa açmayın.

### İnternetsiz demo modu

Sunum veya internet olmayan bir ortam için:

```bash
python run.py --demo
```

Hiçbir kaynağa istek atılmaz; yanıtlar ekranda **DEMO** olarak işaretlenen kurgusal
verilerdir ve geçici bir veritabanına yazılır. Gerçek arşiv açılmaz, değişmez.

### Windows — PowerShell

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
npm --prefix frontend ci
npm --prefix frontend run build
.\.venv\Scripts\python.exe run.py
```

### Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-web.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python run.py
```

Debian/Ubuntu'da `venv` bulunamıyorsa `sudo apt install python3-venv` komutunu kullanın.

Tarayıcıdan **http://127.0.0.1:8000** adresini açın.

Uygulama `run.py` ile açılır. React kaynaklarını
değiştirdikten sonra `npm --prefix frontend run build` komutunu yeniden çalıştırın.
Sonraki açılışlarda yalnızca `.venv/bin/python run.py` yeterlidir.
 Terminal açık kalmalıdır;
uygulamayı durdurmak için `Ctrl+C` kullanın. Bu yapı tek kullanıcılı yerel kullanım içindir.

## Kaynakları yapılandırma

Açık tehdit listeleri, GreyNoise, InternetDB, RDAP, DNS ve CIRCL hashlookup için hesap veya anahtar gerekmez. VirusTotal ve AbuseIPDB için:

1. [VirusTotal](https://www.virustotal.com/gui/join-us) veya
   [AbuseIPDB](https://www.abuseipdb.com/account/api) üzerinden kendi ücretsiz hesabınızı açın.
2. Uygulamanın **Kaynaklar** ekranına gidin.
3. Aşağıdaki ortam değişkenlerini veya `secrets.toml` dosyasını sunucuda tanımlayın.
   Ortam değişkeni değiştirdiyseniz sunucuyu yeniden başlatın; Kaynaklar ekranında **Yenile** düğmesine basın.
4. **Kaynağı test et** ile `1.1.1.1` için sorgu çalıştırabilirsiniz. Test analiz geçmişine
   kaydedilmez; önbellek yoksa API kotasını kullanır.

React arayüzü anahtarları almaz veya tarayıcıda saklamaz. Sunucu için ortam değişkenleri:

```bash
export VIRUSTOTAL_API_KEY="kendi-anahtariniz"
export ABUSEIPDB_API_KEY="kendi-anahtariniz"
```

PowerShell karşılığı:

```powershell
$env:VIRUSTOTAL_API_KEY="kendi-anahtariniz"
$env:ABUSEIPDB_API_KEY="kendi-anahtariniz"
```

Bu komutlar o terminalde başlatılan uygulama için geçerlidir. Alternatif olarak
proje kökünde `secrets.toml` dosyası kullanabilirsiniz
(eski kurulumlardaki `.streamlit/secrets.toml` da okunur):

```toml
VIRUSTOTAL_API_KEY = "kendi-anahtariniz"
ABUSEIPDB_API_KEY = "kendi-anahtariniz"
```

Bu dosya Git tarafından yok sayılır. Anahtarları kaynak koduna veya paylaşılan
raporlara koymayın. `.env` dosyası otomatik okunmaz.

## Kullanım

1. **Gösterge Analizi** ekranında IP, domain veya MD5/SHA1/SHA256 girin.
2. Kaynakları seçin ve **Analiz Et** düğmesine basın. Örnekler sadece alanı doldurur.
3. Sorgu sırasında tamamlanan kaynaklar görünür; nihai hüküm gösterilmez.
4. Dosyanın üstündeki künye bandı ve **Kaynak kanıtı** tablosunda bulguyu, kapsamı ve zamanları karşılaştırın; sol menüden bölümler arasında geçin.
5. **İlişkiler** bölümü yalnızca kaynakların bildirdiği host/domain bağlantıları varsa açılır.
   Düğümleri sürükleyin, yakınlaştırın veya klavyeyle seçerek kanıt panelini inceleyin.
6. Analist notunu, etiketleri ve inceleme durumunu kaydedin. Tamamlandı, güvenli hükmü değildir.
7. **JSON indir** ile raporu, **STIX 2.1** ile standart paketi, dosyanın sonundaki **Ham veri** bölümünden CSV özetini indirin.
   STIX paketinde hüküm alanları (`indicator_types`, `confidence`) üretilmez; kaynak bulguları ve
   analist notu ayrı bir `note` nesnesinde yer alır.
8. **Analiz Geçmişi** tablosunda arama, tür, UTC tarih aralığı, sonuç ve inceleme durumuyla
   filtreleyin. Sayfalar 20 kayıt gösterir; sıralama tüm eşleşmelere uygulanır.
   Satıra tıklamak hızlı incelemeyi, **Tam raporu aç** ayrıntıları açar.

`Ctrl+K` / `⌘K` hızlı erişimi açar. Ayarlar sayfasında tema ve tablo yoğunluğu
seçilebilir. Mobilde üst menü yan panele dönüşür; geniş tablolar kendi içinde kaydırılır.
İşletim sisteminin azaltılmış hareket tercihi uygulanır.

Hash sorgusu mevcut raporu getirir; dosya yüklemez veya yeni tarama başlatmaz.
URL sorgusu desteklenmez ve domaine dönüştürülmeden reddedilir. Göstergeler
ziyaret edilebilir bağlantılar olarak gösterilmez; rapor bağlantıları sağlayıcıya gider.

## Mimari ve veri doğruluğu

```mermaid
flowchart LR
    U[Analist<br/>tarayıcı] -->|HTTP, yalnızca 127.0.0.1| API[FastAPI<br/>web/api.py]
    API --> V[Gösterge doğrulama<br/>utils/indicators.py]
    API --> A[Analiz servisi<br/>services/analysis.py]
    A --> Q[Kota + önbellek<br/>storage/database.py]
    A --> P[Sağlayıcılar<br/>modules/providers.py]
    P --> F[Anahtarsız kaynaklar<br/>modules/free_sources.py]
    F --> FL[(Tehdit listesi<br/>disk önbelleği)]
    F --> EXT1[RDAP · DNS · GreyNoise<br/>CIRCL · InternetDB]
    P --> EXT2[VirusTotal · AbuseIPDB<br/>isteğe bağlı anahtar]
    A --> E[Kanıt dili<br/>utils/evidence.py]
    Q --> DB[(SQLite<br/>data/workspace.db)]
    API --> X[JSON · CSV · STIX 2.1]
```

Bir sorgu şu sırayla ilerler: gösterge doğrulanır ve normalleştirilir → seçilen her kaynak
için önce önbellek, sonra yerel kota kontrol edilir → kaynaklar arka plan işinde sırayla sorgulanır ve her
sonuç hazır oldukça arayüze iletilir → `utils/evidence.py` her kaynağın ifadesini
(bulgu, bağlam, temiz, kayıt yok, ulaşılamadı) ayrı ayrı üretir → rapor SQLite'a yazılır.


- `frontend/src`: React + TypeScript; tekrar kullanılan bileşenler ve ortak CSS tasarım değişkenleri.
- `web/api.py`: FastAPI; doğrulama, kaynak yapılandırma durumu, arka plan sorguları,
  gerçek kaynak ilerlemesi, geçmiş, inceleme notları ve rapor dışa aktarımı.
- `services/analysis.py`, `modules/providers.py`, `storage/database.py`: mevcut doğrulama,
  sağlayıcı çağrıları, kota, önbellek ve SQLite modeli. Şema sürümü `PRAGMA user_version`
  ile tutulur; eksik geçiş adımları açılışta sırayla uygulanır, daha yeni bir şema reddedilir.
- Yeni bağımlılıklar `requirements-web.txt` ve `frontend/package-lock.json` içinde tanımlıdır.
- API ve derlenmiş arayüz aynı yerel sunucudan sunulur. Anahtarlar sunucuda kalır.
- Genel Bakış sayıları tüm yerel arşive dayanır; kaynak bulgusu sayısı platformun
  risk sınıflaması değildir. Yapılandırılmış kaynak sayısı bağlantı sağlığı değildir.
- Eksik alan, sıfır tespit, kayıt yok, zaman aşımı ve eksik anahtar ayrı gösterilir.
  Birleşik risk/güven puanı üretilmez. Sorgu zamanı ve kaynak veri zamanı ayrılır.
- Tek kaynağı yeniden denemek yeni analiz kaydı açar; önceki raporu değiştirmez.
- İlişkiler sağlayıcıların açık host/domain alanlarından üretilir; ortak sahiplik
  veya zararlı faaliyet sonucu çıkarılmaz.

Geliştirme için bir terminalde `python run.py`, diğerinde `npm --prefix frontend run dev`
çalıştırın. Vite, `/api` isteklerini 8000 portundaki Python servisine yönlendirir.

## Veri ve kota davranışı

- Analizler, notlar, kaynak önbelleği ve yerel sayaçlar `data/workspace.db` içinde saklanır.
- Farklı konum için `IOC_DATABASE_PATH` ortam değişkenini kullanın.
- **Ayarlar → Yedeği indir**, uygulama çalışırken arşivin tutarlı bir kopyasını indirir
  (SQLite çevrimiçi yedekleme). Geri yüklemek için dosyayı `data/workspace.db` yerine koyun.
- Başarılı sorgu önbelleği bir saat, bulunamayan kayıt önbelleği beş dakikadır.
- **Önbelleği atla** yeni istek gönderir; kota kontrolünü devre dışı bırakmaz.
- Kaynak testleri normal analiz sayısını ve açık inceleme sayısını artırmaz.
- Kaynağın `Retry-After` başlığı saniye veya HTTP tarihi olarak uygulanır.
- Unicode girdi ve sorgulanan ASCII gösterge farklıysa ikisi de ayrıntıda gösterilir.
  Önceden kaydedilmiş analizler yeniden normalleştirilmez; eski kayıtları değerlendirirken
  özgün girdiyi kontrol edin. Yeni doğrulama öncesindeki önbellek sonuçları kullanılmaz.
- VirusTotal için 16 saniye aralık ve günlük 500; AbuseIPDB için günlük 1.000 yerel istek sınırı uygulanır.
- InternetDB için uygulama düzeyinde saniyede bir/günde 1.000 istek sınırı vardır; bu servis kotası iddiası değildir.
- Günlük sayaç UTC'ye göre tutulur; hesabın başka uygulamalardaki kullanımını ölçmez.
- Silinen analizle birlikte notlar kaldırılır; kaynak önbelleği süresi dolana kadar kalabilir.

InternetDB verileri haftalık güncellenir. Servis metadatasından bildirilen olası
güvenlik açıkları ve açık portlar tek başına zararlı faaliyet kanıtı değildir.
Sorgulanan göstergeler seçilen kaynaklara gönderilir.

Ücretsiz kaynakların kullanım koşulları geçerlidir. GreyNoise Community API'nin günlük
sorgu sınırı düşüktür; uygulama bunu yerel olarak 50/gün ile sınırlar. Liste ve API'lerin
ticari kullanım koşulları kaynaktan kaynağa değişir; ticari kullanımdan önce her birini
ayrıca okuyun. Ücretsiz servislerin koşulları:
[InternetDB](https://internetdb.shodan.io/),
[VirusTotal Public API](https://docs.virustotal.com/reference/public-vs-premium-api),
[AbuseIPDB](https://docs.abuseipdb.com/).
VirusTotal Public API ve InternetDB'nin ücretsiz kullanımı ticari kullanım için uygun değildir.

## Sorun giderme

| Durum | Çözüm |
|---|---|
| Anahtar gerekli | Sunucunun ortam değişkenini veya secrets.toml dosyasını tanımlayın; Kaynaklar ekranını yenileyin. |
| Erişim reddedildi | Anahtarın doğruluğunu ve hesabın API erişimini kontrol edin. |
| Kota / bekleme | Belirtilen süreyi bekleyin veya önbellek kullanımını açık bırakın. |
| Kayıt yok | Kaynak göstergeyi tanımıyor olabilir; başka kaynak sonucuna bakın. |
| Zaman aşımı / bağlantı hatası | İnternet bağlantısını kontrol edip yeniden deneyin. |
| Veritabanı açılamadı | `data/` klasörünün yazılabilir olduğunu kontrol edin. |

## Testler

```bash
.venv/bin/python -m unittest discover -s tests -v
npm --prefix frontend test
npm --prefix frontend run build
```

Mevcut kapsam: 66 Python testi (doğrulama, kaynak ayrıştırma, kota, önbellek, API, şema
geçişi, yedekleme, STIX, toplu analiz), 9 React bileşen testi ve 4 uçtan uca tarayıcı
senaryosu. GitHub Actions her gönderimde Python 3.11/3.13, frontend ve Docker derlemesini çalıştırır.

Windows'ta `.venv/bin/python` yerine `.\.venv\Scripts\python.exe` kullanın.
Testler ayrı geçici veritabanları ve taklit API yanıtları kullanır; gerçek anahtar gerekmez.

Tarayıcı kabul testleri ayrı geçici veritabanı ve açıkça DEMO olarak işaretlenen
yanıtlar kullanır; gerçek API kotası tüketmez. 8000 portu boş olmalıdır.

```bash
IOC_TEST_BROWSER=/tam/yol/chromium npm --prefix frontend run test:browser
```

Test Node.js 22+ ve yerel bir Chromium tabanlı tarayıcı kullanır; ek tarayıcı
paketi indirmez. `IOC_TEST_BROWSER` belirtilmezse `chromium` komutu kullanılır. Test ekran görüntüleri `frontend/test-results/` içindedir.

## Tanıtım videosu, logo ve ses kayıtları

`frontend/public/video/` altındaki tanıtım videosu ve `docs/brand/` altındaki logo ile kapak görselleri
`scripts/tanitim/` betikleriyle üretilir (ayrıntı orada). Seslendirme [Piper](https://github.com/rhasspy/piper) ile
çevrimdışı yapıldı. Türkçe ses `tr_TR-dfki-medium` modelinden gelir; modelin veri kümesi
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) lisanslıdır, bu yüzden ticari kullanımdan önce
ticari lisanslı bir sesle yeniden üretilmelidir. “Signal detected” sesi `en_US-joe-medium` (CC0) modelindendir.
Videodaki müzik betikte sentezlenir; dışarıdan alınmış ses yoktur.
