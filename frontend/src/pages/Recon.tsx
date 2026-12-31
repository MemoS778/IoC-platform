import { useMemo, useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { Analysis, Source, toneOf } from '../types';
import { WorldMap } from '../WorldMap';
import { number } from '../intel';

// Kaynak yanıtları serbest yapılı JSON'dur; alanlar kullanılırken tek tek denetlenir.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;
type Row = { name: string; ips: string[]; sources: string[]; state: 'live' | 'no_a' | 'unchecked' };
type Pulse = {
  id: string | null;
  name: string;
  modified?: string;
  created?: string;
  author?: string;
  tags?: string[];
  adversary?: string | null;
  tlp?: string;
};
type Scan = {
  id: string | null;
  time?: string;
  url?: string;
  domain?: string;
  ip?: string;
  country?: string;
  server?: string;
  title?: string;
  status?: number;
};

const get = (sources: Source[], id: string) =>
  sources.find((s) => s.provider === id && s.status === 'ok')?.data as Data | undefined;

const stateLabel = { live: 'Çözümleniyor', no_a: 'A kaydı yok', unchecked: 'Denetlenmedi' };

function csv(rows: Row[]) {
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    'alt_alan_adi,ip,durum,kaynak',
    ...rows.map((r) =>
      [r.name, r.ips.join(' '), stateLabel[r.state], r.sources.join(' ')].map(quote).join(','),
    ),
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'alt-alan-adlari.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function Pivot({ value, onInvestigate }: { value: string; onInvestigate: (v: string) => void }) {
  return (
    <button className="pick" onClick={() => onInvestigate(value)} title={`${value} araştır`}>
      {value}
    </button>
  );
}

function SubdomainTable({
  data,
  onInvestigate,
}: {
  data: Data; // eslint-disable-line @typescript-eslint/no-explicit-any
  onInvestigate: (v: string) => void;
}) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState<'all' | 'live' | 'dead'>('all'),
    [limit, setLimit] = useState(50);
  const rows = (data.subdomains || []) as Row[];
  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === 'all' || (filter === 'live' ? r.ips.length > 0 : r.ips.length === 0)) &&
          (!query ||
            r.name.includes(query.toLowerCase()) ||
            r.ips.some((ip) => ip.includes(query))),
      ),
    [rows, query, filter],
  );
  const sharedIps = useMemo(() => {
    const counts: Record<string, number> = {};
    rows.forEach((r) => r.ips.forEach((ip) => (counts[ip] = (counts[ip] || 0) + 1)));
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [rows]);
  return (
    <section className="recon-block wide" id="sec-alt" aria-labelledby="subdomain-title">
      <header className="recon-head">
        <div>
          <h3 id="subdomain-title">Saldırı yüzeyi</h3>
          <p>
            {number.format(data.total || 0)} alt alan adı · {number.format(data.live || 0)}{' '}
            çözümleniyor · {number.format((data.unique_ips || []).length)} benzersiz IP
          </p>
        </div>
        <div className="recon-sources">
          {(data.sources || []).map(
            (s: { name: string; ok: boolean; count: number; message?: string }) => (
              <span key={s.name} className={s.ok ? 'src ok' : 'src fail'} title={s.message}>
                {s.name} {s.ok ? number.format(s.count) : '✕'}
              </span>
            ),
          )}
        </div>
      </header>
      {sharedIps.length > 0 && sharedIps[0][1] > 1 && (
        <p className="recon-note">
          En çok paylaşılan adresler:{' '}
          {sharedIps.map(([ip, n]) => (
            <span key={ip} className="shared">
              <Pivot value={ip} onInvestigate={onInvestigate} /> {n} ad
            </span>
          ))}
        </p>
      )}
      <div className="recon-tools">
        <label className="filter-search">
          <Search size={15} aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ad veya IP ara"
            aria-label="Alt alan adlarında ara"
          />
        </label>
        <div className="segmented" role="group" aria-label="Çözümleme filtresi">
          {(
            [
              ['all', 'Tümü'],
              ['live', 'Çözümlenen'],
              ['dead', 'Çözümlenmeyen'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={() => csv(rows)}>
          <Download size={15} /> CSV
        </button>
      </div>
      <div className="table-scroll">
        <table className="recon-table">
          <thead>
            <tr>
              <th scope="col">Alt alan adı</th>
              <th scope="col">IP adresleri</th>
              <th scope="col">Durum</th>
              <th scope="col">Kaynak</th>
            </tr>
          </thead>
          <tbody>
            {visible.slice(0, limit).map((r) => (
              <tr key={r.name}>
                <td>
                  <Pivot value={r.name} onInvestigate={onInvestigate} />
                </td>
                <td className="ips">
                  {r.ips.slice(0, 3).map((ip) => (
                    <Pivot key={ip} value={ip} onInvestigate={onInvestigate} />
                  ))}
                  {r.ips.length > 3 && <span className="muted">+{r.ips.length - 3}</span>}
                </td>
                <td className={'state ' + r.state}>{stateLabel[r.state]}</td>
                <td className="muted">{r.sources.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="recon-foot">
        {visible.length > limit ? (
          <button className="text-btn" onClick={() => setLimit((l) => l + 100)}>
            {number.format(visible.length - limit)} satır daha göster
          </button>
        ) : (
          <span>{number.format(visible.length)} satır</span>
        )}
        <span>
          Bir ada veya IP'ye tıklamak onu yeni araştırma olarak açar.
          {data.resolve_limit_hit ? ' İlk 150 çözümlenmemiş ad DNS ile denendi.' : ''}
        </span>
      </p>
    </section>
  );
}

function CertificateTimeline({ certs }: { certs: Data }) {
  const years = Object.entries((certs.by_year || {}) as Record<string, number>);
  const max = Math.max(1, ...years.map(([, n]) => n));
  return (
    <section className="recon-block" id="sec-sertifika" aria-labelledby="cert-title">
      <header className="recon-head">
        <div>
          <h3 id="cert-title">Sertifika geçmişi</h3>
          <p>
            Certificate Transparency · {number.format(certs.total || 0)} sertifika ·{' '}
            {certs.first_seen || '—'} → {certs.last_seen || '—'}
          </p>
        </div>
      </header>
      <div className="bars" role="list">
        {years.map(([year, n]) => (
          <div key={year} className="bar" role="listitem" title={`${year}: ${n} sertifika`}>
            <span style={{ height: `${Math.max(3, (n / max) * 100)}%` }} />
            <small>{year.slice(2)}</small>
          </div>
        ))}
      </div>
      {(certs.issuers || []).length > 0 && (
        <dl className="kv">
          {(certs.issuers as [string, number][]).map(([issuer, n]) => (
            <div key={issuer}>
              <dt>{issuer}</dt>
              <dd>{number.format(n)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Footprint({ data }: { data: Data }) {
  const email = data.email || {};
  const policy = (value: string | null, good: string[]) =>
    value ? (good.includes(value) ? 'good' : 'weak') : 'missing';
  return (
    <section className="recon-block" id="sec-ayak" aria-labelledby="fp-title">
      <header className="recon-head">
        <div>
          <h3 id="fp-title">Ayak izi ve e-posta güvenliği</h3>
          <p>Tranco · Wayback Machine · DNS</p>
        </div>
      </header>
      <dl className="kv">
        <div>
          <dt>Tranco popülerlik sırası</dt>
          <dd>
            {data.tranco?.rank
              ? `#${number.format(data.tranco.rank)} · ${data.tranco.date}`
              : 'İlk 1 milyonda değil'}
          </dd>
        </div>
        <div>
          <dt>Web arşivinde ilk görülme</dt>
          <dd>{data.wayback?.first || 'Arşiv kaydı yok'}</dd>
        </div>
        <div>
          <dt>Son arşiv</dt>
          <dd>{data.wayback?.last || '—'}</dd>
        </div>
        <div>
          <dt>SPF</dt>
          <dd className={'posture ' + policy(email.spf_all, ['-all', '~all'])}>
            {email.spf ? email.spf_all || 'tanımlı' : 'Tanımlı değil'}
          </dd>
        </div>
        <div>
          <dt>DMARC politikası</dt>
          <dd className={'posture ' + policy(email.dmarc_policy, ['reject', 'quarantine'])}>
            {email.dmarc_policy || (email.dmarc ? 'tanımlı' : 'Tanımlı değil')}
          </dd>
        </div>
        <div>
          <dt>DNSSEC</dt>
          <dd className={'posture ' + (data.dnssec ? 'good' : 'missing')}>
            {data.dnssec ? 'Doğrulandı' : 'Yok'}
          </dd>
        </div>
      </dl>
      {email.spf && <pre className="record">{email.spf}</pre>}
      {email.dmarc && <pre className="record">{email.dmarc}</pre>}
    </section>
  );
}

function Network({
  ripe,
  dshield,
  internetdb,
}: {
  ripe?: Data; // eslint-disable-line @typescript-eslint/no-explicit-any
  dshield?: Data; // eslint-disable-line @typescript-eslint/no-explicit-any
  internetdb?: Data; // eslint-disable-line @typescript-eslint/no-explicit-any
}) {
  const geo = ripe?.geo;
  return (
    <section className="recon-block wide network" id="sec-ag" aria-labelledby="net-title">
      <header className="recon-head">
        <div>
          <h3 id="net-title">Ağ ve konum</h3>
          <p>RIPEstat · SANS ISC · InternetDB</p>
        </div>
      </header>
      <div className="network-grid">
        {geo && typeof geo.lat === 'number' ? (
          <WorldMap
            lat={geo.lat}
            lon={geo.lon}
            label={[geo.city, geo.country].filter(Boolean).join(', ')}
          />
        ) : (
          <p className="muted">Konum bilgisi yok.</p>
        )}
        <dl className="kv">
          {(ripe?.asns || []).map((a: { asn: number; holder: string }) => (
            <div key={a.asn}>
              <dt>Otonom sistem</dt>
              <dd>
                AS{a.asn} · {a.holder}
              </dd>
            </div>
          ))}
          {ripe?.prefix && (
            <div>
              <dt>BGP prefix</dt>
              <dd>
                {ripe.prefix} {ripe.announced === false ? '(duyurulmuyor)' : ''}
              </dd>
            </div>
          )}
          {ripe?.registry && (
            <div>
              <dt>Kayıt otoritesi</dt>
              <dd>{ripe.registry}</dd>
            </div>
          )}
          {(ripe?.abuse_contacts || []).length > 0 && (
            <div>
              <dt>Abuse iletişimi</dt>
              <dd>{ripe!.abuse_contacts.join(', ')}</dd>
            </div>
          )}
          {geo && (
            <div>
              <dt>Konum</dt>
              <dd>{[geo.city, geo.country].filter(Boolean).join(', ')}</dd>
            </div>
          )}
          {dshield?.cloud && (
            <div>
              <dt>Bulut sağlayıcı</dt>
              <dd>{dshield.cloud}</dd>
            </div>
          )}
          {internetdb?.ports?.length > 0 && (
            <div>
              <dt>Açık portlar (Shodan)</dt>
              <dd>{internetdb!.ports.join(', ')}</dd>
            </div>
          )}
          {dshield && (
            <div>
              <dt>DShield sensör raporu</dt>
              <dd>
                {dshield.reports
                  ? `${number.format(dshield.reports)} · ${dshield.first} → ${dshield.last}`
                  : 'Yok'}
              </dd>
            </div>
          )}
          {(dshield?.threatfeeds || []).map((f: { name: string; first: string; last: string }) => (
            <div key={f.name}>
              <dt>Liste geçmişi · {f.name}</dt>
              <dd>
                {f.first} → {f.last}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Pulses({ data, kind }: { data: Data; kind: string }) {
  const pulses = (data.pulses || []) as Pulse[];
  return (
    <section className="recon-block wide" id="sec-rapor" aria-labelledby="otx-title">
      <header className="recon-head">
        <div>
          <h3 id="otx-title">İstihbarat raporları</h3>
          <p>
            AlienVault OTX · {number.format(data.pulse_count || 0)} raporda geçiyor
            {data.validation?.length ? ` · beyaz liste: ${data.validation[0]}` : ''}
          </p>
        </div>
      </header>
      {(data.malware_families?.length > 0 || data.adversaries?.length > 0) && (
        <p className="chips">
          {(data.adversaries || []).map((a: string) => (
            <span key={a} className="chip actor">
              Aktör: {a}
            </span>
          ))}
          {(data.malware_families || []).map((f: string) => (
            <span key={f} className="chip family">
              {f}
            </span>
          ))}
          {(data.tags || []).slice(0, 8).map(([t]: [string, number]) => (
            <span key={t} className="chip">
              {t}
            </span>
          ))}
        </p>
      )}
      {pulses.length > 0 ? (
        <div className="table-scroll">
          <table className="recon-table">
            <thead>
              <tr>
                <th scope="col">Güncelleme</th>
                <th scope="col">Rapor</th>
                <th scope="col">Yazar</th>
              </tr>
            </thead>
            <tbody>
              {pulses.map((p, i) => (
                <tr key={p.id || i}>
                  <td className="nowrap">{(p.modified || p.created || '').slice(0, 10)}</td>
                  <td>
                    {p.id ? (
                      <a
                        href={`https://otx.alienvault.com/pulse/${p.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {p.name} <ExternalLink size={12} />
                      </a>
                    ) : (
                      p.name
                    )}
                  </td>
                  <td className="muted">{p.author || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">
          {kind === 'hash' ? 'Bu dosya' : 'Bu gösterge'} hiçbir OTX raporunda geçmiyor; bu güvenli
          olduğu anlamına gelmez.
        </p>
      )}
    </section>
  );
}

function HostedDomains({
  data,
  onInvestigate,
}: {
  data: Data; // eslint-disable-line @typescript-eslint/no-explicit-any
  onInvestigate: (v: string) => void;
}) {
  return (
    <section className="recon-block" id="sec-barinan" aria-labelledby="rev-title">
      <header className="recon-head">
        <div>
          <h3 id="rev-title">Bu IP'de barınan alan adları</h3>
          <p>HackerTarget ters IP · {number.format(data.total || 0)} alan adı</p>
        </div>
      </header>
      <ul className="host-list">
        {(data.domains || []).slice(0, 40).map((d: string) => (
          <li key={d}>
            <Pivot value={d} onInvestigate={onInvestigate} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Scans({ data }: { data: Data }) {
  const scans = (data.scans || []) as Scan[];
  return (
    <section className="recon-block wide" id="sec-tarama" aria-labelledby="scan-title">
      <header className="recon-head">
        <div>
          <h3 id="scan-title">Geçmiş sayfa taramaları</h3>
          <p>urlscan.io · {number.format(data.total || scans.length)} herkese açık tarama</p>
        </div>
      </header>
      <div className="scans">
        {scans.slice(0, 8).map((s, i) => (
          <figure key={s.id || i} className="scan">
            {s.id ? (
              <a href={`https://urlscan.io/result/${s.id}/`} target="_blank" rel="noreferrer">
                <img
                  src={`/api/screenshots/${s.id}`}
                  alt={`${s.domain || 'Sayfa'} ekran görüntüsü`}
                  loading="lazy"
                />
              </a>
            ) : (
              <div className="scan-ph">Görüntü yok</div>
            )}
            <figcaption>
              <b>{s.domain}</b>
              <span>
                {(s.time || '').slice(0, 10)} · {s.ip || '—'} · {s.country || '—'}
              </span>
              {s.title && <span className="muted">{s.title}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function FileIdentity({ data }: { data: Data }) {
  const rows: [string, string | null][] = [
    ['Dosya adı', data.file_name],
    ['Boyut', data.file_size ? `${number.format(Number(data.file_size))} bayt` : null],
    ['Tür', data.mimetype],
    ['Bilinen zararlı', data.known_malicious],
    ['MD5', data.md5],
    ['SHA1', data.sha1],
    ['SHA256', data.sha256],
  ];
  return (
    <section className="recon-block" id="sec-dosya" aria-labelledby="file-title">
      <header className="recon-head">
        <div>
          <h3 id="file-title">Dosya kimliği</h3>
          <p>CIRCL hashlookup</p>
        </div>
      </header>
      <dl className="kv">
        {rows
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={label.length < 7 ? 'mono break' : ''}>{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

export function hasRecon(record: Analysis) {
  const ids = ['subdomains', 'footprint', 'otx', 'ripestat', 'reverseip', 'urlscan', 'hashlookup'];
  return record.report.sources.some((s) => ids.includes(s.provider) && s.status === 'ok');
}

export type Section = { id: string; label: string; count?: number; tone: string };

/** Dosyanın sol menüsü için keşif bölümleri: Recon ile aynı koşullar, aynı sıra. */
export function reconSections(record: Analysis): Section[] {
  const sources = record.report.sources;
  const tone = (id: string) => {
    const s = sources.find((x) => x.provider === id);
    return s ? toneOf(s) : 'silent';
  };
  const subdomains = get(sources, 'subdomains'),
    otx = get(sources, 'otx'),
    reverse = get(sources, 'reverseip'),
    scans = get(sources, 'urlscan');
  const out: Section[] = [];
  if (get(sources, 'ripestat') || get(sources, 'dshield'))
    out.push({
      id: 'sec-ag',
      label: 'Ağ ve konum',
      tone: tone('dshield') === 'finding' ? 'finding' : 'clean',
    });
  if (subdomains)
    out.push({
      id: 'sec-alt',
      label: 'Alt alan adları',
      count: subdomains.total,
      tone: tone('subdomains'),
    });
  if (subdomains?.certificates?.total > 0)
    out.push({
      id: 'sec-sertifika',
      label: 'Sertifika geçmişi',
      count: subdomains!.certificates.total,
      tone: 'clean',
    });
  if (get(sources, 'footprint'))
    out.push({ id: 'sec-ayak', label: 'Ayak izi ve e-posta', tone: tone('footprint') });
  if (get(sources, 'hashlookup'))
    out.push({ id: 'sec-dosya', label: 'Dosya kimliği', tone: tone('hashlookup') });
  if (otx)
    out.push({
      id: 'sec-rapor',
      label: 'İstihbarat raporları',
      count: otx.pulse_count || 0,
      tone: tone('otx'),
    });
  if (reverse)
    out.push({
      id: 'sec-barinan',
      label: 'Barınan alan adları',
      count: reverse.total || 0,
      tone: tone('reverseip'),
    });
  if (scans && scans.scans?.length > 0)
    out.push({
      id: 'sec-tarama',
      label: 'Sayfa taramaları',
      count: scans.total || scans.scans.length,
      tone: 'clean',
    });
  return out;
}

export function Recon({
  record,
  onInvestigate,
}: {
  record: Analysis;
  onInvestigate: (value: string) => void;
}) {
  const sources = record.report.sources;
  const subdomains = get(sources, 'subdomains'),
    footprint = get(sources, 'footprint'),
    otx = get(sources, 'otx'),
    ripe = get(sources, 'ripestat'),
    dshield = get(sources, 'dshield'),
    internetdb = get(sources, 'internetdb'),
    reverse = get(sources, 'reverseip'),
    scans = get(sources, 'urlscan'),
    file = get(sources, 'hashlookup');
  return (
    <div className="recon">
      {(ripe || dshield) && <Network ripe={ripe} dshield={dshield} internetdb={internetdb} />}
      {subdomains && <SubdomainTable data={subdomains} onInvestigate={onInvestigate} />}
      {subdomains?.certificates?.total > 0 && (
        <CertificateTimeline certs={subdomains!.certificates} />
      )}
      {footprint && <Footprint data={footprint} />}
      {file && <FileIdentity data={file} />}
      {otx && <Pulses data={otx} kind={record.kind} />}
      {reverse && <HostedDomains data={reverse} onInvestigate={onInvestigate} />}
      {scans && scans.scans?.length > 0 && <Scans data={scans} />}
    </div>
  );
}
