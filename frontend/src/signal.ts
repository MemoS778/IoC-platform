/**
 * "Signal detected" uyarısı: canlı sorguda bir kaynak bulgu bildirdiğinde bir kez çalar.
 * Ses dosyası yoktur: radar sinyali Web Audio ile üretilir, anons tarayıcının konuşma
 * sentezidir (ses yoksa yalnızca sinyal duyulur). Tercih yerelde saklanır.
 */
const KEY = 'ioc-signal';
let context: AudioContext | null = null;

export const signalEnabled = () => localStorage.getItem(KEY) !== 'off';
export const setSignalEnabled = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');

/** Tarayıcılar sesi yalnızca kullanıcı hareketinden sonra açar; sorgu düğmesinde çağrılır. */
export function primeSignal() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Ctx) return;
    context ??= new Ctx();
    if (context.state === 'suspended') void context.resume();
    window.speechSynthesis?.getVoices();
  } catch {
    context = null;
  }
}

function ping(
  ctx: AudioContext,
  at: number,
  from: number,
  to: number,
  length: number,
  level: number,
) {
  const osc = ctx.createOscillator(),
    gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** Önce paketle gelen ses kaydı; yoksa ya da çalınamazsa tarayıcının konuşma sentezi. */
function announce() {
  try {
    const clip = new Audio('/sounds/signal-detected.mp3');
    clip.volume = 0.9;
    clip.onerror = speak;
    clip.play().catch(speak);
  } catch {
    speak();
  }
}

function speak() {
  const speech = window.speechSynthesis;
  if (!speech || typeof SpeechSynthesisUtterance === 'undefined') return;
  const voices = speech.getVoices();
  const voice =
    voices.find(
      (v) => /en-(US|GB)/i.test(v.lang) && /google|natural|daniel|samantha/i.test(v.name),
    ) || voices.find((v) => /^en/i.test(v.lang));
  const line = new SpeechSynthesisUtterance('Signal detected');
  line.lang = 'en-US';
  if (voice) line.voice = voice;
  line.rate = 0.92;
  line.pitch = 0.75;
  line.volume = 1;
  speech.cancel();
  speech.speak(line);
}

export function playSignal() {
  if (!signalEnabled()) return;
  try {
    if (context) {
      const t = context.currentTime + 0.02;
      // İki kısa radar yankısı ve alçalan bir kilit sesi.
      ping(context, t, 1320, 1180, 0.16, 0.22);
      ping(context, t + 0.2, 1320, 1180, 0.16, 0.22);
      ping(context, t + 0.42, 660, 440, 0.38, 0.18);
    }
    setTimeout(announce, context ? 820 : 0);
  } catch {
    /* Ses çalınamazsa uyarı sessiz kalır; sorgu etkilenmez. */
  }
}
