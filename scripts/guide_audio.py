"""Nasıl kullanılır seslendirmesini ve "Signal detected" sesini yeniden üretir.

Çevrimdışı, ücretsiz: Piper (https://github.com/rhasspy/piper) ve ffmpeg gerekir.
    pip install piper-tts
    # Sesler: https://huggingface.co/rhasspy/piper-voices
    #   tr_TR-dfki-medium (CC BY-NC-SA 4.0, ticari kullanımda değiştirilmeli)
    #   en_US-joe-medium (CC0)
    python scripts/guide_audio.py <ses-klasörü>
Metin frontend/src/guide.json içindeki "speech" alanlarıdır; ekranda "text" görünür.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend" / "public" / "sounds"


def synth(text, model, target, scale):
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "a.wav"
        subprocess.run(["piper", "-m", str(model), "-f", str(wav), "--length-scale", str(scale),
                        "--sentence-silence", "0.35"], input=text.encode(), check=True, capture_output=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "48k",
                        "-af", "loudnorm=I=-16:TP=-1.5", str(target)], check=True)


def main(voices):
    voices = Path(voices)
    OUT.mkdir(parents=True, exist_ok=True)
    steps = json.loads((ROOT / "frontend" / "src" / "guide.json").read_text(encoding="utf-8"))
    for index, step in enumerate(steps):
        synth(step["speech"], voices / "tr_TR-dfki-medium.onnx", OUT / f"rehber-{index}.mp3", 1.05)
    synth("Signal detected.", voices / "en_US-joe-medium.onnx", OUT / "signal-detected.mp3", 1.12)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "voices")
