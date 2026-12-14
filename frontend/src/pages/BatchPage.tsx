import { useEffect, useRef, useState } from 'react';
import { Check, ListChecks, Plus, Square } from 'lucide-react';
import { api, BatchItem, BatchJob, Config } from '../types';
import { Badge } from '../components';

const itemLabels: Record<string, string> = {
  pending: 'Sırada',
  running: 'Sorgulanıyor',
  done: 'Tamamlandı',
  error: 'Hata',
  invalid: 'Geçersiz',
  duplicate: 'Tekrar',
  skipped: 'Atlandı',
  cancelled: 'İptal edildi',
};
const itemTone: Record<string, string> = {
  pending: 'rate_limited',
  running: 'rate_limited',
  done: 'ok',
  error: 'error',
  invalid: 'error',
  duplicate: 'not_found',
  skipped: 'not_found',
  cancelled: 'not_found',
};

export function BatchPage({
  config,
  notify,
  fail,
  openRecord,
  onFinished,
}: {
  config: Config | null;
  notify: (m: string) => void;
  fail: (e: unknown) => void;
  openRecord: (id: string) => void;
  onFinished: () => void;
}) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [jobId, setJobId] = useState('');
  const [job, setJob] = useState<BatchJob | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (config && !selected.length)
      setSelected(config.providers.filter((p) => p.configured).map((p) => p.id));
  }, [config]);
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    (async () => {
      try {
        for (;;) {
          const next = await api<BatchJob>('/jobs/' + jobId);
          if (stop || !mounted.current) return;
          setJob(next);
          if (next.state !== 'running') {
            if (next.state === 'error') fail(new Error(next.error));
            else
              notify(
                next.state === 'cancelled' ? 'Toplu sorgu durduruldu.' : 'Toplu sorgu tamamlandı.',
              );
            onFinished();
            setJobId('');
            return;
          }
          await new Promise((r) => setTimeout(r, 700));
        }
      } catch (e) {
        if (!stop) fail(e);
      }
    })();
    return () => {
      stop = true;
    };
  }, [jobId]);

  const running = !!jobId;
  const lines = text.split(/[\s,;]+/).filter(Boolean).length;
  const items = job?.items || [];
  const queued = items.filter((i) => !['invalid', 'duplicate'].includes(i.status));
  const finished = queued.filter((i) => !['pending', 'running'].includes(i.status)).length;

  async function start() {
    try {
      setJob(null);
      const { job_id } = await api<{ job_id: string }>('/batches', {
        method: 'POST',
        body: JSON.stringify({ text, providers: selected }),
      });
      setJobId(job_id);
    } catch (e) {
      fail(e);
    }
  }
  async function cancel() {
    try {
      await api('/batches/' + jobId + '/cancel', { method: 'POST' });
    } catch (e) {
      fail(e);
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ÇOKLU GÖSTERGE</span>
          <h1>Toplu analiz</h1>
          <p>
            En fazla 50 IP, domain veya hash'i satır, virgül ya da boşlukla ayırarak yapıştırın.
            Sorgular kota sınırlarına uyarak sırayla çalışır.
          </p>
        </div>
      </div>
      <section className="panel batch-panel">
        <label className="batch-label" htmlFor="batch-text">
          Göstergeler <small className="muted">({lines} girdi)</small>
        </label>
        <textarea
          id="batch-text"
          rows={8}
          value={text}
          disabled={running}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            '1.1.1.1\nexample[.]com\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
          }
        />
        <div className="provider-chips">
          <span>Kaynaklar</span>
          {config?.providers.map((p) => (
            <button
              key={p.id}
              disabled={running}
              aria-pressed={selected.includes(p.id)}
              className={'provider-chip ' + (selected.includes(p.id) ? 'selected' : '')}
              onClick={() =>
                setSelected((s) =>
                  s.includes(p.id) ? s.filter((id) => id !== p.id) : [...s, p.id],
                )
              }
            >
              <span className="chip-check">
                {selected.includes(p.id) ? <Check size={11} /> : <Plus size={11} />}
              </span>
              {p.name}
              {!p.configured && <span className="key-dot" aria-label="Anahtar gerekli" />}
            </button>
          ))}
        </div>
        <div className="batch-actions">
          {running ? (
            <button onClick={() => void cancel()}>
              <Square size={16} /> Durdur
            </button>
          ) : (
            <button
              className="primary"
              disabled={!text.trim() || !selected.length}
              onClick={() => void start()}
            >
              <ListChecks size={16} /> Toplu analizi başlat
            </button>
          )}
          <small className="muted">
            VirusTotal kullanılırsa her gösterge arasında yaklaşık 16 saniye beklenir.
          </small>
        </div>
      </section>
      {items.length > 0 && (
        <section className="panel">
          <h2>
            Sonuçlar{' '}
            <small className="muted">
              {finished} / {queued.length} tamamlandı
            </small>
          </h2>
          {running && (
            <progress
              className="batch-progress"
              max={queued.length || 1}
              value={finished}
              aria-label="Toplu sorgu ilerlemesi"
            />
          )}
          <div className="table-scroll">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Girdi</th>
                  <th>Tür</th>
                  <th>Durum</th>
                  <th>Sonuç</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((item: BatchItem, index) => (
                  <tr key={index}>
                    <td>
                      <code>{item.value || item.input}</code>
                    </td>
                    <td>{item.kind?.toUpperCase() || '—'}</td>
                    <td>
                      <Badge status={itemTone[item.status] || item.status}>
                        {itemLabels[item.status] || item.status}
                      </Badge>
                      {item.message && (
                        <small className="muted batch-message">{item.message}</small>
                      )}
                    </td>
                    <td>{item.report_status ? <Badge status={item.report_status} /> : '—'}</td>
                    <td>
                      {item.record_id && (
                        <button className="text-btn" onClick={() => openRecord(item.record_id!)}>
                          Raporu aç
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
