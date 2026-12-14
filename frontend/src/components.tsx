import { useEffect, useRef, ReactNode } from 'react';
import { Check, AlertTriangle, Minus, Clock, Copy, X, ArrowUpRight, Database } from 'lucide-react';
import { Source, Row, providerNames, statusNames, stamp } from './types';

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
      <Icon size={12} />
      {children || statusNames[status] || status}
    </span>
  );
}
export function CopyButton({ value, notify }: { value: string; notify: (s: string) => void }) {
  return (
    <button
      className="icon-btn"
      aria-label="Göstergeyi kopyala"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          notify('Gösterge kopyalandı.');
        } catch {
          notify('Kopyalanamadı; değeri seçip kopyalayın.');
        }
      }}
    >
      <Copy size={17} />
    </button>
  );
}
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Database size={27} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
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
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function SourceCard({
  source,
  provider,
  retry,
}: {
  source?: Source;
  provider: string;
  retry?: () => void;
}) {
  return (
    <article className={'source-card ' + (!source ? 'pending' : '')}>
      <div className="source-top">
        <span className={'provider-icon ' + provider}>{providerNames[provider]?.slice(0, 1)}</span>
        <strong>{providerNames[provider]}</strong>
        {source ? (
          <Badge status={source.status} />
        ) : (
          <span className="badge neutral">Bekleniyor</span>
        )}
      </div>
      {source ? (
        <>
          <p className="source-finding">{source.finding}</p>
          {source.message && <p className="muted small">{source.message}</p>}
          <div className="source-times">
            <span>
              {source.cached ? 'Önbellekteki verinin alınması' : 'Sorgu / alınma'}
              <b>{stamp(source.retrieved_at)}</b>
            </span>
            <span>
              Kaynak analiz zamanı<b>{stamp(source.source_updated_at)}</b>
            </span>
            {source.retry_at && (
              <span>
                Yeniden deneme<b>{stamp(source.retry_at)}</b>
              </span>
            )}
          </div>
          {source.report_url && (
            <a
              className="text-btn"
              href={source.report_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Kaynak raporunu aç <ArrowUpRight size={14} />
            </a>
          )}
          {retry && !['ok', 'not_found'].includes(source.status) && (
            <button className="text-btn" onClick={retry}>
              Yalnızca bu kaynağı dene <ArrowUpRight size={14} />
            </button>
          )}
        </>
      ) : (
        <div className="skeleton-block" aria-label="Kaynak yanıtı bekleniyor">
          <i />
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
            <th>Tür</th>
            <th>Sonuç</th>
            <th>Kaynak kapsamı</th>
            <th>Tarih · UTC</th>
            <th>
              <span className="sr-only">İşlem</span>
            </th>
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
                <span className="small muted row-sub">{row.state}</span>
              </td>
              <td>
                <span className="type-badge">{row.kind.toUpperCase()}</span>
              </td>
              <td>
                <Badge status={row.result_status} />
                {row.flagged && <span className="signal-label">! Kaynak bulgusu</span>}
              </td>
              <td className="muted small">{row.coverage}</td>
              <td className="small muted">{stamp(row.created_at)}</td>
              <td>
                <button
                  className="icon-btn"
                  aria-label={`${row.indicator} incele`}
                  onClick={(e) => {
                    e.stopPropagation();
                    open(row.id);
                  }}
                >
                  <ArrowUpRight size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
