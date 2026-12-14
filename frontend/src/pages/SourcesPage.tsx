import { Activity, RefreshCw, Check, Info } from 'lucide-react';
import { api, Config, Source, stamp } from '../types';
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
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">VERİNİN ARKASINDAKİ KAYNAKLAR</span>
          <h1>İstihbarat kaynakları</h1>
          <p>Kaynak kapsamını ve yapılandırmayı yönet. Bağlantıyı ayrı doğrula.</p>
        </div>
        <button
          onClick={() =>
            api<Config>('/config')
              .then(setConfig)
              .then(() => notify('Yapılandırma yenilendi.'))
              .catch(fail)
          }
        >
          <RefreshCw size={16} /> Yenile
        </button>
      </div>
      <div className="source-grid">
        {config?.providers.map((p) => (
          <section className="panel configuration-card" key={p.id}>
            <div className="source-top">
              <span className={'provider-icon ' + p.id}>{p.name[0]}</span>
              <h2>{p.name}</h2>
            </div>
            <span className={'badge ' + (p.configured ? 'good' : 'warn')}>
              {p.configured ? <Check size={13} /> : <Info size={13} />}{' '}
              {p.configured ? 'Yapılandırılmış' : 'Anahtar gerekli'}
            </span>
            <p>
              {p.id === 'internetdb'
                ? 'Portlar, host adları ve pasif ağ görünürlüğü.'
                : p.id === 'virustotal'
                  ? 'IP, domain ve dosya hash’leri için mevcut analiz raporları.'
                  : 'IP adreslerine ilişkin kötüye kullanım raporları.'}
            </p>
            <div className="type-list">
              {p.types.map((t) => (
                <span className="type-badge" key={t}>
                  {t.toUpperCase()}
                </span>
              ))}
            </div>
            {p.env && (
              <div className="key-instructions">
                <small>Sunucu ortam değişkeni</small>
                <code>{p.env}</code>
                <p>
                  Anahtarı sunucunun ortamında veya proje kökündeki secrets.toml dosyasında tanımlayın.
                  Anahtar tarayıcıya gönderilmez.
                </p>
              </div>
            )}
            <button
              className="secondary full"
              disabled={!!testing}
              onClick={() => void testSource(p.id)}
            >
              <Activity size={16} />
              {testing === p.id ? 'Test ediliyor…' : 'Kaynağı test et'}
            </button>
            <small className="muted">
              1.1.1.1 sorgusu; önbellek yoksa kotayı kullanır. Geçmişe kaydedilmez.
            </small>
            {sourceTests[p.id] && (
              <div className="test-result">
                <Badge status={sourceTests[p.id].status} />
                <p>
                  {sourceTests[p.id].cached
                    ? 'Önbellek kullanıldı; canlı bağlantı doğrulanmadı.'
                    : sourceTests[p.id].status === 'ok'
                      ? 'Bu testte veri alındı.'
                      : sourceTests[p.id].message}
                </p>
                <small>{stamp(sourceTests[p.id].retrieved_at)}</small>
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="notice">
        <Info size={17} />
        <p>
          Yapılandırılmış olmak sağlıklı bağlantı anlamına gelmez. Kaynakların hesap kotası ve
          kullanım koşulları geçerlidir.
        </p>
      </div>
    </>
  );
}
