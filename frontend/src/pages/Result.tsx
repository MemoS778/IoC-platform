import { useState, useEffect, FormEvent } from 'react';
import { ArrowLeft, RefreshCw, Download, Check, Printer } from 'lucide-react';
import { api, Analysis, Config, kindNames, stamp, toneOf } from '../types';
import { Badge, CopyButton, EvidenceStrip, SourceCard } from '../components';
import { Graph } from '../Graph';
import { Recon, hasRecon } from './Recon';
import { number } from '../intel';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Başlığın altındaki tek satırlık kimlik: kim, nerede, ne zamandan beri. */
function profile(record: Analysis): string[] {
  const data = (id: string) =>
    record.report.sources.find((s) => s.provider === id && s.status === 'ok')?.data as
      Data | undefined;
  const parts: (string | null | undefined)[] = [];
  const ripe = data('ripestat'),
    rdap = data('rdap'),
    fp = data('footprint'),
    subs = data('subdomains'),
    otx = data('otx'),
    file = data('hashlookup');
  if (record.kind === 'ip') {
    const asn = ripe?.asns?.[0];
    parts.push(asn ? `AS${asn.asn} ${asn.holder}` : rdap?.organization || rdap?.network_name);
    parts.push(ripe?.prefix || rdap?.range);
    parts.push([ripe?.geo?.city, ripe?.geo?.country || rdap?.country].filter(Boolean).join(', '));
    parts.push(ripe?.abuse_contacts?.[0]);
  } else if (record.kind === 'domain') {
    parts.push(rdap?.registrar);
    if (rdap?.registered) parts.push(`kayıt ${String(rdap.registered).slice(0, 10)}`);
    if (fp?.tranco?.rank) parts.push(`Tranco #${number.format(fp.tranco.rank)}`);
    if (fp?.wayback?.first) parts.push(`ilk arşiv ${fp.wayback.first}`);
    if (subs?.total) parts.push(`${number.format(subs.total)} alt alan adı`);
  } else {
    parts.push(file?.file_name);
    if (file?.file_size) parts.push(`${number.format(Number(file.file_size))} bayt`);
    if (file?.known_malicious) parts.push(`bilinen zararlı (${file.known_malicious})`);
  }
  if (otx?.pulse_count) parts.push(`OTX ${number.format(otx.pulse_count)} rapor`);
  return parts.filter((p): p is string => Boolean(p));
}

const TABS = ['Genel Bakış', 'Keşif', 'Kaynak Bulguları', 'İlişkiler', 'Ham Veri'] as const;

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
  onInvestigate,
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
  onInvestigate: (value: string) => void;
}) {
  // Yazdırma: bütün özet bölümleri tek sayfada açılır, tarayıcının "PDF olarak kaydet"i kullanılır.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 300);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);
  const show = (name: string) => printing || tab === name;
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
  const strip = sources.map((s) => ({ provider: s.provider, tone: toneOf(s) }));
  const findings = strip.filter((s) => s.tone === 'finding').length;
  const relationCount = record.relationships.edges.length;
  const hasGraph = relationCount > 0;
  const reconReady = hasRecon(record);
  const identity = profile(record);
  const lead = findings
    ? `${findings} kaynak bulgu bildirdi.`
    : sources.some((s) => s.status === 'ok')
      ? 'Hiçbir kaynak bulgu bildirmedi.'
      : 'Kaynaklardan veri alınamadı.';

  return (
    <div className="result">
      <div className="result-bar">
        <button className="text-btn" onClick={onNew}>
          <ArrowLeft size={15} /> Yeni araştırma
        </button>
        <span className="muted">Kayıt {record.id.slice(0, 8)}</span>
      </div>
      {record.report.demo && (
        <div className="notice demo">DEMO · Kurgusal bulgular · Canlı sorgu değil</div>
      )}
      <header className="result-header">
        <p className="result-kind">
          {kindNames[record.kind] || record.kind}
          {record.report.indicator.original_input !== record.indicator && (
            <span className="muted">
              {' '}
              girdi: <code>{record.report.indicator.original_input}</code>
            </span>
          )}
        </p>
        <div className="result-indicator">
          <h1>{record.indicator}</h1>
          <CopyButton value={record.indicator} notify={notify} />
        </div>
        {identity.length > 0 && (
          <p className="result-profile">
            {identity.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </p>
        )}
        <div className="result-meta">
          <Badge status={record.report.status} />
          <span className="muted">{stamp(record.created_at)}</span>
          <div className="result-actions">
            <button onClick={() => onRun()}>
              <RefreshCw size={15} /> Yeniden analiz
            </button>
            <button
              onClick={() => download('stix')}
              title="MISP, OpenCTI gibi platformlara aktarım"
            >
              <Download size={15} /> STIX 2.1
            </button>
            <button onClick={() => setPrinting(true)} title="Tarayıcıda PDF olarak kaydedilebilir">
              <Printer size={15} /> PDF rapor
            </button>
            <button className="primary" onClick={() => download('json')}>
              <Download size={15} /> JSON indir
            </button>
          </div>
        </div>
      </header>

      <section className="verdictless" aria-label="Kaynak ifadeleri özeti">
        <EvidenceStrip items={strip} />
        <div className="summary">
          <p className={'summary-lead ' + (findings ? 'has-finding' : '')}>{lead}</p>
          <p className="summary-text">{record.summary.headline}</p>
          {record.summary.differences.map((d) => (
            <p className="summary-diff" key={d}>
              {d}
            </p>
          ))}
          <p className="summary-next">
            <strong>Sonraki adım:</strong> {record.summary.actions[0]}
          </p>
          <p className="summary-note">
            Platform birleşik risk puanı üretmez. Kayıt bulunmaması güvenli olduğu anlamına gelmez.
          </p>
        </div>
      </section>

      <div className="result-tabs" role="tablist" aria-label="Analiz bölümleri">
        {TABS.map((label) => (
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
            disabled={(label === 'İlişkiler' && !hasGraph) || (label === 'Keşif' && !reconReady)}
            title={
              label === 'İlişkiler' && !hasGraph
                ? 'Kaynaklar ilişki bildirmedi'
                : label === 'Keşif' && !reconReady
                  ? 'Keşif kaynakları seçilmedi veya veri dönmedi'
                  : undefined
            }
            onClick={() => setTab(label)}
          >
            {label}
            {label === 'İlişkiler' && <span className="count">{relationCount}</span>}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="result-panel"
        aria-labelledby={'tab-' + tab}
        key={tab}
        className={printing ? 'tab-content printing' : 'tab-content'}
      >
        {printing && (
          <p className="print-only print-meta">
            IoC Platform analiz raporu · kayıt {record.id.slice(0, 8)} · {stamp(record.created_at)}{' '}
            · Pasif kaynaklardan derlenmiştir; birleşik risk puanı içermez.
          </p>
        )}
        {show('Genel Bakış') && (
          <div className="result-columns">
            <div className="testimonies">
              {sources.map((s) => (
                <SourceCard
                  key={s.provider}
                  provider={s.provider}
                  source={s}
                  retry={() => onRun([s.provider])}
                />
              ))}
            </div>
            <form className="review-form" onSubmit={save}>
              <h2>Analist değerlendirmesi</h2>
              <p className="muted">Bu bilgisayarda saklanır, dışa aktarılan raporlara eklenir.</p>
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
                  placeholder="olay-2026-01, oltalama"
                />
              </label>
              <label>
                Analist notu
                <textarea
                  value={notes}
                  maxLength={10000}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ne gördün, neyi doğruladın, sırada ne var?"
                  rows={5}
                />
              </label>
              <small className="muted">
                "Tamamlandı" bir inceleme durumudur, güvenli hükmü değildir.
              </small>
              {error && (
                <p role="alert" className="field-error">
                  {error}
                </p>
              )}
              <button className="primary" disabled={saving}>
                <Check size={15} />
                {saving ? 'Kaydediliyor…' : 'Değerlendirmeyi kaydet'}
              </button>
            </form>
          </div>
        )}
        {!printing && tab === 'Kaynak Bulguları' && (
          <div className="technical-sources">
            {sources.map((s) => (
              <section key={s.provider}>
                <SourceCard provider={s.provider} source={s} retry={() => onRun([s.provider])} />
                {s.status === 'ok' && (
                  <details>
                    <summary>Kaynağın döndürdüğü tüm alanlar</summary>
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
        {show('Keşif') && reconReady && <Recon record={record} onInvestigate={onInvestigate} />}
        {!printing && tab === 'İlişkiler' && hasGraph && (
          <Graph key={record.id} data={record.relationships} onInvestigate={onInvestigate} />
        )}
        {!printing && tab === 'Ham Veri' && (
          <section className="raw-panel">
            <div className="section-head">
              <p className="muted">
                JSON tüm kaynak yanıtlarını içerir; CSV sorgu ve inceleme özetidir.
              </p>
              <button onClick={() => download('csv')}>
                <Download size={15} /> CSV özeti
              </button>
            </div>
            <pre>{JSON.stringify(record.report, null, 2)}</pre>
          </section>
        )}
      </div>
    </div>
  );
}
