import { RefreshCw, Activity, ArrowUpRight } from 'lucide-react';
import { api, Config, Provider, Source, kindNames, stamp } from '../types';
import { Badge } from '../components';

export function SourcesPage({
  config,
  setConfig,
  notify,
  fail,
  testing,
  testSource,
  sourceTests,
}: {
  config: Config | null;
  setConfig: (c: Config) => void;
  notify: (m: string) => void;
  fail: (e: unknown) => void;
  testing: string;
  testSource: (id: string) => Promise<void>;
  sourceTests: Record<string, Source>;
}) {
  const providers = config?.providers || [];
  const groups: [string, string, Provider[]][] = [
    [
      'Hazır kaynaklar',
      'Hesap veya anahtar gerektirmez, ücretsizdir. İlk açılışta tehdit listeleri arka planda indirilir.',
      providers.filter((p) => !p.requires_key),
    ],
    [
      'Anahtar gerektiren kaynaklar',
      'Ücretsiz hesap açıp anahtarını sunucuya tanımlarsan kullanılır. Anahtar tarayıcıya gönderilmez.',
      providers.filter((p) => p.requires_key),
    ],
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Kaynaklar</h1>
          <p>Her gösterge seçtiğin kaynaklara sorulur. Her kaynak kendi ifadesini verir.</p>
        </div>
        <button
          onClick={() =>
            api<Config>('/config')
              .then(setConfig)
              .then(() => notify('Yapılandırma yenilendi.'))
              .catch(fail)
          }
        >
          <RefreshCw size={15} /> Yenile
        </button>
      </div>
      {groups.map(([title, note, items]) =>
        items.length ? (
          <section className="source-group" key={title}>
            <div className="section-head">
              <h2>{title}</h2>
              <p className="muted">{note}</p>
            </div>
            <div className="source-list">
              {items.map((p) => (
                <article className="configuration-card" key={p.id}>
                  <div className="cfg-main">
                    <div className="cfg-title">
                      <h3>{p.name}</h3>
                      <span className={'badge ' + (p.configured ? 'good' : 'warn')}>
                        {!p.requires_key
                          ? 'Hazır'
                          : p.configured
                            ? 'Yapılandırılmış'
                            : 'Anahtar gerekli'}
                      </span>
                    </div>
                    <p className="cfg-category">{p.category}</p>
                    <p>{p.description}</p>
                    <p className="type-list">
                      {p.types.map((t) => kindNames[t] || t).join(', ')}
                      {p.homepage && (
                        <a href={p.homepage} target="_blank" rel="noopener noreferrer">
                          Kaynağın sitesi <ArrowUpRight size={12} />
                        </a>
                      )}
                    </p>
                    {p.env && (
                      <div className="key-instructions">
                        <p>
                          Sunucuda <code>{p.env}</code> ortam değişkenini veya proje kökündeki{' '}
                          <code>secrets.toml</code> dosyasını tanımla, sonra Yenile'ye bas.
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="cfg-test">
                    <button
                      className="secondary"
                      disabled={!!testing}
                      onClick={() => void testSource(p.id)}
                    >
                      <Activity size={15} />
                      {testing === p.id ? 'Test ediliyor…' : 'Kaynağı test et'}
                    </button>
                    {sourceTests[p.id] ? (
                      <div className="test-result">
                        <Badge status={sourceTests[p.id].status} />
                        <p>
                          {sourceTests[p.id].cached
                            ? 'Önbellek kullanıldı; canlı bağlantı doğrulanmadı.'
                            : sourceTests[p.id].status === 'ok'
                              ? 'Bu testte veri alındı.'
                              : sourceTests[p.id].message}
                        </p>
                        <small className="muted">{stamp(sourceTests[p.id].retrieved_at)}</small>
                      </div>
                    ) : (
                      <small className="muted">
                        Örnek bir gösterge sorgular. Geçmişe kaydedilmez.
                      </small>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null,
      )}
    </>
  );
}
