import { useEffect, useRef, useState } from 'react';
import { Crosshair, Radio } from 'lucide-react';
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
  recent_c2: {
    ip: string;
    malware?: string | null;
    port?: number | null;
    country?: string | null;
    last_online?: string | null;
  }[];
};

const number = new Intl.NumberFormat('tr-TR');
const stateNames: Record<FeedState, string> = {
  ready: 'Güncel',
  stale: 'Yenileniyor',
  loading: 'İndiriliyor',
  failed: 'Ulaşılamadı',
};

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function ago(value: string | null) {
  if (!value) return '—';
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'az önce';
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} sa önce` : `${Math.round(hours / 24)} gün önce`;
}

/** Sayfanın en üstündeki paylaşım ve durum şeridi. TLP:CLEAR, raporların paylaşım düzeyidir. */
export function ClassificationBar({ intel }: { intel: IntelSnapshot | null }) {
  const now = useClock();
  const ready = intel?.lists.filter((l) => l.state === 'ready' || l.state === 'stale').length;
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
  const day = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  return (
    <div className="classbar">
      <span className="tlp" title="Traffic Light Protocol: raporlar kısıtlamasız paylaşılabilir">
        TLP:CLEAR
      </span>
      <span className="classbar-text">Yerel analiz istasyonu · yalnızca 127.0.0.1</span>
      {intel && (
        <span className="classbar-feeds">
          <i className={ready === intel.lists.length ? 'pulse' : 'pulse warn'} aria-hidden />
          {ready}/{intel.lists.length} tehdit listesi aktif
        </span>
      )}
      <time className="classbar-clock" dateTime={now.toISOString()}>
        {day} <b>{clock}</b> UTC
      </time>
    </div>
  );
}

/** Başlangıç ekranındaki canlı tehdit görünümü: gerçek liste boyutları ve son C2'ler. */
export function IntelPanel({
  intel,
  onPick,
}: {
  intel: IntelSnapshot | null;
  onPick: (indicator: string) => void;
}) {
  const total = intel?.lists.reduce((sum, l) => sum + (l.entries || 0), 0) || 0;
  return (
    <aside className="intel" aria-label="Tehdit görünümü">
      <header className="intel-head">
        <h2>
          <Radio size={15} aria-hidden /> Tehdit görünümü
        </h2>
        <span className="intel-live">Canlı</span>
      </header>
      <div className="intel-total">
        <strong>{intel ? number.format(total) : '…'}</strong>
        <span>izlenen gösterge, açık tehdit listelerinde</span>
      </div>
      <ul className="feed-list">
        {(intel?.lists || []).map((l) => (
          <li key={l.key} className={'feed state-' + l.state}>
            <i className="feed-dot" aria-hidden />
            <span className="feed-name" title={l.category}>
              {l.name}
            </span>
            <span className="feed-count">
              {l.entries === null ? stateNames[l.state] : number.format(l.entries)}
            </span>
            <span className="feed-age">
              {l.state === 'ready' || l.state === 'stale' ? ago(l.updated_at) : ''}
            </span>
          </li>
        ))}
        {!intel && <li className="feed state-loading">Listeler okunuyor…</li>}
      </ul>
      {intel && intel.recent_c2.length > 0 && (
        <div className="c2">
          <h3>Son görülen botnet C2 sunucuları</h3>
          <table>
            <thead>
              <tr>
                <th scope="col">IP adresi</th>
                <th scope="col">Aile</th>
                <th scope="col">Port</th>
                <th scope="col">Son görülme</th>
              </tr>
            </thead>
            <tbody>
              {intel.recent_c2.slice(0, 6).map((c) => (
                <tr key={c.ip}>
                  <td>
                    <button
                      className="c2-pick"
                      onClick={() => onPick(c.ip)}
                      title="Bu göstergeyi araştır"
                    >
                      <Crosshair size={12} aria-hidden />
                      {c.ip}
                    </button>
                  </td>
                  <td>{c.malware || '—'}</td>
                  <td>{c.port || '—'}</td>
                  <td>{c.last_online || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="intel-note">
            Kaynak: abuse.ch Feodo Tracker. Satıra tıklayınca araştırılır.
          </p>
        </div>
      )}
    </aside>
  );
}

/** Sorgu sürerken radar ve kaynak kaynak akan operasyon günlüğü. */
export function RadarLog({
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
  return (
    <div className="radar-log">
      <div className="radar" aria-hidden>
        <span className="radar-sweep" />
        {providers.map((p, i) => {
          const done = progress.some((s) => s.provider === p);
          const angle = (i / providers.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <span
              key={p}
              className={
                'blip ' + (done ? 'tone-' + toneOf(progress.find((s) => s.provider === p)) : '')
              }
              style={{
                left: `${50 + 34 * Math.cos(angle)}%`,
                top: `${50 + 34 * Math.sin(angle)}%`,
              }}
            />
          );
        })}
      </div>
      <ol className="oplog" aria-live="polite">
        <li>
          <time>{time(started)}</time> Hedef: <code>{indicator}</code>
        </li>
        <li>
          <time>{time(started)}</time> {providers.length} kaynağa paralel sorgu gönderildi
        </li>
        {progress.map((s) => (
          <li key={s.provider} className={'tone-' + toneOf(s)}>
            <time>{time(arrived.current[s.provider])}</time>{' '}
            {providerNames[s.provider] || s.provider} → {toneNames[toneOf(s)]}
          </li>
        ))}
        {progress.length < providers.length && <li className="cursor">Yanıtlar bekleniyor</li>}
      </ol>
    </div>
  );
}
