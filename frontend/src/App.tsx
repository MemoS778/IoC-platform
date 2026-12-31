import { useState, useEffect, useRef } from 'react';
import {
  AttackersPanel,
  ClassificationBar,
  DeskStats,
  FeedsPanel,
  IntelSnapshot,
  OpLog,
  PhishingPanel,
} from './intel';
import {
  Search,
  Sun,
  Moon,
  Menu,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  Shield,
  SlidersHorizontal,
  Plus,
  Check,
  Info,
  X,
  Crosshair,
  Layers,
  History,
  LayoutDashboard,
  Database,
  Settings,
  LucideIcon,
} from 'lucide-react';
import {
  api,
  Analysis,
  Config,
  Job,
  Row,
  Source,
  kindNames,
  stamp,
  statusNames,
  toneOf,
} from './types';
import {
  CopyButton,
  Empty,
  EvidenceStrip,
  HistoryTable,
  Modal,
  SourceCard,
  StripMark,
} from './components';
import { Result } from './pages/Result';
import { SourcesPage } from './pages/SourcesPage';
import { SettingsPage } from './pages/SettingsPage';
import { BatchPage } from './pages/BatchPage';
type Page = 'overview' | 'analysis' | 'batch' | 'history' | 'sources' | 'settings';
const navigation: { id: Page; label: string; icon: LucideIcon; group: string }[] = [
  { id: 'analysis', label: 'Gösterge Analizi', icon: Crosshair, group: 'Soruşturma' },
  { id: 'batch', label: 'Toplu Analiz', icon: Layers, group: 'Soruşturma' },
  { id: 'history', label: 'Analiz Geçmişi', icon: History, group: 'Soruşturma' },
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard, group: 'Çalışma alanı' },
  { id: 'sources', label: 'Kaynaklar', icon: Database, group: 'Çalışma alanı' },
  { id: 'settings', label: 'Ayarlar', icon: Settings, group: 'Çalışma alanı' },
];
const examples = [
  '1.1.1.1',
  'example[.]com',
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
];
const initialFilters = {
  query: '',
  kind: 'Tümü',
  state: 'Tümü',
  result_status: 'Tümü',
  date_from: '',
  date_to: '',
  sort: 'newest',
};
export default function App() {
  const [page, setPage] = useState<Page>('analysis'),
    [config, setConfig] = useState<Config | null>(null),
    [mobile, setMobile] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('ioc-theme') || 'dark'),
    [compact, setCompact] = useState(() => localStorage.getItem('ioc-compact') === 'true');
  const [toast, setToast] = useState(''),
    [globalError, setGlobalError] = useState(''),
    [command, setCommand] = useState(false),
    [commandText, setCommandText] = useState('');
  const [raw, setRaw] = useState(''),
    [validation, setValidation] = useState<{
      valid: boolean;
      kind?: string;
      algorithm?: string;
      value?: string;
      message?: string;
    } | null>(null),
    [touched, setTouched] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [force, setForce] = useState(false),
    [advanced, setAdvanced] = useState(false);
  const [running, setRunning] = useState(false),
    [progress, setProgress] = useState<Source[]>([]),
    [jobProviders, setJobProviders] = useState<string[]>([]),
    [current, setCurrent] = useState<Analysis | null>(null),
    [tab, setTab] = useState('Genel Bakış');
  const [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(0),
    [loading, setLoading] = useState(true),
    [filters, setFilters] = useState(initialFilters),
    [historyPage, setHistoryPage] = useState(1),
    [revision, setRevision] = useState(0),
    [overview, setOverview] = useState<{
      total: number;
      flagged: number;
      last24: number;
      flagged_note: string;
    } | null>(null);
  const [intel, setIntel] = useState<IntelSnapshot | null>(null);
  const [preview, setPreview] = useState<Analysis | null>(null),
    [previewLoading, setPreviewLoading] = useState(false),
    [sourceTests, setSourceTests] = useState<Record<string, Source>>({}),
    [testing, setTesting] = useState('');
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width:860px)').matches);
  const sidebarRef = useRef<HTMLElement>(null),
    previewRequest = useRef(0);
  useEffect(() => {
    const media = window.matchMedia('(max-width:860px)');
    const update = () => setNarrow(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!mobile || !narrow) return;
    const previous = document.activeElement as HTMLElement;
    const sidebar = sidebarRef.current;
    const controls = () =>
      Array.from(sidebar?.querySelectorAll<HTMLElement>('a,button:not(:disabled)') || []).filter(
        (e) => e.getClientRects().length,
      );
    controls()[0]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = controls(),
        index = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && index <= 0) {
        e.preventDefault();
        items.at(-1)?.focus();
      } else if (!e.shiftKey && index === items.length - 1) {
        e.preventDefault();
        items[0]?.focus();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', trap);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [mobile, narrow]);
  const activeJob = useRef(false),
    mounted = useRef(true);
  const queryRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const notify = (message: string) => setToast(message);
  const fail = (e: unknown) =>
    setGlobalError(e instanceof Error ? e.message : 'Beklenmeyen hata oluştu.');
  const navigate = (next: Page) => {
    setPage(next);
    setMobile(false);
    setGlobalError('');
  };
  useEffect(() => {
    api<Config>('/config')
      .then((c) => {
        setConfig(c);
        setSelected(c.providers.filter((p) => p.configured).map((p) => p.id));
      })
      .catch(fail);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('ioc-theme', theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('ioc-compact', String(compact));
  }, [compact]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommand((c) => !c);
      }
      if (e.key === 'Escape') setMobile(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => {
    setValidation(null);
    if (!raw.trim()) return;
    const controller = new AbortController();
    const t = setTimeout(() => {
      api<typeof validation>('/validate?value=' + encodeURIComponent(raw), {
        signal: controller.signal,
      })
        .then((v) => {
          setValidation(v);
          if (v?.valid && config) {
            setSelected((previous) => {
              const compatible = config.providers.filter((p) => p.types.includes(v.kind!));
              const kept = previous.filter((id) => compatible.some((p) => p.id === id));
              // Tür değiştiyse (ör. IP'den domaine) o türün tüm hazır kaynakları seçilir.
              const changed = previous.some((id) => !compatible.some((p) => p.id === id));
              return kept.length && !changed
                ? kept
                : compatible.filter((p) => p.configured).map((p) => p.id);
            });
          }
        })
        .catch((e) => {
          if (e.name !== 'AbortError') fail(e);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [raw, config]);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page === 'history' ? historyPage : 1) });
    Object.entries(
      page === 'history' ? filters : { ...initialFilters, query: filters.query },
    ).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    setLoading(true);
    api<{ rows: Row[]; total: number }>('/history?' + params, { signal: controller.signal })
      .then((data) => {
        setRows(data.rows);
        setTotal(data.total);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') fail(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, filters, historyPage, revision]);
  useEffect(() => {
    api<typeof overview>('/overview').then(setOverview).catch(fail);
  }, [revision]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api<IntelSnapshot>('/intel')
        .then((snapshot) => alive && setIntel(snapshot))
        .catch(() => {}); // Panel isteğe bağlıdır; hata analiz akışını etkilemez.
    load();
    const timer = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  async function poll(id: string, onProgress: (job: Job) => void) {
    for (;;) {
      const job = await api<Job>('/jobs/' + id);
      if (!mounted.current) return null;
      onProgress(job);
      if (job.state === 'error') throw new Error(job.error);
      if (job.state === 'done') return job;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  /** Pivot: bir değeri türüne uygun tüm hazır kaynaklarla yeni araştırma olarak açar. */
  async function investigate(value: string) {
    if (activeJob.current || !config) return;
    try {
      const check = await api<NonNullable<typeof validation>>(
        '/validate?value=' + encodeURIComponent(value),
      );
      if (!check.valid) {
        setGlobalError(check.message || 'Bu değer araştırılabilir bir gösterge değil.');
        return;
      }
      const providers = config.providers
        .filter((p) => p.configured && p.types.includes(check.kind!))
        .map((p) => p.id);
      setCurrent(null);
      setRaw(value);
      setSelected(providers);
      window.scrollTo({ top: 0 });
      await run(value, providers, false);
    } catch (e) {
      fail(e);
    }
  }
  async function run(value = raw, providers = selected, skip = force) {
    if (activeJob.current) return;
    setTouched(true);
    setGlobalError('');
    if (!value.trim()) {
      setValidation({ valid: false, message: 'Bir IP, domain veya dosya hash’i girin.' });
      return;
    }
    if (!providers.length) {
      setGlobalError('En az bir uygun kaynak seçin.');
      return;
    }
    activeJob.current = true;
    try {
      const check = await api<NonNullable<typeof validation>>(
        '/validate?value=' + encodeURIComponent(value),
      );
      if (!check.valid) {
        setValidation(check);
        activeJob.current = false;
        return;
      }
    } catch (e) {
      fail(e);
      activeJob.current = false;
      return;
    }
    setRunning(true);
    setProgress([]);
    setJobProviders(providers);
    setCurrent(null);
    setPage('analysis');
    try {
      const { job_id } = await api<{ job_id: string }>('/analyses', {
        method: 'POST',
        body: JSON.stringify({ indicator: value, providers, force: skip }),
      });
      const job = await poll(job_id, (j) => setProgress(j.sources));
      if (job?.record) {
        setCurrent(job.record);
        setTab('Genel Bakış');
        setRevision((r) => r + 1);
        notify('Analiz çalışma alanına kaydedildi.');
      }
    } catch (e) {
      fail(e);
    } finally {
      setRunning(false);
      activeJob.current = false;
    }
  }
  async function openPreview(id: string) {
    const request = ++previewRequest.current;
    setPreviewLoading(true);
    try {
      const record = await api<Analysis>('/analyses/' + id);
      if (request === previewRequest.current) setPreview(record);
    } catch (e) {
      if (request === previewRequest.current) fail(e);
    } finally {
      if (request === previewRequest.current) setPreviewLoading(false);
    }
  }
  function fullReport(record: Analysis) {
    setCurrent(record);
    setRaw(record.indicator);
    setPreview(null);
    setTab('Genel Bakış');
    navigate('analysis');
  }
  async function testSource(id: string) {
    if (testing) return;
    setTesting(id);
    try {
      const { job_id } = await api<{ job_id: string }>('/providers/' + id + '/test', {
        method: 'POST',
      });
      await poll(job_id, (j) => {
        if (j.sources[0]) setSourceTests((s) => ({ ...s, [id]: j.sources[0] }));
      });
      notify('Kaynak testi tamamlandı; geçmişe eklenmedi.');
    } catch (e) {
      fail(e);
    } finally {
      setTesting('');
    }
  }
  async function download(format: string) {
    if (!current) return;
    try {
      const res = await fetch(`/api/analyses/${current.id}/export/${format}`);
      if (!res.ok) throw new Error('Rapor indirilemedi.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `ioc-${current.id.slice(0, 8)}.${format === 'stix' ? 'stix.json' : format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify((format === 'stix' ? 'STIX 2.1' : format.toUpperCase()) + ' raporu indirildi.');
    } catch (e) {
      fail(e);
    }
  }
  function changeFilter(key: string, value: string) {
    setFilters((f) => ({ ...f, [key]: value }));
    setHistoryPage(1);
  }
  const applicable =
    config?.providers.filter((p) => !validation?.valid || p.types.includes(validation.kind!)) || [];
  const providerCount = config?.providers.filter((p) => p.configured).length || 0;
  const filtersActive = Object.entries(filters).some(
    ([k, v]) => v && v !== initialFilters[k as keyof typeof filters],
  );
  return (
    <div className={'app ' + (compact ? 'compact' : '')}>
      <a className="skip-link" href="#main">
        İçeriğe geç
      </a>
      <aside
        ref={sidebarRef}
        inert={narrow && !mobile}
        className={'sidebar ' + (mobile ? 'open' : '')}
      >
        <a
          className="wordmark"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setCurrent(null);
            navigate('analysis');
          }}
        >
          <StripMark />
          <span>IoC Platform</span>
        </a>
        <p className="wordmark-sub">Tehdit istihbaratı çalışma alanı</p>
        <nav aria-label="Ana navigasyon" className="mainnav">
          {['Soruşturma', 'Çalışma alanı'].map((group) => (
            <div className="nav-group" key={group}>
              <span className="nav-title">{group}</span>
              {navigation
                .filter((n) => n.group === group)
                .map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    aria-current={page === id ? 'page' : undefined}
                    className={page === id ? 'active' : ''}
                    onClick={() => navigate(id)}
                  >
                    <Icon size={17} aria-hidden />
                    {label}
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="tlp">TLP:CLEAR</span>
          <p>Pasif kaynaklar. Hedefe doğrudan bağlantı kurulmaz; veriler bu bilgisayarda kalır.</p>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Navigasyonu kapat"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu"
            aria-label="Menüyü aç"
            aria-expanded={mobile}
            onClick={() => setMobile(true)}
          >
            <Menu size={19} />
          </button>
          <div className="crumb">
            <span>{navigation.find((n) => n.id === page)?.group}</span>
            <ChevronRight size={14} aria-hidden />
            <strong>
              {current && page === 'analysis'
                ? current.indicator
                : navigation.find((n) => n.id === page)?.label}
            </strong>
          </div>
          <ClassificationBar intel={intel} />
          <button
            className="command-trigger"
            onClick={() => setCommand(true)}
            aria-label="Hızlı erişim"
          >
            <Search size={15} />
            <span>Ara</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="icon-btn"
            aria-label="Temayı değiştir"
            title={theme === 'dark' ? 'Açık tema' : 'Koyu tema'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </header>
        <main id="main" className={'page page-' + page}>
          {globalError && (
            <div className="error-banner" role="alert">
              <Info size={17} />
              <span>{globalError}</span>
              <button
                className="icon-btn"
                aria-label="Uyarıyı kapat"
                onClick={() => setGlobalError('')}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {page === 'analysis' && (
            <>
              {!current && (
                <div className={running ? 'desk solo' : 'desk'}>
                  <div className="desk-query">
                    <section className={'probe ' + (running ? 'is-running' : '')}>
                      {!running && (
                        <div className="probe-head">
                          <h1 className="probe-title">Yeni soruşturma</h1>
                          <p>
                            Göstergeyi yaz; seçili kaynaklar paralel ve pasif olarak sorgulanır.
                          </p>
                        </div>
                      )}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void run();
                        }}
                      >
                        <label className="sr-only" htmlFor="indicator">
                          Araştırılacak gösterge
                        </label>
                        <div className="query-input">
                          <span className="prompt" aria-hidden>
                            ›
                          </span>
                          <input
                            id="indicator"
                            ref={queryRef}
                            value={raw}
                            maxLength={2048}
                            disabled={running}
                            spellCheck={false}
                            autoComplete="off"
                            placeholder="IP, alan adı veya dosya hash'i"
                            onChange={(e) => {
                              setRaw(e.target.value);
                              setTouched(false);
                            }}
                            onBlur={() => setTouched(true)}
                            aria-invalid={touched && validation?.valid === false}
                            aria-describedby="query-help"
                          />
                          {validation?.valid && (
                            <span className="type-badge">
                              {validation.algorithm || validation.kind?.toUpperCase()}
                            </span>
                          )}
                          <button className="primary" disabled={running || !config} type="submit">
                            {running ? 'Araştırılıyor…' : 'Analiz Et'}
                          </button>
                        </div>
                        <p
                          id="query-help"
                          className={
                            touched && validation?.valid === false ? 'field-error' : 'query-help'
                          }
                        >
                          {touched && validation?.valid === false
                            ? validation.message
                            : validation?.valid && validation.value !== raw
                              ? `Sorgulanacak değer: ${validation.value}`
                              : 'IPv4, IPv6, alan adı, MD5, SHA1 veya SHA256. example[.]com gibi etkisizleştirilmiş yazım da olur.'}
                        </p>
                      </form>
                      <fieldset className="source-picker" disabled={running}>
                        <legend>
                          Sorulacak kaynaklar
                          <button
                            type="button"
                            className="text-btn"
                            aria-expanded={advanced}
                            onClick={() => setAdvanced((v) => !v)}
                          >
                            <SlidersHorizontal size={13} /> Seçenekler
                          </button>
                        </legend>
                        <div className="provider-chips">
                          {applicable.map((p) => (
                            <button
                              type="button"
                              key={p.id}
                              aria-pressed={selected.includes(p.id)}
                              className={
                                'provider-chip ' + (selected.includes(p.id) ? 'selected' : '')
                              }
                              onClick={() =>
                                setSelected((s) =>
                                  s.includes(p.id) ? s.filter((id) => id !== p.id) : [...s, p.id],
                                )
                              }
                              title={p.description}
                            >
                              <span className="chip-check" aria-hidden>
                                {selected.includes(p.id) && <Check size={11} strokeWidth={3} />}
                              </span>
                              {p.name}
                              {!p.configured && <span className="key-note">anahtar gerekli</span>}
                            </button>
                          ))}
                        </div>
                        {advanced && (
                          <div className="advanced">
                            <label className="check-label">
                              <input
                                type="checkbox"
                                checked={force}
                                onChange={(e) => setForce(e.target.checked)}
                              />
                              Önbelleği atla ve yeniden sorgula
                            </label>
                            <p className="muted">
                              Kota sınırları yine uygulanır. Anahtar gerektiren kaynakları Kaynaklar
                              sayfasından ekleyebilirsin.
                            </p>
                          </div>
                        )}
                      </fieldset>
                      {!running && (
                        <div className="example-chips">
                          <span>Örnek:</span>
                          {examples.map((v, i) => (
                            <button
                              key={v}
                              onClick={() => {
                                setRaw(v);
                                setTouched(false);
                                queryRef.current?.focus();
                              }}
                            >
                              {i === 2 ? 'SHA256 örneği' : v}
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                  {!running && (
                    <DeskStats
                      intel={intel}
                      investigations={total}
                      flagged={rows.filter((r) => r.flagged).length}
                      sources={[providerCount, config?.providers.length || 0]}
                    />
                  )}
                  {!running && (
                    <div className="desk-grid">
                      <AttackersPanel intel={intel} onPick={(value) => void investigate(value)} />
                      <FeedsPanel intel={intel} />
                      <section className="recent desk-panel">
                        <div className="section-head">
                          <h2>Son araştırmalar</h2>
                          {rows.length > 0 && (
                            <button className="text-btn" onClick={() => navigate('history')}>
                              Tüm geçmiş <ArrowUpRight size={14} />
                            </button>
                          )}
                        </div>
                        {loading ? (
                          <div className="skeleton-block">
                            <i />
                            <i />
                            <i />
                          </div>
                        ) : rows.length ? (
                          <ul className="recent-list">
                            {rows.slice(0, 6).map((r) => (
                              <li key={r.id}>
                                <button onClick={() => void openPreview(r.id)}>
                                  <code>{r.indicator}</code>
                                  {r.strip && <EvidenceStrip items={r.strip} mini />}
                                  <small>{stamp(r.created_at)}</small>
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <Empty title="İlk araştırman burada başlayacak">
                            Yukarıya bir gösterge yaz. Sonuçlar ve notların bu bilgisayarda
                            saklanır.
                          </Empty>
                        )}
                        <p className="privacy-note">
                          <Shield size={13} /> Gösterge yalnızca seçtiğin kaynaklara gönderilir.
                          Dosya yüklenmez.
                        </p>
                      </section>
                      <PhishingPanel intel={intel} onPick={(value) => void investigate(value)} />
                    </div>
                  )}
                </div>
              )}
              {running && (
                <section className="inflight">
                  <div className="section-head">
                    <h2>Kaynaklar sorgulanıyor</h2>
                    <span className="muted" aria-live="polite">
                      {progress.length} / {jobProviders.length} tamamlandı
                    </span>
                  </div>
                  <OpLog indicator={raw} providers={jobProviders} progress={progress} />
                  <EvidenceStrip
                    items={jobProviders.map((p) => ({
                      provider: p,
                      tone: toneOf(progress.find((s) => s.provider === p)),
                    }))}
                  />
                  <div className="testimonies" aria-live="polite">
                    {jobProviders.map((p) => (
                      <SourceCard
                        key={p}
                        provider={p}
                        source={progress.find((s) => s.provider === p)}
                      />
                    ))}
                  </div>
                </section>
              )}
              {current && !running && (
                <Result
                  record={current}
                  tab={tab}
                  setTab={setTab}
                  config={config}
                  notify={notify}
                  onNew={() => {
                    setCurrent(null);
                    setRaw('');
                  }}
                  onRun={(providers) =>
                    void run(
                      current.indicator,
                      providers || current.report.sources.map((s) => s.provider),
                      true,
                    )
                  }
                  download={download}
                  onInvestigate={(value) => void investigate(value)}
                  onSave={(r) => {
                    setCurrent(r);
                    setRevision((v) => v + 1);
                  }}
                />
              )}
            </>
          )}
          {(page === 'overview' || page === 'history') && (
            <>
              <div className="page-heading">
                <div>
                  <h1>{page === 'overview' ? 'Genel bakış' : 'Analiz geçmişi'}</h1>
                  <p>
                    {page === 'overview'
                      ? 'Bu bilgisayardaki arşivin özeti.'
                      : 'Önceki araştırmalara dön, notlarını ve kaynak ifadelerini karşılaştır.'}
                  </p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setCurrent(null);
                    navigate('analysis');
                  }}
                >
                  <Plus size={15} /> Yeni analiz
                </button>
              </div>
              {page === 'overview' && (
                <dl className="figures">
                  <div>
                    <dt>Toplam analiz</dt>
                    <dd>{overview?.total ?? 0}</dd>
                  </div>
                  <div className="figure-finding">
                    <dt>Bulgu içeren</dt>
                    <dd>{overview?.flagged ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Son 24 saat</dt>
                    <dd>{overview?.last24 ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Kullanılabilir kaynak</dt>
                    <dd>
                      {providerCount}
                      <small> / {config?.providers.length ?? 0}</small>
                    </dd>
                  </div>
                </dl>
              )}
              {page === 'overview' && overview?.flagged_note && (
                <p className="muted metric-note">{overview.flagged_note}</p>
              )}
              <section className="history-panel">
                <div className="section-head">
                  <h2>
                    {page === 'overview' ? 'Son analizler' : 'Kayıtlı analizler'}{' '}
                    <span className="count">{total}</span>
                  </h2>
                </div>
                <div className="filters">
                  <label className="filter-search">
                    <Search size={15} />
                    <input
                      aria-label="Gösterge veya etiket ara"
                      placeholder="Gösterge veya etiket ara"
                      value={filters.query}
                      onChange={(e) => changeFilter('query', e.target.value)}
                    />
                  </label>
                  {page === 'history' && (
                    <>
                      <select
                        aria-label="Gösterge türü"
                        value={filters.kind}
                        onChange={(e) => changeFilter('kind', e.target.value)}
                      >
                        <option value="Tümü">Tüm türler</option>
                        {['ip', 'domain', 'hash'].map((v) => (
                          <option key={v} value={v}>
                            {kindNames[v]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Sorgu sonucu"
                        value={filters.result_status}
                        onChange={(e) => changeFilter('result_status', e.target.value)}
                      >
                        <option value="Tümü">Tüm sonuçlar</option>
                        {['complete', 'partial', 'unavailable'].map((s) => (
                          <option key={s} value={s}>
                            {statusNames[s]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="İnceleme durumu"
                        value={filters.state}
                        onChange={(e) => changeFilter('state', e.target.value)}
                      >
                        <option value="Tümü">Tüm incelemeler</option>
                        {config?.states.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Sıralama"
                        value={filters.sort}
                        onChange={(e) => changeFilter('sort', e.target.value)}
                      >
                        <option value="newest">En yeni</option>
                        <option value="oldest">En eski</option>
                        <option value="indicator">Gösterge A–Z</option>
                      </select>
                      <label className="date-filter">
                        Başlangıç (UTC)
                        <input
                          type="date"
                          value={filters.date_from}
                          onChange={(e) => changeFilter('date_from', e.target.value)}
                        />
                      </label>
                      <label className="date-filter">
                        Bitiş (UTC)
                        <input
                          type="date"
                          value={filters.date_to}
                          onChange={(e) => changeFilter('date_to', e.target.value)}
                        />
                      </label>
                    </>
                  )}
                  {filtersActive && (
                    <button
                      className="text-btn"
                      onClick={() => {
                        setFilters(initialFilters);
                        setHistoryPage(1);
                      }}
                    >
                      Filtreleri temizle <X size={13} />
                    </button>
                  )}
                </div>
                {loading ? (
                  <div className="skeleton-block">
                    <i />
                    <i />
                    <i />
                  </div>
                ) : rows.length ? (
                  <HistoryTable
                    rows={page === 'overview' ? rows.slice(0, 8) : rows}
                    open={openPreview}
                  />
                ) : (
                  <Empty
                    title={
                      total === 0 && !filters.query
                        ? 'Henüz gösterilecek analiz yok'
                        : 'Eşleşen analiz bulunamadı'
                    }
                  >
                    Yeni bir gösterge araştır veya filtreleri değiştir.
                  </Empty>
                )}
                {page === 'history' && total > 0 && (
                  <footer className="pagination">
                    <span className="muted">
                      {total} kayıt, sayfa {historyPage} / {Math.max(1, Math.ceil(total / 20))}
                    </span>
                    <div>
                      <button
                        disabled={historyPage <= 1}
                        onClick={() => setHistoryPage((p) => p - 1)}
                      >
                        <ChevronLeft size={15} /> Önceki
                      </button>
                      <button
                        disabled={historyPage * 20 >= total}
                        onClick={() => setHistoryPage((p) => p + 1)}
                      >
                        Sonraki <ChevronRight size={15} />
                      </button>
                    </div>
                  </footer>
                )}
              </section>
            </>
          )}
          {page === 'batch' && (
            <BatchPage
              config={config}
              notify={notify}
              fail={fail}
              onFinished={() => setRevision((r) => r + 1)}
              openRecord={(id) =>
                api<Analysis>('/analyses/' + id)
                  .then(fullReport)
                  .catch(fail)
              }
            />
          )}
          {page === 'sources' && (
            <SourcesPage
              config={config}
              setConfig={setConfig}
              notify={notify}
              fail={fail}
              testing={testing}
              testSource={testSource}
              sourceTests={sourceTests}
            />
          )}
          {page === 'settings' && (
            <SettingsPage
              theme={theme}
              setTheme={setTheme}
              compact={compact}
              setCompact={setCompact}
            />
          )}
        </main>
        <footer className="colophon">
          <span>Kanıtı kaynağıyla göster, hükmü analiste bırak.</span>
          <span>Veriler bu bilgisayarda saklanır.</span>
        </footer>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
      {(preview || previewLoading) && (
        <Modal
          title="Hızlı inceleme"
          side
          onClose={() => {
            previewRequest.current++;
            setPreview(null);
            setPreviewLoading(false);
          }}
        >
          {previewLoading ? (
            <div className="skeleton-block">
              <i />
              <i />
              <i />
            </div>
          ) : (
            preview && (
              <div className="preview">
                <span className="type-badge">{preview.kind.toUpperCase()}</span>
                <div className="preview-indicator">
                  <code>{preview.indicator}</code>
                  <CopyButton value={preview.indicator} notify={notify} />
                </div>
                <EvidenceStrip
                  items={preview.report.sources.map((s) => ({
                    provider: s.provider,
                    tone: toneOf(s),
                  }))}
                />
                <p>{preview.summary.headline}</p>
                <p className="muted">
                  <strong>Sonraki adım:</strong> {preview.summary.actions[0]}
                </p>
                <p className="muted small">
                  {stamp(preview.created_at)}, {preview.state}
                </p>
                <button className="primary full" onClick={() => fullReport(preview)}>
                  Tam raporu aç <ArrowRight size={15} />
                </button>
              </div>
            )
          )}
        </Modal>
      )}
      {command && (
        <Modal title="Hızlı erişim" onClose={() => setCommand(false)}>
          <label className="command-search">
            <Search size={18} />
            <input
              autoFocus
              placeholder="Sayfa ara veya gösterge yapıştır"
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              aria-label="Komut veya gösterge"
            />
          </label>
          <div className="command-list">
            {navigation
              .filter((n) =>
                n.label.toLocaleLowerCase('tr').includes(commandText.toLocaleLowerCase('tr')),
              )
              .map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    navigate(n.id);
                    setCommand(false);
                    setCommandText('');
                  }}
                >
                  {n.label}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            {commandText && (
              <button
                onClick={() => {
                  setRaw(commandText);
                  setCurrent(null);
                  navigate('analysis');
                  setCommand(false);
                  setTouched(false);
                }}
              >
                Bu göstergeyi araştırma alanına taşı
                <ArrowRight size={14} />
              </button>
            )}
          </div>
          <p className="muted small">Gösterge taşımak sorgu göndermez. Esc ile kapat.</p>
        </Modal>
      )}
    </div>
  );
}
