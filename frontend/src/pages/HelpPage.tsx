import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import guide from '../guide.json';

/** Nasıl kullanılır: dokuz adım, her biri önceden üretilmiş Türkçe seslendirmeyle. */
export function HelpPage({ onStart }: { onStart: () => void }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [current, setCurrent] = useState<number | null>(null),
    [tour, setTour] = useState(false),
    [playing, setPlaying] = useState(false);

  useEffect(() => () => audio.current?.pause(), []);

  function play(index: number, continuous: boolean) {
    audio.current?.pause();
    if (index >= guide.length) {
      setCurrent(null);
      setTour(false);
      setPlaying(false);
      return;
    }
    const clip = new Audio(`/sounds/rehber-${index}.mp3`);
    audio.current = clip;
    setCurrent(index);
    setTour(continuous);
    setPlaying(true);
    document
      .getElementById('rehber-' + index)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    clip.onended = () => {
      if (continuous) play(index + 1, true);
      else setPlaying(false);
    };
    clip.play().catch(() => setPlaying(false));
  }

  function toggleTour() {
    if (playing && tour) {
      audio.current?.pause();
      setPlaying(false);
    } else if (!playing && tour && current !== null && audio.current) {
      void audio.current.play();
      setPlaying(true);
    } else play(0, true);
  }

  return (
    <section className="guide page-inner">
      <header className="guide-head">
        <div>
          <h1>Nasıl kullanılır</h1>
          <p className="muted">
            Dokuz adımda IoC Platform. Tanıtımı baştan sona dinleyebilir ya da tek bir adımı
            açabilirsin.
          </p>
        </div>
        <button className="primary guide-play" onClick={toggleTour}>
          {playing && tour ? <Pause size={17} /> : <Play size={17} />}
          {playing && tour ? 'Duraklat' : tour && current !== null ? 'Devam et' : 'Tanıtımı dinle'}
        </button>
      </header>
      {current !== null && (
        <div className="guide-progress" aria-hidden>
          {guide.map((_, i) => (
            <span key={i} className={i < current ? 'done' : i === current ? 'now' : ''} />
          ))}
        </div>
      )}
      <ol className="guide-steps">
        {guide.map((step, i) => (
          <li
            key={step.title}
            id={'rehber-' + i}
            className={current === i ? 'now' : undefined}
            aria-current={current === i ? 'step' : undefined}
          >
            <span className="guide-num">{i + 1}</span>
            <div>
              <h2>{step.title}</h2>
              <p>{step.text}</p>
            </div>
            <button
              className="icon-btn"
              aria-label={`${step.title}: sesli anlatımı dinle`}
              title="Bu adımı dinle"
              onClick={() => play(i, false)}
            >
              <Volume2 size={17} />
            </button>
          </li>
        ))}
      </ol>
      <div className="guide-foot">
        <button className="primary" onClick={onStart}>
          İlk soruşturmayı başlat
        </button>
        <small className="muted">
          Seslendirme Piper ile çevrimdışı üretildi; Türkçe ses: DFKI (CC BY-NC-SA 4.0).
        </small>
      </div>
    </section>
  );
}
