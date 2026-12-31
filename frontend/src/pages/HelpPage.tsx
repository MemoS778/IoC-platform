/** Nasıl kullanılır: gerçek ekranlarla hazırlanmış sesli tanıtım videosu. */
export function HelpPage({ onStart }: { onStart: () => void }) {
  return (
    <section className="guide">
      <header className="guide-head">
        <h1>Nasıl kullanılır</h1>
        <p className="muted">
          1 dakika 40 saniyede IoC Platform: gerçek göstergeler, gerçek kaynak yanıtları.
        </p>
      </header>
      <video
        className="guide-video"
        controls
        preload="metadata"
        poster="/video/ioc-platform-tanitim.jpg"
        src="/video/ioc-platform-tanitim.mp4"
      >
        <track kind="captions" srcLang="tr" label="Türkçe" src="/video/ioc-platform-tanitim.vtt" />
      </video>
      <div className="guide-foot">
        <button className="primary" onClick={onStart}>
          İlk soruşturmayı başlat
        </button>
      </div>
    </section>
  );
}
