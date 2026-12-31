import { useMemo, useState } from 'react';
import { Analysis, providerNames } from './types';
import { Graph } from './Graph';
import { WorldMap } from './WorldMap';

// Kaynak verisi serbest biçimlidir; burada yalnızca bilinen alanlar okunur.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;
export type TimelineEvent = {
  date: string;
  label: string;
  provider: string;
  tone: 'finding' | 'context' | 'neutral' | 'now';
};

const day = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

/** Kaynakların bildirdiği tarihleri tek eksende toplar. Tarih uydurulmaz; yalnızca kaynakta olanlar. */
export function timelineEvents(record: Analysis): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const add = (date: unknown, label: string, provider: string, tone: TimelineEvent['tone']) => {
    const d = day(date);
    if (d && !events.some((e) => e.date === d && e.label === label))
      events.push({ date: d, label, provider, tone });
  };
  const ip = record.kind.startsWith('ip');
  for (const s of record.report.sources) {
    const d = (s.data || {}) as Data;
    if (s.status !== 'ok') continue;
    if (s.provider === 'rdap') {
      add(d.registered, ip ? 'Ağ bloğu kaydedildi' : 'Alan adı kaydedildi', 'rdap', 'neutral');
      add(d.last_changed, 'Kayıt güncellendi', 'rdap', 'neutral');
      add(d.expires, 'Kayıt süresi doluyor', 'rdap', 'neutral');
    }
    if (s.provider === 'dshield') {
      if (d.reports) {
        add(d.first, 'İlk sensör saldırı raporu', 'dshield', 'finding');
        add(d.last, 'Son sensör saldırı raporu', 'dshield', 'finding');
      }
      for (const f of d.threatfeeds || []) {
        add(f.first, `${f.name} listesine girdi`, 'dshield', 'context');
        add(f.last, `${f.name} listesinde son görüldü`, 'dshield', 'context');
      }
    }
    if (s.provider === 'threatfeeds') {
      for (const m of d.matches || []) {
        const online = /son çevrimiçi (\d{4}-\d{2}-\d{2})/.exec(m.detail || '');
        if (online) add(online[1], `${m.category} olarak çevrimiçi`, 'threatfeeds', 'finding');
      }
    }
    if (s.provider === 'otx' && d.pulse_count) {
      const tone = s.tone === 'finding' ? 'finding' : 'context';
      const pulses: Data[] = d.pulses || [];
      const created = pulses
        .map((p) => day(p.created))
        .filter(Boolean)
        .sort();
      const modified = pulses
        .map((p) => day(p.modified))
        .filter(Boolean)
        .sort();
      if (created.length) add(created[0], 'İlk OTX istihbarat raporu', 'otx', tone);
      if (modified.length)
        add(modified[modified.length - 1], 'Son OTX rapor güncellemesi', 'otx', tone);
    }
    if (s.provider === 'footprint') {
      add(d.wayback?.first, 'Web arşivinde ilk kayıt', 'footprint', 'neutral');
      add(d.wayback?.last, 'Web arşivinde son kayıt', 'footprint', 'neutral');
    }
    if (s.provider === 'subdomains') {
      add(d.certificates?.first_seen, 'İlk TLS sertifikası', 'subdomains', 'neutral');
      add(d.certificates?.last_seen, 'Son TLS sertifikası', 'subdomains', 'neutral');
    }
    if (s.provider === 'urlscan') {
      const times = ((d.scans || []) as Data[])
        .map((x) => day(x.time))
        .filter(Boolean)
        .sort();
      if (times.length) add(times[0], 'İlk herkese açık tarama', 'urlscan', 'neutral');
      if (times.length > 1)
        add(times[times.length - 1], 'Son herkese açık tarama', 'urlscan', 'neutral');
    }
  }
  add(record.created_at, 'Bu sorgu', 'platform', 'now');
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

const time = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const LABEL = 168;

/** Eksen yarı zamana, yarı sıraya göre ölçeklenir: 13 yıllık boşluk da, aynı aydaki olaylar da okunur. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  const [active, setActive] = useState<number | null>(null);
  const layout = useMemo(() => {
    const n = events.length;
    const width = Math.max(760, n * 124);
    const pad = 28;
    const ts = events.map((e) => time(e.date));
    const min = ts[0],
      max = ts[n - 1];
    const span = Math.max(1, max - min);
    const at = (t: number) => {
      const u = (t - min) / span;
      let i = ts.findIndex((v) => v >= t);
      if (i < 0) i = n - 1;
      const prev = Math.max(0, i - 1);
      const frac = ts[i] === ts[prev] ? 0 : (t - ts[prev]) / (ts[i] - ts[prev]);
      const r = n > 1 ? (i === 0 ? 0 : (prev + frac) / (n - 1)) : 0.5;
      return pad + (0.4 * u + 0.6 * r) * (width - 2 * pad - LABEL * 0.6);
    };
    const lanes: number[] = [];
    const placed = events.map((e) => {
      const x = at(time(e.date));
      let lane = lanes.findIndex((end) => end < x);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = x + LABEL;
      return { ...e, x, lane };
    });
    const years: { year: number; x: number }[] = [];
    const first = new Date(min).getUTCFullYear(),
      last = new Date(max).getUTCFullYear();
    for (let y = first + 1; y <= last; y++) {
      const x = at(Date.UTC(y, 0, 1));
      if (!years.length || x - years[years.length - 1].x > 44) years.push({ year: y, x });
    }
    return { width, placed, years, height: 64 + Math.max(1, lanes.length) * 46 };
  }, [events]);
  if (events.length < 2) return null;
  return (
    <section className="timeline" aria-label="Zaman çizelgesi">
      <header>
        <h3>Zaman çizelgesi</h3>
        <p>
          {events.length} olay · {events[0].date} → {events[events.length - 1].date} · yalnızca
          kaynakların bildirdiği tarihler
        </p>
      </header>
      <div className="timeline-scroll">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width="100%"
          style={{ minWidth: Math.min(layout.width, events.length * 104) }}
          role="list"
        >
          <line className="axis" x1="12" x2={layout.width - 12} y1="30" y2="30" />
          {layout.years.map((y) => (
            <g key={y.year} className="year">
              <line x1={y.x} x2={y.x} y1="24" y2="36" />
              <text x={y.x} y="16" textAnchor="middle">
                {y.year}
              </text>
            </g>
          ))}
          {layout.placed.map((e, i) => {
            const y = 58 + e.lane * 46;
            return (
              <g
                key={i}
                role="listitem"
                className={'event tone-' + e.tone + (active === i ? ' active' : '')}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
              >
                <line className="stem" x1={e.x} x2={e.x} y1="30" y2={y - 12} />
                <circle cx={e.x} cy="30" r={e.tone === 'now' ? 6 : 5} />
                <text x={e.x + 6} y={y} className="date">
                  {e.date}
                </text>
                <text x={e.x + 6} y={y + 15} className="what">
                  {e.label.length > 26 ? e.label.slice(0, 25) + '…' : e.label}
                  <title>{e.label}</title>
                </text>
                <text x={e.x + 6} y={y + 28} className="who">
                  {providerNames[e.provider] ||
                    (e.provider === 'platform' ? 'IoC Platform' : e.provider)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

export function Investigation({
  record,
  onInvestigate,
}: {
  record: Analysis;
  onInvestigate: (value: string) => void;
}) {
  const events = useMemo(() => timelineEvents(record), [record]);
  const ripe = record.report.sources.find((s) => s.provider === 'ripestat' && s.status === 'ok');
  const geo = ((ripe?.data || {}) as Data).geo;
  const hasGraph = record.relationships.nodes.length > 1;
  if (!hasGraph && events.length < 2) return null;
  return (
    <div className="investigation">
      {hasGraph && (
        <Graph
          key={record.id}
          data={record.relationships}
          onInvestigate={onInvestigate}
          side={
            geo?.lat != null ? (
              <div className="rail-map">
                <h4>Konum</h4>
                <WorldMap
                  lat={geo.lat}
                  lon={geo.lon}
                  label={[geo.city, geo.country].filter(Boolean).join(', ')}
                />
                <small>RIPEstat · GeoLite tahmini</small>
              </div>
            ) : null
          }
        />
      )}
      <Timeline events={events} />
    </div>
  );
}
