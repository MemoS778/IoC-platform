import { useEffect, useRef, ReactNode } from 'react';
import { Check, AlertTriangle, Minus, Clock, Copy, X, ArrowUpRight, RotateCw } from 'lucide-react';
import {
  Source,
  Row,
  Tone,
  providerInfo,
  providerNames,
  statusNames,
  stamp,
  toneNames,
  toneOf,
} from './types';

export function Badge({ status, children }: { status: string; children?: ReactNode }) {
  const good = ['ok', 'complete'].includes(status),
    warn = ['partial', 'rate_limited', 'missing_key', 'timeout'].includes(status);
  const Icon = good ? Check : warn ? Clock : status === 'not_found' ? Minus : AlertTriangle;
  return (
    <span
      className={
        'badge ' + (good ? 'good' : warn ? 'warn' : status === 'not_found' ? 'neutral' : 'bad')
      }
    >
      <Icon size={12} aria-hidden />
      {children || statusNames[status] || status}
    </span>
  );
}

export function CopyButton({ value, notify }: { value: string; notify: (s: string) => void }) {
  return (
    <button
      className="icon-btn"
      aria-label="Göstergeyi kopyala"
      title="Kopyala"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          notify('Gösterge kopyalandı.');
        } catch {
          notify('Kopyalanamadı; değeri seçip kopyalayın.');
        }
      }}
    >
      <Copy size={16} />
    </button>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <StripMark />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

/** Marka işareti: beş kaynak, beş farklı ifade. Kanıt şeridinin küçültülmüş hali. */
export function StripMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="strip-mark" width={size} height={size} viewBox="0 0 22 22" aria-hidden>
      <rect x="1" y="3" width="3" height="16" rx="1" className="m-finding" />
      <rect x="5.5" y="3" width="3" height="16" rx="1" className="m-context" />
      <rect x="10" y="3" width="3" height="16" rx="1" className="m-clean" />
      <rect x="14.5" y="3" width="3" height="16" rx="1" className="m-silent" />
      <rect x="19" y="3.5" width="2" height="15" rx="1" className="m-unreachable" />
    </svg>
  );
}

export function Modal({
  title,
  children,
  onClose,
  side = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  side?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={side ? 'drawer' : 'modal'}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-inner">
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Kaynakların ifadelerini tek bakışta gösteren şerit. Hüküm üretmez; her bölüm bir kaynaktır. */
export function EvidenceStrip({
  items,
  mini = false,
}: {
  items: { provider: string; tone: Tone }[];
  mini?: boolean;
}) {
  const counts = items.reduce<Record<string, number>>(
    (acc, i) => ({ ...acc, [i.tone]: (acc[i.tone] || 0) + 1 }),
    {},
  );
  const summary = Object.entries(counts)
    .map(([tone, n]) => `${n} ${toneNames[tone as Tone].toLocaleLowerCase('tr')}`)
    .join(', ');
  if (mini)
    return (
      <span className="strip mini" role="img" aria-label={`${items.length} kaynak: ${summary}`}>
        {items.map((i) => (
          <i
            key={i.provider}
            className={'seg tone-' + i.tone}
            title={`${providerNames[i.provider] || i.provider}: ${toneNames[i.tone]}`}
          />
        ))}
      </span>
    );
  return (
    <ol className="strip" aria-label={`Kaynak ifadeleri: ${summary}`}>
      {items.map((i) => (
        <li key={i.provider} className={'seg tone-' + i.tone}>
          <span className="seg-name">{providerNames[i.provider] || i.provider}</span>
          <span className="seg-tone">{toneNames[i.tone]}</span>
        </li>
      ))}
    </ol>
  );
}

/** Bir kaynağın ifadesi: ne söyledi, hangi bilgileri verdi, ne zaman. */
export function SourceCard({
  source,
  provider,
  retry,
}: {
  source?: Source;
  provider: string;
  retry?: () => void;
}) {
  const tone = toneOf(source);
  const info = providerInfo[provider] || { name: provider, category: '' };
  return (
    <article className={'testimony tone-' + tone} aria-busy={!source}>
      <span className="t-rule" aria-hidden />
      <header className="t-head">
        <div>
          <h3>{info.name}</h3>
          <span className="t-category">{info.category}</span>
        </div>
        {!source ? (
          <span className="badge neutral">Bekleniyor</span>
        ) : source.status !== 'ok' ? (
          <Badge status={source.status} />
        ) : null}
      </header>
      {source ? (
        <>
          <p className="t-finding">
            <span className="t-tone">{toneNames[tone]}.</span> {source.finding}
          </p>
          {source.facts && source.facts.length > 0 && (
            <dl className="t-facts">
              {source.facts.map((f, i) => (
                <div key={f.label + i}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {source.message && source.message !== source.finding && (
            <p className="t-message">{source.message}</p>
          )}
          <footer className="t-meta">
            <span>
              {source.cached ? 'Önbellekten' : 'Sorgulandı'} <b>{stamp(source.retrieved_at)}</b>
            </span>
            {source.source_updated_at && (
              <span>
                Kaynak verisi <b>{stamp(source.source_updated_at)}</b>
              </span>
            )}
            {source.retry_at && (
              <span>
                Yeniden deneme <b>{stamp(source.retry_at)}</b>
              </span>
            )}
            <span className="t-links">
              {source.report_url && (
                <a
                  className="text-btn"
                  href={source.report_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Kaynakta aç <ArrowUpRight size={13} />
                </a>
              )}
              {retry && !['ok', 'not_found'].includes(source.status) && (
                <button className="text-btn" onClick={retry}>
                  <RotateCw size={13} /> Yalnızca bu kaynağı dene
                </button>
              )}
            </span>
          </footer>
        </>
      ) : (
        <div className="skeleton-block" aria-label="Kaynak yanıtı bekleniyor">
          <i />
          <i />
        </div>
      )}
    </article>
  );
}

export function HistoryTable({ rows, open }: { rows: Row[]; open: (id: string) => void }) {
  return (
    <div className="table-scroll">
      <table className="history-table">
        <thead>
          <tr>
            <th>Gösterge</th>
            <th>Kaynak ifadeleri</th>
            <th>Sorgu</th>
            <th>İnceleme</th>
            <th>Tarih (UTC)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} onClick={() => open(row.id)}>
              <td>
                <button
                  className="indicator-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(row.id);
                  }}
                >
                  {row.indicator}
                </button>
                <span className="row-sub">{row.kind.toUpperCase()}</span>
              </td>
              <td>
                {row.strip ? <EvidenceStrip items={row.strip} mini /> : null}
                {row.flagged && <span className="signal-label">Bulgu var</span>}
              </td>
              <td>
                <Badge status={row.result_status} />
              </td>
              <td className="muted">{row.state}</td>
              <td className="muted nowrap">{stamp(row.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
