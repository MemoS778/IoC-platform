# CTI • IoC Analiz Platformu

Açık kaynak istihbarat servisleriyle IP, domain ve dosya hash'lerini incelemek
için geliştirilen, yerel bilgisayarda çalışan bitirme projesi.

## İlk sürümde neler var?

- Türkçe, koyu temalı Streamlit arayüzü.
- API anahtarı olmadan **Shodan InternetDB üzerinden gerçek IP sorgusu**.
- IPv4/IPv6, domain ve MD5/SHA1/SHA256 doğrulama.
- İnternet gerektirmeyen, açıkça etiketlenmiş IP/domain/hash demo senaryoları.
- Bir saatlik canlı sorgu önbelleği ve JSON raporu indirme.
- Bağlantı, kota, hatalı girdi ve kayıt bulunamaması için açıklayıcı mesajlar.

**Henüz mevcut değil:** Canlı domain/hash analizi, VirusTotal/AbuseIPDB,
risk skorlama, kalıcı geçmiş ve Snort/Suricata çıktıları. Bunlar sonraki aşamalardır.

## Gereksinimler

- Python 3.11 veya üzeri (başlangıç için Python 3.12 önerilir).
- Git veya GitHub'dan indirilen ZIP dosyası.
- İlk bağımlılık kurulumu ve canlı sorgular için internet.

GitHub'da **Code → Download ZIP** ile indirip arşivi çıkarabilirsiniz.
Aşağıdaki komutları projenin `README.md` dosyasının bulunduğu klasörde çalıştırın.

### Windows (PowerShell)

Python kurulumunda **Add Python to PATH** seçeneğini işaretleyin.
Sanal ortamı etkinleştirmek gerekmeden şu komutları çalıştırın:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m streamlit run main.py --server.address 127.0.0.1
```

### Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m streamlit run main.py --server.address 127.0.0.1
```

Debian/Ubuntu'da sanal ortam oluşturma hatası alırsanız `python3-venv`
paketini kurmanız gerekebilir: `sudo apt install python3-venv`.

Tarayıcıda **http://127.0.0.1:8501** adresini açın.
Uygulamayı durdurmak için terminalde `Ctrl+C` kullanın.

## Deneme / sunum akışı

1. **Demo / örnek veri** modunda IP, domain ve hash örneklerini açın.
2. **Anahtarsız canlı IP sorgusu** modunda `1.1.1.1` gibi genel bir IP sorgulayın.
   Kaynaktaki kayıtlar zamanla değişebilir; bir sonuç bulunması garanti değildir.
3. Portları, host adlarını ve varsa servis/açık bilgilerini inceleyin.
4. **JSON raporunu indir** düğmesiyle raporu kaydedin.
5. `127.0.0.1` veya hatalı bir değer girerek doğrulama mesajını gösterin.

Demo verileri sentetiktir; gerçek servislerden alınmamıştır. Demo IP'si
`203.0.113.10` dokümantasyon için ayrılmıştır ve canlı sorgulanmaz.

## Verinin anlamı

InternetDB hedefi aktif olarak taramaz; haftalık güncellenen mevcut kayıtları
gösterir. Açık port veya metadata üzerinden bildirilen olası CVE, kötü amaçlı
faaliyet kanıtı değildir. Kayıt bulunmaması da güvenli olduğu anlamına gelmez.
Bu sürüm bu verilerden tehdit skoru üretmez.

Canlı sorguda girdiğiniz IP Shodan'a gönderilir. InternetDB ticari olmayan
kullanım için ücretsizdir ve anahtar gerektirmez:
[servis açıklaması](https://internetdb.shodan.io/).

Tekrarlanan sorgular bir saat boyunca önbellekten gösterilebilir. Rapor zamanı,
verinin uygulama tarafından ilk alınma zamanıdır; kaynağın tarama zamanı değildir.
Sonuçlar bu sürümde kalıcı geçmişe yazılmaz.

## Kontroller

Linux:

```bash
.venv/bin/python -m unittest discover -s tests -v
```

Windows:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

API testleri sahte yanıtlar kullanır; internet veya API anahtarı gerekmez.

## Dosya yapısı

```text
main.py                 Streamlit arayüzü
modules/internetdb.py   Gerçek IP sorgusu ve kaynak hataları
modules/demo.py         Sentetik sunum senaryoları
utils/indicators.py     Gösterge doğrulama ve normalizasyon
tests/                 Doğrulama, API ve arayüz akış testleri
.streamlit/config.toml  Tema ve Streamlit ayarları
```

Gelecek entegrasyonlarda kullanıcılar kendi ücretsiz API anahtarlarını
tanımlayacak. Anahtarlar GitHub'a veya indirilen raporlara eklenmemeli.
