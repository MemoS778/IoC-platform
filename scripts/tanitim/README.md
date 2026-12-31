# Tanıtım videosu ve marka görselleri

Hepsi ücretsiz ve çevrimdışı araçlarla üretilir: Brave/Chrome (başsız), Piper, ffmpeg, Python (Pillow, numpy).

1. Uygulamayı gerçek veriyle başlat (`python run.py`), sonra ekranları yakala:
   `node scripts/tanitim/capture.mjs <çalışma>/cap`
2. Seslendirme: `scenes.json` içindeki her `speech` metni Piper `tr_TR-dfki-medium` ile
   `<çalışma>/aud/<id>.wav` olarak, “Signal detected” `en_US-joe-medium` ile `signal-voice.wav` olarak üretilir.
3. Alt yazı katmanları (`<çalışma>/cap2/<id>.png`, saydam 1920×1080) ve marka görselleri
   (`brand.py <marka-klasörü>` → banner, social, outro) tarayıcıda çizilir.
4. `python scripts/tanitim/make.py <çalışma> <marka-klasörü> frontend/public/video/ioc-platform-tanitim.mp4`
   sahneleri yakınlaştırma ve geçişlerle birleştirir; müzik betikte sentezlenir (telifsiz).
5. `python scripts/tanitim/vtt.py <çalışma> frontend/public/video/ioc-platform-tanitim.vtt` altyazıyı yazar.

Türkçe ses modeli CC BY-NC-SA 4.0 lisanslı bir veri kümesinden gelir; ticari kullanımda değiştirilmelidir.
