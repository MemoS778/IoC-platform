import { useState, useEffect, FormEvent } from 'react';
import {
  LayoutDashboard,
  ChevronLeft,
  ArrowRight,
  ArrowUpRight,
  Shield,
  Layers,
  Clock,
  RefreshCw,
  Download,
  Network,
  FileJson,
  Check,
  Info,
} from 'lucide-react';
import { api, Analysis, Config, stamp } from '../types';
import { Badge, CopyButton, SourceCard } from '../components';
import { Graph } from '../Graph';

export function Result({
  record,
  tab,
  setTab,
  config,
  notify,
  onNew,
  onRun,
  download,
  onSave,
}: {
  record: Analysis;
  tab: string;
  setTab: (s: string) => void;
  config: Config | null;
  notify: (s: string) => void;
  onNew: () => void;
  onRun: (p?: string[]) => void;
  download: (f: string) => void;
  onSave: (r: Analysis) => void;
}) {
  const [notes, setNotes] = useState(record.notes),
    [tags, setTags] = useState(record.tags),
    [state, setState] = useState(record.state),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setNotes(record.notes);
    setTags(record.tags);
    setState(record.state);
  }, [record.id]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      onSave(
        await api<Analysis>('/analyses/' + record.id + '/review', {
          method: 'PUT',
          body: JSON.stringify({ state, notes, tags }),
        }),
      );
      notify('İnceleme notları kaydedildi.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const sources = record.report.sources;
  const available = sources.filter((s) => s.status === 'ok').length;
  const hasGraph = record.relationships.edges.length > 0;
  const vt = sources.find((s) => s.provider === 'virustotal' && s.status === 'ok');
  const stats = vt?.data.stats as Record<string, number> | undefined;
  return (
    <div className="result-enter">
      <div className="result-breadcrumb">
        <button className="text-btn muted" onClick={onNew}>
          <ChevronLeft size={15} /> Yeni araştırma
        </button>
        <span className="muted small">Analiz / {record.id.slice(0, 8)}</span>
      </div>
      {record.report.demo && (
        <div className="notice">DEMO · Kurgusal bulgular · Canlı sorgu değil</div>
      )}
      <div className="result-header">
        <div>
          <div className="eyebrow">
            GÖSTERGE RAPORU <span className="type-badge">{record.kind.toUpperCase()}</span>
          </div>
          <div className="result-indicator">
            <h1>{record.indicator}</h1>
            <CopyButton value={record.indicator} notify={notify} />
          </div>
          <div className="result-meta">
            <Badge status={record.report.status} />
            <span>
              <Clock size={14} />
              {stamp(record.created_at)}
            </span>
          </div>
        </div>
        <div className="result-actions">
          <button onClick={() => onRun()}>
            <RefreshCw size={16} /> Yeniden analiz
          </button>
          <button onClick={() => download('stix')} title="STIX 2.1 paketi (MISP, OpenCTI vb.)">
            <Download size={16} /> STIX 2.1
          </button>
          <button className="primary" onClick={() => download('json')}>
            <Download size={16} /> JSON indir
          </button>
        </div>
      </div>
      <div className="result-tabs" role="tablist" aria-label="Analiz bölümleri">
        {[
          { label: 'Genel Bakış', icon: LayoutDashboard },
          { label: 'Kaynak Bulguları', icon: Layers },
          { label: 'İlişkiler', icon: Network },
          { label: 'Ham Veri', icon: FileJson },
        ].map(({ label, icon: Icon }) => (
          <button
            key={label}
            role="tab"
            id={'tab-' + label}
            aria-selected={tab === label}
            aria-controls="result-panel"
            tabIndex={tab === label ? 0 : -1}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
              e.preventDefault();
              const tabs = Array.from(
                e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                  '[role="tab"]:not(:disabled)',
                ),
              );
              const i = tabs.indexOf(e.currentTarget);
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? tabs.length - 1
                    : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
              tabs[next].focus();
              tabs[next].click();
            }}
            disabled={label === 'İlişkiler' && !hasGraph}
            onClick={() => setTab(label)}
          >
            <Icon size={16} />
            {label}
            {label === 'İlişkiler' && (
              <span className="count">{record.relationships.edges.length}</span>
            )}
          </button>
        ))}
      </div>
      {!hasGraph && (
        <p className="muted small relation-note">
          İlişkiler: kaynaklar bu analiz için ilişki verisi bildirmedi.
        </p>
      )}
      <div
        role="tabpanel"
        id="result-panel"
        aria-labelledby={'tab-' + tab}
        key={tab}
        className="tab-content"
      >
        {tab === 'Genel Bakış' && (
          <>
            <div className="result-grid">
              <section
                className={'panel verdict-panel ' + (record.summary.risk ? 'has-signal' : '')}
              >
                <div className="eyebrow">
                  <Shield size={15} /> BULGU ÖZETİ
                </div>
                <h2>
                  {record.summary.risk
                    ? 'İncelenmesi gereken kaynak bulguları var'
                    : available
                      ? 'Kaynak verileri incelemeye hazır'
                      : 'Değerlendirme için veri yetersiz'}
                </h2>
                <p>{record.summary.headline}</p>
                <div className="verdict-foot">
                  <span>
                    {available}/{sources.length} kaynaktan veri
                  </span>
                  <span>Birleşik risk / güven puanı yok</span>
                </div>
              </section>
              <section className="panel next-step">
                <span className="eyebrow">
                  <ArrowUpRight size={15} /> SONRAKİ ADIM
                </span>
                <h3>Kanıtı bağlamıyla doğrula.</h3>
                <p>{record.summary.actions[0]}</p>
                <small>Yerel kayıt kontrolü analist tarafından yapılır.</small>
              </section>
            </div>
            {record.summary.differences.map((d) => (
              <div className="notice" key={d}>
                <Info size={18} />
                {d}
              </div>
            ))}
            <div className="section-head">
              <div>
                <h2>Kaynak kapsamı</h2>
                <p>Sorgu zamanı, kaynağın veriyi güncellediği zaman değildir.</p>
              </div>
              <button className="text-btn" onClick={() => setTab('Kaynak Bulguları')}>
                Ayrıntıları incele <ArrowRight size={15} />
              </button>
            </div>
            <div className="source-grid">
              {sources.map((s) => (
                <SourceCard
                  key={s.provider}
                  provider={s.provider}
                  source={s}
                  retry={() => onRun([s.provider])}
                />
              ))}
            </div>
            <div className="review-grid">
              <section className="panel evidence-panel">
                <h2>Değerlendirme bağlamı</h2>
                <p>{record.summary.coverage}</p>
                {stats ? (
                  <div className="detection-bars">
                    {Object.entries(stats).map(([key, value]) => (
                      <div key={key}>
                        <span>
                          {(
                            {
                              malicious: 'Zararlı',
                              suspicious: 'Şüpheli',
                              harmless: 'Zararsız sınıflaması',
                              undetected: 'Tespit yok',
                            } as Record<string, string>
                          )[key] || key}
                        </span>
                        <div>
                          <i
                            className={key}
                            style={{
                              width: `${Math.max(0, (value / Math.max(1, ...Object.values(stats))) * 100)}%`,
                            }}
                          />
                        </div>
                        <b>{value}</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">
                    Karşılaştırılabilir tespit istatistiği bildirilmedi. Eksik değerler sıfır kabul
                    edilmez.
                  </p>
                )}
                <p className="small muted">
                  Tespit yokluğu güvenlik kanıtı değildir. Portlar ve host adları yalnızca ağ
                  bağlamıdır.
                </p>
                {record.report.indicator.original_input !== record.indicator && (
                  <>
                    <h4>Özgün girdi</h4>
                    <code className="break">{record.report.indicator.original_input}</code>
                  </>
                )}
              </section>
              <form className="panel review-form" onSubmit={save}>
                <div className="section-head">
                  <h2>Analist değerlendirmesi</h2>
                  <span className="badge neutral">Yerel kayıt</span>
                </div>
                <label>
                  İnceleme durumu
                  <select value={state} onChange={(e) => setState(e.target.value)}>
                    {config?.states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Etiketler
                  <input
                    value={tags}
                    maxLength={300}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="olay-2026-01, inceleme"
                  />
                </label>
                <label>
                  Analist notu
                  <textarea
                    value={notes}
                    maxLength={10000}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Bulgular, bağlam ve sonraki adım…"
                    rows={3}
                  />
                </label>
                <small className="muted">Tamamlandı, güvenli hükmü değil inceleme durumudur.</small>
                {error && (
                  <p role="alert" className="field-error">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={saving}>
                  {saving ? 'Kaydediliyor…' : 'Değerlendirmeyi kaydet'}
                  <Check size={15} />
                </button>
              </form>
            </div>
          </>
        )}
        {tab === 'Kaynak Bulguları' && (
          <div className="technical-sources">
            {sources.map((s) => (
              <section className="panel" key={s.provider}>
                <SourceCard provider={s.provider} source={s} retry={() => onRun([s.provider])} />
                {s.status === 'ok' && (
                  <details>
                    <summary>Teknik alanları göster</summary>
                    <dl className="technical-fields">
                      {Object.entries(s.data)
                        .filter(([, v]) => v !== null)
                        .map(([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>
                              <pre>
                                {typeof value === 'object'
                                  ? JSON.stringify(value, null, 2)
                                  : String(value)}
                              </pre>
                            </dd>
                          </div>
                        ))}
                    </dl>
                  </details>
                )}
              </section>
            ))}
          </div>
        )}
        {tab === 'İlişkiler' && hasGraph && <Graph key={record.id} data={record.relationships} />}
        {tab === 'Ham Veri' && (
          <section className="panel raw-panel">
            <div className="section-head">
              <div>
                <h2>Rapor verisi</h2>
                <p>JSON tam kaynak bulgularını içerir; CSV sorgu ve inceleme özetidir.</p>
              </div>
              <button onClick={() => download('csv')}>
                <Download size={16} />
                CSV özeti
              </button>
            </div>
            <pre>{JSON.stringify(record.report, null, 2)}</pre>
          </section>
        )}
      </div>
    </div>
  );
}
