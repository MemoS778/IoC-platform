import { Sun, Moon, Activity, Download } from 'lucide-react';

export function SettingsPage({
  theme,
  setTheme,
  compact,
  setCompact,
}: {
  theme: string;
  setTheme: (t: string) => void;
  compact: boolean;
  setCompact: (c: boolean) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Ayarlar</h1>
          <p>Görünüm tercihleri yalnızca bu tarayıcıda saklanır.</p>
        </div>
      </div>
      <section className="panel settings-panel">
        <div className="setting-row">
          <div>
            <h3>Görünüm</h3>
            <p>Koyu veya açık çalışma alanı.</p>
          </div>
          <div className="segmented">
            <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
              <Moon size={16} />
              Koyu
            </button>
            <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
              <Sun size={16} />
              Açık
            </button>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <h3>Kompakt tablolar</h3>
            <p>Daha fazla kaydı aynı alanda görüntüle.</p>
          </div>
          <input
            aria-label="Kompakt tablolar"
            type="checkbox"
            role="switch"
            checked={compact}
            onChange={(e) => setCompact(e.target.checked)}
          />
        </div>
        <div className="setting-row">
          <div>
            <h3>Hareket tercihi</h3>
            <p>İşletim sisteminizin azaltılmış hareket tercihi otomatik uygulanır.</p>
          </div>
          <Activity size={20} />
        </div>
        <div className="setting-row">
          <div>
            <h3>Veri saklama</h3>
            <p>
              Analizler bu bilgisayardaki SQLite arşivinde saklanır. Yedek, uygulama çalışırken
              tutarlı bir kopya olarak alınır; geri yüklemek için dosyayı{' '}
              <code>data/workspace.db</code> yerine koyun.
            </p>
          </div>
          <a className="button" href="/api/backup" download>
            <Download size={15} /> Yedeği indir
          </a>
        </div>
      </section>
    </>
  );
}
