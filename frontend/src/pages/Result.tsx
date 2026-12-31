import { useState, useEffect, useMemo, FormEvent } from 'react';
import { ArrowLeft, RefreshCw, Download, Check, Printer, ExternalLink, Code } from 'lucide-react';
import {
  api,
  Analysis,
  Config,
  kindNames,
  providerNames,
  stamp,
  statusNames,
  toneNames,
  toneOf,
} from '../types';
import { Badge, CopyButton, EvidenceStrip, SourceCard } from '../components';
import { Timeline, timelineEvents } from '../Investigation';
import { Graph } from '../Graph';
import { Recon, hasRecon, reconSections, Section } from './Recon';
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

type Fact = { label: string; value?: string | null; note?: string | null };

/** Künye bandı: göstergenin türüne göre en çok sorulan sekiz bilgi; yalnızca kaynakta olanlar. */
function facts(record: Analysis): Fact[] {
  const data = (id: string) =>
    record.report.sources.find((s) => s.provider === id && s.status === 'ok')?.data as
      Data | undefined;
  const ripe = data('ripestat'),
    rdap = data('rdap'),
    fp = data('footprint'),
    subs = data('subdomains'),
    otx = data('otx'),
    idb = data('internetdb'),
    dshield = data('dshield'),
    file = data('hashlookup');
  const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
  const years = (v: unknown) => {
    const d = day(v);
    if (!d) return null;
    const n = new Date(record.created_at).getUTCFullYear() - Number(d.slice(0, 4));
    return n > 0 ? `${n} yıllık kayıt` : 'bu yıl kaydedildi';
  };
  let out: Fact[] = [];
  if (record.kind === 'ip') {
    const asn = ripe?.asns?.[0];
    out = [
      { label: 'Ağ sahibi', value: rdap?.organization || asn?.holder, note: 'RDAP' },
      { label: 'Otonom sistem', value: asn ? `AS${asn.asn}` : null, note: asn?.holder },
      { label: 'BGP prefix', value: ripe?.prefix, note: 'RIPEstat' },
      {
        label: 'Konum',
        value: [ripe?.geo?.city, ripe?.geo?.country].filter(Boolean).join(', ') || null,
        note: 'GeoLite tahmini',
      },
      { label: 'Abuse iletişimi', value: ripe?.abuse_contacts?.[0] },
      { label: 'Ağ bloğu kaydı', value: day(rdap?.registered), note: years(rdap?.registered) },
      {
        label: 'Açık port',
        value: idb?.ports?.length ? idb.ports.join(', ') : idb ? 'Bildirilmedi' : null,
        note: idb?.cpes?.[0]?.replace(/^cpe:\/[aoh]:/, ''),
      },
      {
        label: 'Barındırma',
        value: dshield?.cloud ? `Bulut · ${dshield.cloud}` : idb?.tags?.join(', ') || null,
        note: 'SANS ISC · InternetDB',
      },
    ];
  } else if (record.kind === 'domain') {
    out = [
      { label: 'Kayıt kuruluşu', value: rdap?.registrar, note: 'RDAP' },
      { label: 'Kayıt tarihi', value: day(rdap?.registered), note: years(rdap?.registered) },
      { label: 'Kayıt bitişi', value: day(rdap?.expires) },
      {
        label: 'Tranco sırası',
        value: fp?.tranco?.rank ? `#${number.format(fp.tranco.rank)}` : fp ? 'Listede yok' : null,
        note: fp?.tranco?.date,
      },
      { label: 'Web arşivinde ilk kayıt', value: fp?.wayback?.first, note: 'Wayback Machine' },
      {
        label: 'Alt alan adı',
        value: subs?.total != null ? number.format(subs.total) : null,
        note: subs ? `${number.format(subs.live || 0)} çözümleniyor` : null,
      },
      {
        label: 'Benzersiz IP',
        value: subs?.unique_ips ? number.format(subs.unique_ips.length) : null,
        note: 'alt alanların çözümü',
      },
      {
        label: 'DMARC',
        value: fp ? fp.email?.dmarc_policy || 'Yok' : null,
        note: fp ? `SPF ${fp.email?.spf_all || 'yok'} · DNSSEC ${fp.dnssec ? 'var' : 'yok'}` : null,
      },
    ];
  } else {
    out = [
      { label: 'Dosya adı', value: file?.file_name, note: 'CIRCL hashlookup' },
      {
        label: 'Boyut',
        value: file?.file_size ? `${number.format(Number(file.file_size))} bayt` : null,
        note: file?.mimetype,
      },
      { label: 'Bilinen zararlı', value: file?.known_malicious, note: 'CIRCL' },
      { label: 'MD5', value: file?.md5 },
      { label: 'SHA1', value: file?.sha1 },
    ];
  }
  if (otx)
    out.push({
      label: 'OTX raporu',
      value: number.format(otx.pulse_count || 0),
      note: 'AlienVault OTX',
    });
  return out.filter((f) => f.value);
}

const toneDot: Record<string, string> = {
  finding: 'f',
  context: 'c',
  clean: 'k',
  silent: 's',
  unreachable: 's',
  pending: 's',
};

export function Result({
  record,
  config,
  notify,
  onNew,
  onRun,
  download,
  onSave,
  onInvestigate,
}: {
  record: Analysis;
  config: Config | null;
  notify: (s: string) => void;
  onNew: () => void;
  onRun: (p?: string[]) => void;
  download: (f: string) => void;
  onSave: (r: Analysis) => void;
  onInvestigate: (value: string) => void;
}) {
  // Yazdırma: tarayıcının "PDF olarak kaydet" özelliği; ham veri ve grafik baskıya girmez.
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
  const [raw, setRaw] = useState(false);
  const [notes, setNotes] = useState(record.notes),
    [tags, setTags] = useState(record.tags),
    [state, setState] = useState(record.state),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setNotes(record.notes);
    setTags(record.tags);
    setState(record.state);
    setRaw(false);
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
  const tally = (['finding', 'context', 'clean', 'silent', 'unreachable'] as const)
    .map((tone) => ({ tone, n: strip.filter((s) => s.tone === tone).length }))
    .filter((x) => x.n);
  const identity = profile(record);
  const band = facts(record);
  const events = useMemo(() => timelineEvents(record), [record]);
  const recon = hasRecon(record) ? reconSections(record) : [];
  const hasGraph = record.relationships.nodes.length > 1;
  const lead = findings
    ? `${findings} kaynak bulgu bildirdi`
    : sources.some((s) => s.status === 'ok')
      ? 'Hiçbir kaynak bulgu bildirmedi'
      : 'Kaynaklardan veri alınamadı';

  const sections: Section[] = [
    { id: 'sec-ozet', label: 'Özet', tone: findings ? 'finding' : 'clean' },
    ...(events.length > 1
      ? [{ id: 'sec-zaman', label: 'Zaman çizelgesi', count: events.length, tone: 'accent' }]
      : []),
    ...recon,
    ...(hasGraph
      ? [
          {
            id: 'sec-iliski',
            label: 'İlişkiler',
            count: record.relationships.nodes.length - 1,
            tone: 'accent',
          },
        ]
      : []),
    { id: 'sec-kanit', label: 'Kaynak kanıtı', count: sources.length, tone: 'silent' },
    { id: 'sec-not', label: 'Analist değerlendirmesi', tone: 'silent' },
    { id: 'sec-ham', label: 'Ham veri', tone: 'silent' },
  ];
  const [active, setActive] = useState('sec-ozet');
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set(e.target.id, e.isIntersecting));
        const first = sections.find((s) => seen.get(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: '-15% 0px -60% 0px' },
    );
    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
    // Bölüm listesi kayıtla değişir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id, sections.length]);

  return (
    <div className={'dossier' + (printing ? ' printing' : '')}>
      <aside className="dossier-rail">
        <button className="text-btn back" onClick={onNew}>
          <ArrowLeft size={15} /> Yeni araştırma
        </button>
        <div className="case-id">Soruşturma {record.id.slice(0, 8)}</div>
        <div className="case-val">{record.indicator}</div>
        <EvidenceStrip items={strip} mini />
        <nav aria-label="Dosya bölümleri">
          <ol>
            {sections.map((s) => (
              <li key={s.id}>
                <a
                  href={'#' + s.id}
                  className={active === s.id ? 'on' : ''}
                  onClick={(e) => {
                    e.preventDefault();
                    setActive(s.id);
                    document
                      .getElementById(s.id)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <span className={'dot ' + (toneDot[s.tone] || 'a')} aria-hidden />
                  {s.label}
                  {s.count != null && <em>{number.format(s.count)}</em>}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="rail-actions">
          <button className="primary" onClick={() => setPrinting(true)}>
            <Printer size={15} /> PDF rapor
          </button>
          <button onClick={() => download('stix')} title="MISP, OpenCTI gibi platformlara aktarım">
            <Download size={15} /> STIX 2.1
          </button>
          <button onClick={() => download('json')}>
            <Download size={15} /> JSON indir
          </button>
          <button onClick={() => onRun()}>
            <RefreshCw size={15} /> Yeniden analiz
          </button>
        </div>
      </aside>

      <div className="dossier-main">
        {record.report.demo && (
          <div className="notice demo">DEMO · Kurgusal bulgular · Canlı sorgu değil</div>
        )}
        {printing && (
          <p className="print-only print-meta">
            IoC Platform analiz raporu · soruşturma {record.id.slice(0, 8)} ·{' '}
            {stamp(record.created_at)} · Pasif kaynaklardan derlenmiştir; birleşik risk puanı
            içermez.
          </p>
        )}
        <section id="sec-ozet" className="dossier-sec">
          <div className="dossier-head">
            <div className="result-header">
              <p className="result-kind">
                {kindNames[record.kind] || record.kind} · sorgulandı {stamp(record.created_at)}
                {record.report.indicator.original_input !== record.indicator && (
                  <span>
                    {' '}
                    · girdi: <code>{record.report.indicator.original_input}</code>
                  </span>
                )}
              </p>
              <div className="result-indicator">
                <h1 className={record.indicator.length > 40 ? 'long' : undefined}>
                  {record.indicator}
                </h1>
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
                <span className="muted">Kayıt {record.id.slice(0, 8)}</span>
              </div>
            </div>
            <div className={'verdict ' + (findings ? 'has-finding' : 'no-finding')}>
              <strong>{lead}</strong>
              <p>{record.summary.headline}</p>
              {record.summary.differences.map((d) => (
                <p className="summary-diff" key={d}>
                  {d}
                </p>
              ))}
              <EvidenceStrip items={strip} mini />
              <div className="legend">
                {tally.map((x) => (
                  <span key={x.tone}>
                    <span className={'dot ' + toneDot[x.tone]} aria-hidden />
                    {x.n} {toneNames[x.tone].toLocaleLowerCase('tr')}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {band.length > 0 && (
            <dl className="facts">
              {band.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>
                    {f.value}
                    {f.note && <small>{f.note}</small>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="summary-next">
            <strong>Sonraki adım:</strong> {record.summary.actions[0]}{' '}
            <span className="muted">
              Platform birleşik risk puanı üretmez. Kayıt bulunmaması güvenli olduğu anlamına
              gelmez.
            </span>
          </p>
        </section>

        {events.length > 1 && (
          <section id="sec-zaman" className="dossier-sec">
            <Timeline events={events} />
          </section>
        )}

        {recon.length > 0 && <Recon record={record} onInvestigate={onInvestigate} />}

        {hasGraph && !printing && (
          <section id="sec-iliski" className="dossier-sec">
            <div className="sec-head">
              <h2>İlişkiler</h2>
              <p>
                Kaynakların bildirdiği bağlantılar · düğüme tıkla, kanıtı gör, yeni soruşturma aç
              </p>
            </div>
            <Graph key={record.id} data={record.relationships} onInvestigate={onInvestigate} />
          </section>
        )}

        <section id="sec-kanit" className="dossier-sec">
          <div className="sec-head">
            <h2>Kaynak kanıtı</h2>
            <p>{sources.length} kaynak · her satır kaynağın kendi sayfasına bağlanır</p>
          </div>
          <div className="table-scroll">
            <table className="evidence-table">
              <thead>
                <tr>
                  <th scope="col">Kaynak</th>
                  <th scope="col">Sonuç</th>
                  <th scope="col">Kaynağın söylediği</th>
                  <th scope="col">Veri tarihi</th>
                  <th scope="col">
                    <span className="sr-only">Bağlantı</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s) => {
                  const tone = toneOf(s);
                  return (
                    <tr key={s.provider}>
                      <td>{providerNames[s.provider] || s.provider}</td>
                      <td>
                        <span className={'tag ' + toneDot[tone]}>
                          {s.status === 'ok' || s.status === 'not_found'
                            ? toneNames[tone]
                            : statusNames[s.status] || s.status}
                        </span>
                      </td>
                      <td>{s.finding || s.message || '—'}</td>
                      <td className="m">{stamp(s.source_updated_at || s.retrieved_at)}</td>
                      <td>
                        {s.report_url && (
                          <a
                            href={s.report_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Kaynakta aç"
                          >
                            <ExternalLink size={14} />
                            <span className="sr-only">
                              {providerNames[s.provider]} kaynağında aç
                            </span>
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 className="sub-head">Kaynak ayrıntıları</h3>
          <div className="testimonies grid">
            {sources.map((s) => (
              <SourceCard
                key={s.provider}
                provider={s.provider}
                source={s}
                retry={() => onRun([s.provider])}
              />
            ))}
          </div>
        </section>

        <section id="sec-not" className="dossier-sec">
          <form className="review-form" onSubmit={save}>
            <h2>Analist değerlendirmesi</h2>
            <p className="muted">Bu bilgisayarda saklanır, dışa aktarılan raporlara eklenir.</p>
            <div className="review-grid">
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
            </div>
            <label>
              Analist notu
              <textarea
                value={notes}
                maxLength={10000}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ne gördün, neyi doğruladın, sırada ne var?"
                rows={4}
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
        </section>

        <section id="sec-ham" className="dossier-sec raw-panel">
          <div className="sec-head">
            <h2>Ham veri</h2>
            <p>JSON tüm kaynak yanıtlarını içerir; CSV sorgu ve inceleme özetidir.</p>
          </div>
          <div className="raw-actions">
            <button aria-expanded={raw} onClick={() => setRaw((v) => !v)}>
              <Code size={15} /> Ham Veri
            </button>
            <button onClick={() => download('csv')}>
              <Download size={15} /> CSV özeti
            </button>
          </div>
          {raw && <pre>{JSON.stringify(record.report, null, 2)}</pre>}
        </section>
      </div>
    </div>
  );
}
