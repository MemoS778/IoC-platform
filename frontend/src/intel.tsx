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
    <div className="classbar">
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

/** Başlangıç ekranı: her satır gerçek bir kaynaktan, kaynağı ve zamanıyla. */
export function IntelPanel({
  intel,
  onPick,
}: {
  intel: IntelSnapshot | null;
  onPick: (indicator: string) => void;
}) {
  const total = intel?.lists.reduce((sum, l) => sum + (l.entries || 0), 0) || 0;
  const attackers = intel?.top_attackers || [];
  const phishing = intel?.recent_phishing || [];
  return (
    <aside className="intel" aria-label="Tehdit görünümü">
      <section className="intel-block">
        <header>
          <h2>Bugün en çok saldıran IP'ler</h2>
          <a href="https://isc.sans.edu/" target="_blank" rel="noreferrer">
            SANS ISC DShield{intel?.top_attackers_date ? ` · ${intel.top_attackers_date}` : ''}
          </a>
        </header>
        {attackers.length ? (
          <table className="intel-table">
            <thead>
              <tr>
                <th scope="col">IP adresi</th>
                <th scope="col" className="num">
                  Sensör raporu
                </th>
              </tr>
            </thead>
            <tbody>
              {attackers.slice(0, 8).map((a) => (
                <tr key={a.ip}>
                  <td>
                    <button className="pick" onClick={() => onPick(a.ip)} title="Bu IP'yi araştır">
                      {a.ip}
                    </button>
                  </td>
                  <td className="num">{number.format(a.reports)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="intel-empty">{intel ? 'SANS ISC verisi alınıyor…' : 'Yükleniyor…'}</p>
        )}
      </section>

      {phishing.length > 0 && (
        <section className="intel-block">
          <header>
            <h2>Son görülen oltalama adresleri</h2>
            <a href="https://openphish.com/" target="_blank" rel="noreferrer">
              OpenPhish
            </a>
          </header>
          <ul className="intel-hosts">
            {phishing.slice(0, 6).map((p) => (
              <li key={p.host}>
                <button className="pick" onClick={() => onPick(p.host)} title={p.url || p.host}>
                  {p.host}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="intel-block">
        <header>
          <h2>Yerel tehdit listeleri</h2>
          <span>{intel ? `${number.format(total)} kayıt` : ''}</span>
        </header>
        <table className="intel-table">
          <thead>
            <tr>
              <th scope="col">Liste</th>
              <th scope="col" className="num">
                Kayıt
              </th>
              <th scope="col" className="num">
                İndirildi (UTC)
              </th>
            </tr>
          </thead>
          <tbody>
            {(intel?.lists || []).map((l) => (
              <tr key={l.key} className={'state-' + l.state} title={l.category}>
                <td className="feed-name">{l.name}</td>
                <td className="num">
                  {l.entries === null ? stateNames[l.state] : number.format(l.entries)}
                </td>
                <td className="num muted">{l.entries === null ? '' : utcShort(l.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </aside>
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
        <time>{time(started)}</time> Hedef <code>{indicator}</code> · {providers.length} kaynak
        sırayla sorgulanıyor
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
