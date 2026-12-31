import { useEffect, useRef, useState } from 'react';
import { Source, providerNames, toneNames, toneOf } from './types';

export type FeedState = 'ready' | 'stale' | 'loading' | 'failed';
export type IntelSnapshot = {
  lists: {
    key: string;
    name: string;
    category: string;
    types: string[];
    state: FeedState;
    entries: number | null;
    updated_at: string | null;
  }[];
  recent_phishing?: { host: string; url?: string | null }[];
  top_attackers?: { ip: string; reports: number; targets: number }[];
  top_attackers_date?: string | null;
};

export const number = new Intl.NumberFormat('tr-TR');
const stateNames: Record<FeedState, string> = {
  ready: 'Güncel',
  stale: 'Yenileniyor',
  loading: 'İndiriliyor',
  failed: 'Ulaşılamadı',
};
const pad = (n: number) => String(n).padStart(2, '0');

/** "31.12 01:30" biçiminde mutlak UTC zamanı. */
export function utcShort(value: string | null | undefined) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Sayfanın en üstündeki paylaşım ve durum şeridi. TLP:CLEAR, raporların paylaşım düzeyidir. */
export function ClassificationBar({ intel }: { intel: IntelSnapshot | null }) {
  const now = useClock();
  const ready = intel?.lists.filter((l) => l.state === 'ready' || l.state === 'stale').length;
  const clock = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
  const day = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  return (
    <div className="classbar inline">
      <span className="tlp" title="Traffic Light Protocol: raporlar kısıtlamasız paylaşılabilir">
        TLP:CLEAR
      </span>
      <span className="classbar-text">Pasif kaynaklar · hedefe doğrudan bağlantı yok</span>
      {intel && (
        <span className="classbar-feeds">
          {ready}/{intel.lists.length} tehdit listesi yüklü
        </span>
      )}
      <time className="classbar-clock" dateTime={now.toISOString()}>
        {day} <b>{clock}</b> UTC
      </time>
    </div>
  );
}

/** Durum masasının üst şeridi: dört sayı, her biri kaynağı ve zamanıyla. */
export function DeskStats({
  intel,
  investigations,
  flagged,
  sources,
}: {
  intel: IntelSnapshot | null;
  investigations: number;
  flagged: number;
  sources: [number, number];
}) {
  const total = intel?.lists.reduce((sum, l) => sum + (l.entries || 0), 0) || 0;
  const ready = intel?.lists.filter((l) => l.state === 'ready' || l.state === 'stale').length || 0;
  const latest = intel?.lists
    .map((l) => l.updated_at || '')
    .sort()
    .at(-1);
  const top = intel?.top_attackers?.[0];
  return (
    <dl className="desk-stats">
      <div>
        <dt>Yerel tehdit kaydı</dt>
        <dd>{intel ? number.format(total) : '…'}</dd>
        <small>
          {ready}/{intel?.lists.length || 0} liste · son indirme {latest ? utcShort(latest) : '—'}
        </small>
      </div>
      <div>
        <dt>Günün en aktif saldırganı</dt>
        <dd className="mono">{top ? top.ip : '…'}</dd>
        <small>{top ? `${number.format(top.reports)} sensör raporu · SANS ISC` : 'SANS ISC'}</small>
      </div>
      <div>
        <dt>Soruşturma</dt>
        <dd>{number.format(investigations)}</dd>
        <small>{flagged} tanesinde bulgu · bu bilgisayarda</small>
      </div>
      <div>
        <dt>Hazır kaynak</dt>
        <dd>
          {sources[0]}
          <span>/{sources[1]}</span>
        </dd>
        <small>anahtarsız ve ücretsiz · pasif</small>
      </div>
    </dl>
  );
}

/** SANS ISC DShield: o gün sensörlere en çok saldıran IP'ler, rapor sayısına göre çubukla. */
export function AttackersPanel({
  intel,
  onPick,
}: {
  intel: IntelSnapshot | null;
  onPick: (indicator: string) => void;
}) {
  const attackers = (intel?.top_attackers || []).slice(0, 10);
  const max = Math.max(1, ...attackers.map((a) => a.reports));
  return (
    <section className="desk-panel" aria-label="Tehdit görünümü">
      <header>
        <h2>Bugün en çok saldıran IP'ler</h2>
        <a href="https://isc.sans.edu/" target="_blank" rel="noreferrer">
          SANS ISC DShield{intel?.top_attackers_date ? ` · ${intel.top_attackers_date}` : ''}
        </a>
      </header>
      {attackers.length ? (
        <ol className="bar-list">
          {attackers.map((a, i) => (
            <li key={a.ip}>
              <span className="rank">{i + 1}</span>
              <button className="pick" onClick={() => onPick(a.ip)} title="Bu IP'yi araştır">
                {a.ip}
              </button>
              <span className="bar-track" aria-hidden>
                <span className="bar-fill hot" style={{ width: `${(a.reports / max) * 100}%` }} />
              </span>
              <span className="num">{number.format(a.reports)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="intel-empty">{intel ? 'SANS ISC verisi alınıyor…' : 'Yükleniyor…'}</p>
      )}
      <p className="desk-foot">
        Sayı: o gün DShield sensörlerine gelen rapor. Bir IP'ye tıkla, araştır.
      </p>
    </section>
  );
}

/** İndirilen tehdit listeleri: kayıt sayısı (logaritmik çubuk) ve indirme zamanı. */
export function FeedsPanel({ intel }: { intel: IntelSnapshot | null }) {
  const lists = intel?.lists || [];
  const max = Math.log10(Math.max(10, ...lists.map((l) => l.entries || 0)));
  return (
    <section className="desk-panel">
      <header>
        <h2>Yerel tehdit listeleri</h2>
        <span>saatte bir yenilenir</span>
      </header>
      <ol className="bar-list feeds">
        {lists.map((l) => (
          <li key={l.key} className={'state-' + l.state} title={l.category}>
            <span className="feed-name">{l.name}</span>
            <span className="bar-track" aria-hidden>
              <span
                className="bar-fill"
                style={{ width: `${l.entries ? (Math.log10(l.entries + 1) / max) * 100 : 0}%` }}
              />
            </span>
            <span className="num">
              {l.entries === null ? stateNames[l.state] : number.format(l.entries)}
            </span>
            <span className="num muted when">
              {l.entries === null ? '' : utcShort(l.updated_at)}
            </span>
          </li>
        ))}
      </ol>
      <p className="desk-foot">Çubuk uzunluğu logaritmiktir. Zamanlar UTC.</p>
    </section>
  );
}

/** OpenPhish: listede en son görülen oltalama alan adları. */
export function PhishingPanel({
  intel,
  onPick,
}: {
  intel: IntelSnapshot | null;
  onPick: (indicator: string) => void;
}) {
  const phishing = intel?.recent_phishing || [];
  return (
    <section className="desk-panel">
      <header>
        <h2>Son görülen oltalama adresleri</h2>
        <a href="https://openphish.com/" target="_blank" rel="noreferrer">
          OpenPhish
        </a>
      </header>
      {phishing.length ? (
        <ul className="intel-hosts">
          {phishing.slice(0, 8).map((p) => (
            <li key={p.host}>
              <button className="pick" onClick={() => onPick(p.host)} title={p.url || p.host}>
                {p.host}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="intel-empty">{intel ? 'OpenPhish listesi indiriliyor…' : 'Yükleniyor…'}</p>
      )}
    </section>
  );
}

/** Sorgu sürerken kaynak kaynak akan, zaman damgalı günlük. */
export function OpLog({
  indicator,
  providers,
  progress,
}: {
  indicator: string;
  providers: string[];
  progress: Source[];
}) {
  const [started] = useState(() => new Date());
  const arrived = useRef<Record<string, Date>>({});
  const time = (d: Date) => d.toISOString().slice(11, 19);
  for (const s of progress) arrived.current[s.provider] ??= new Date();
  const waiting = providers.filter((p) => !progress.some((s) => s.provider === p));
  return (
    <ol className="oplog" aria-live="polite">
      <li>
        <time>{time(started)}</time> Hedef <code>{indicator}</code> · {providers.length} kaynağa
        paralel sorgu
      </li>
      {progress.map((s) => (
        <li key={s.provider} className={'tone-' + toneOf(s)}>
          <time>{time(arrived.current[s.provider])}</time>
          {providerNames[s.provider] || s.provider}: {toneNames[toneOf(s)].toLowerCase()}
          {s.finding ? ` · ${s.finding}` : ''}
        </li>
      ))}
      {waiting.length > 0 && (
        <li className="waiting">
          Bekleniyor: {waiting.map((p) => providerNames[p] || p).join(', ')}
        </li>
      )}
    </ol>
  );
}
