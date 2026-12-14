import { useState, useEffect, useRef, FormEvent } from 'react';
import {
  LayoutDashboard,
  ScanLine,
  History,
  Radio,
  Settings,
  Search,
  Command,
  Sun,
  Moon,
  Menu,
  ChevronLeft,
  ArrowRight,
  ArrowUpRight,
  Shield,
  Layers,
  Activity,
  Clock,
  SlidersHorizontal,
  Plus,
  RefreshCw,
  Download,
  Network,
  FileJson,
  ChevronRight,
  Check,
  Globe,
  Hash,
  Monitor,
  ExternalLink,
  Info,
  X,
} from 'lucide-react';
import {
  api,
  Analysis,
  Config,
  Job,
  Row,
  Source,
  stamp,
  providerNames,
  statusNames,
} from './types';
import { Badge, CopyButton, Empty, Modal, SourceCard, HistoryTable } from './components';
import { Graph } from './Graph';

type Page = 'overview' | 'analysis' | 'history' | 'sources' | 'settings';
const navigation = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'analysis', label: 'Gösterge Analizi', icon: ScanLine },
  { id: 'history', label: 'Analiz Geçmişi', icon: History },
  { id: 'sources', label: 'Kaynaklar', icon: Radio },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
] as const;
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
    [collapsed, setCollapsed] = useState(false),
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
  const [preview, setPreview] = useState<Analysis | null>(null),
    [previewLoading, setPreviewLoading] = useState(false),
    [sourceTests, setSourceTests] = useState<Record<string, Source>>({}),
    [testing, setTesting] = useState('');
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width:640px)').matches);
  const sidebarRef = useRef<HTMLElement>(null),
    previewRequest = useRef(0);
  useEffect(() => {
    const media = window.matchMedia('(max-width:640px)');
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
              return kept.length ? kept : compatible.filter((p) => p.configured).map((p) => p.id);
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
      link.download = `ioc-${current.id.slice(0, 8)}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(format.toUpperCase() + ' raporu indirildi.');
    } catch (e) {
      fail(e);
    }
  }
  function changeFilter(key: string, value: string) {
    setFilters((f) => ({ ...f, [key]: value }));
    setHistoryPage(1);
  }
  const currentPage = navigation.find((n) => n.id === page)!;
  const applicable =
    config?.providers.filter((p) => !validation?.valid || p.types.includes(validation.kind!)) || [];
  const providerCount = config?.providers.filter((p) => p.configured).length || 0;
  const stats = [
    {
      label: 'Toplam analiz',
      value: overview?.total ?? 0,
      icon: Layers,
      note: 'Yerel çalışma alanı',
      color: 'blue',
    },
    {
      label: 'Kaynak bulgusu içeren',
      value: overview?.flagged ?? 0,
      icon: Shield,
      note: 'Platform risk puanı değildir',
      color: 'red',
    },
    {
      label: 'Son 24 saat',
      value: overview?.last24 ?? 0,
      icon: Clock,
      note: 'Kaydedilen analizler',
      color: 'cyan',
    },
    {
      label: 'Yapılandırılmış kaynak',
      value: `${providerCount} / ${config?.providers.length || 3}`,
      icon: Radio,
      note: 'Bağlantı sağlığı değildir',
      color: 'purple',
    },
  ];
  return (
    <div className={'workspace ' + (collapsed ? 'collapsed ' : '') + (compact ? 'compact' : '')}>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Navigasyonu kapat"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        inert={narrow && !mobile}
        className={'sidebar ' + (mobile ? 'mobile-open' : '')}
      >
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate('analysis');
          }}
        >
          <div className="brand-mark">
            <ScanLine size={25} />
          </div>
          <div>
            <strong>
              IoC<span>platform</span>
            </strong>
            <small>INTELLIGENCE WORKSPACE</small>
          </div>
        </a>
        <div className="nav-label">ÇALIŞMA ALANI</div>
        <nav aria-label="Ana navigasyon">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-current={page === id ? 'page' : undefined}
              aria-label={label}
              className={page === id ? 'active' : ''}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {page === id && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-workspace">
            <span className="workspace-avatar">Y</span>
            <div>
              <strong>Yerel çalışma alanı</strong>
              <small>Veriler bu bilgisayarda</small>
            </div>
          </div>
          <button
            className="collapse-btn"
            aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
            onClick={() => setCollapsed((c) => !c)}
          >
            <ChevronLeft size={17} />
            <span>Menüyü daralt</span>
          </button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-btn mobile-menu"
              aria-label="Menüyü aç"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="muted">Çalışma alanı</span>
            <ChevronRight size={13} />
            <strong>{currentPage.label}</strong>
          </div>
          <div className="top-actions">
            <button className="command-trigger" onClick={() => setCommand(true)}>
              <Search size={16} />
              <span>Hızlı erişim</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="icon-btn"
              aria-label="Temayı değiştir"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="avatar" aria-label="Yerel analist">
              A
            </span>
          </div>
        </header>
        <main>
          {globalError && (
            <div className="error-banner" role="alert">
              <Info size={18} />
              <span>{globalError}</span>
              <button
                className="icon-btn"
                aria-label="Uyarıyı kapat"
                onClick={() => setGlobalError('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {page === 'analysis' && (
            <>
              {!current && !running && (
                <div className="analysis-intro">
                  <div className="eyebrow">
                    <span /> GÖSTERGEDEN İSTİHBARATA
                  </div>
                  <h1>
                    Bir göstergeden
                    <br />
                    <span>tüm bağlama.</span>
                  </h1>
                  <p>
                    IP, domain veya hash değerini kaynaklar arasında araştır.
                    <br className="desktop-only" />
                    Bulguyu anla, belirsizliği gör, bir sonraki adımı belirle.
                  </p>
                </div>
              )}
              {!current && (
                <div className={'query-panel ' + (running ? 'query-running' : '')}>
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
                      <Search size={23} />
                      <input
                        id="indicator"
                        ref={queryRef}
                        value={raw}
                        maxLength={2048}
                        disabled={running}
                        spellCheck={false}
                        autoComplete="off"
                        placeholder="IP adresi, domain veya dosya hash’i girin…"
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
                        {running ? 'Araştırılıyor' : 'Analiz Et'}
                        <ArrowRight size={17} />
                      </button>
                    </div>
                    <div
                      id="query-help"
                      className={
                        touched && validation?.valid === false ? 'field-error' : 'query-help'
                      }
                    >
                      {touched && validation?.valid === false
                        ? validation.message
                        : validation?.valid && validation.value !== raw
                          ? `Sorgulanacak değer: ${validation.value}`
                          : 'IPv4 / IPv6, domain, MD5, SHA1 ve SHA256 desteklenir.'}
                    </div>
                  </form>
                  <div className="query-options">
                    <div className="provider-chips">
                      <span>Kaynaklar</span>
                      {applicable.map((p) => (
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
                          {!p.configured && (
                            <span className="key-dot" aria-label="Anahtar gerekli" />
                          )}
                        </button>
                      ))}
                    </div>
                    <button
                      className="text-btn muted"
                      aria-expanded={advanced}
                      onClick={() => setAdvanced((v) => !v)}
                    >
                      <SlidersHorizontal size={14} /> Gelişmiş seçenekler
                    </button>
                  </div>
                  {advanced && (
                    <div className="advanced">
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={force}
                          onChange={(e) => setForce(e.target.checked)}
                          disabled={running}
                        />
                        Önbelleği atla ve yeniden sorgula
                      </label>
                      <p>
                        Kota sınırları geçerlidir. Sarı işaretli kaynaklar için sunucuda API
                        anahtarı tanımlanmalıdır.
                      </p>
                    </div>
                  )}
                </div>
              )}
              {!current && !running && (
                <>
                  <div className="example-chips">
                    <span>Örnek dene</span>
                    {examples.map((v, i) => (
                      <button
                        key={v}
                        onClick={() => {
                          setRaw(v);
                          setTouched(false);
                          queryRef.current?.focus();
                        }}
                      >
                        {i === 0 ? (
                          <Globe size={13} />
                        ) : i === 1 ? (
                          <Monitor size={13} />
                        ) : (
                          <Hash size={13} />
                        )}{' '}
                        {i === 2 ? 'SHA256 örneği' : v}
                      </button>
                    ))}
                    <small>Yalnızca alanı doldurur.</small>
                  </div>
                  <div className="workspace-grid">
                    <section className="panel recent-panel">
                      <div className="section-head">
                        <div>
                          <span className="eyebrow">ÇALIŞMANA DEVAM ET</span>
                          <h2>Son araştırmalar</h2>
                        </div>
                        <button className="text-btn" onClick={() => navigate('history')}>
                          Tüm geçmiş <ArrowUpRight size={15} />
                        </button>
                      </div>
                      {loading ? (
                        <div className="skeleton-block">
                          <i />
                          <i />
                          <i />
                        </div>
                      ) : rows.length ? (
                        <div className="recent-list">
                          {rows.slice(0, 4).map((r) => (
                            <button key={r.id} onClick={() => void openPreview(r.id)}>
                              <span className={'entity-icon ' + r.kind}>
                                {r.kind === 'hash' ? <Hash size={17} /> : <Globe size={17} />}
                              </span>
                              <span className="recent-value">
                                <code>{r.indicator}</code>
                                <small>{stamp(r.created_at)}</small>
                              </span>
                              <Badge status={r.result_status} />
                              <ArrowUpRight size={15} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <Empty title="İlk araştırman burada başlayacak">
                          Bir gösterge sorguladığında sonuçlarını ve notlarını burada bulabilirsin.
                        </Empty>
                      )}
                    </section>
                    <section className="panel workflow-panel">
                      <div className="eyebrow">NASIL ÇALIŞIR?</div>
                      <h2>Kanıtı merkeze al.</h2>
                      {[
                        {
                          icon: ScanLine,
                          title: 'Göstergeyi araştır',
                          text: 'Uygun kaynaklardan mevcut istihbaratı al.',
                        },
                        {
                          icon: Layers,
                          title: 'Bulguları karşılaştır',
                          text: 'Kaynağı, veri zamanını ve eksik kapsamı gör.',
                        },
                        {
                          icon: ArrowUpRight,
                          title: 'İncelemeyi kaydet',
                          text: 'Notunu ekle, raporunu dışa aktar.',
                        },
                      ].map(({ icon: Icon, title, text }, i) => (
                        <div className="workflow-step" key={title}>
                          <span>
                            <Icon size={18} />
                          </span>
                          <div>
                            <h4>{title}</h4>
                            <p>{text}</p>
                          </div>
                          <small>0{i + 1}</small>
                        </div>
                      ))}
                    </section>
                  </div>
                  <div className="privacy-note">
                    <Shield size={14} />
                    Yerel arşiv · Gösterge yalnızca seçilen sağlayıcılara gönderilir · Dosya
                    yüklenmez
                  </div>
                </>
              )}
              {running && (
                <section className="inflight">
                  <div className="section-head">
                    <div>
                      <span className="eyebrow">ARAŞTIRMA DEVAM EDİYOR</span>
                      <h2>Kaynaklar yanıt veriyor</h2>
                      <p>
                        {progress.length} / {jobProviders.length} kaynak tamamlandı. Görünen
                        bulgular geçicidir.
                      </p>
                    </div>
                    <span className="loading-dot" />
                  </div>
                  <div className="source-grid" aria-live="polite">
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
                  <span className="eyebrow">
                    {page === 'overview' ? 'OPERASYONEL BAĞLAM' : 'ARAŞTIRMA ARŞİVİ'}
                  </span>
                  <h1>{page === 'overview' ? 'Çalışma alanına genel bakış' : 'Analiz geçmişi'}</h1>
                  <p>
                    {page === 'overview'
                      ? 'Gerçek araştırmaların, kaynak kapsamın ve inceleme kayıtların.'
                      : 'Önceki bulgulara dön. Yeni araştırmalar için bağlamını koru.'}
                  </p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setCurrent(null);
                    navigate('analysis');
                  }}
                >
                  <Plus size={16} /> Yeni analiz
                </button>
              </div>
              {page === 'overview' && (
                <>
                  <div className="stat-grid">
                    {stats.map(({ label, value, icon: Icon, note, color }) => (
                      <div className={'stat-card ' + color} key={label}>
                        <div>
                          <Icon size={18} />
                          <span>{label}</span>
                        </div>
                        <strong>{value}</strong>
                        <small>{note}</small>
                      </div>
                    ))}
                  </div>
                  <p className="muted small metric-note">{overview?.flagged_note}</p>
                </>
              )}
              <section className="panel history-panel">
                <div className="section-head">
                  <h2>
                    {page === 'overview' ? 'Yakın zamandaki analizler' : 'Kayıtlı analizler'}{' '}
                    <span className="count">{total}</span>
                  </h2>
                </div>
                <div className="filters">
                  <label className="filter-search">
                    <Search size={16} />
                    <input
                      aria-label="Gösterge veya etiket ara"
                      placeholder="Gösterge veya etiket ara…"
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
                        <option>Tümü</option>
                        {['ip', 'domain', 'hash'].map((v) => (
                          <option key={v}>{v}</option>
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
                        Başlangıç · UTC
                        <input
                          type="date"
                          value={filters.date_from}
                          onChange={(e) => changeFilter('date_from', e.target.value)}
                        />
                      </label>
                      <label className="date-filter">
                        Bitiş · UTC
                        <input
                          type="date"
                          value={filters.date_to}
                          onChange={(e) => changeFilter('date_to', e.target.value)}
                        />
                      </label>
                    </>
                  )}
                </div>
                {Object.entries(filters).some(
                  ([k, v]) => v && v !== initialFilters[k as keyof typeof filters],
                ) && (
                  <div className="active-filters">
                    <span>
                      Aktif:{' '}
                      {Object.entries(filters)
                        .filter(([k, v]) => v && v !== initialFilters[k as keyof typeof filters])
                        .map(([, v]) => statusNames[v] || v)
                        .join(' · ')}
                    </span>
                    <button
                      className="text-btn"
                      onClick={() => {
                        setFilters(initialFilters);
                        setHistoryPage(1);
                      }}
                    >
                      Temizle <X size={13} />
                    </button>
                  </div>
                )}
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
                    Yeni bir gösterge araştırın veya filtreleri değiştirin.
                  </Empty>
                )}
                {page === 'history' && (
                  <footer className="pagination">
                    <span>
                      {total} kayıt · Sayfa {historyPage} / {Math.max(1, Math.ceil(total / 20))}
                    </span>
                    <div>
                      <button
                        disabled={historyPage <= 1}
                        onClick={() => setHistoryPage((p) => p - 1)}
                      >
                        <ChevronLeft size={16} /> Önceki
                      </button>
                      <button
                        disabled={historyPage * 20 >= total}
                        onClick={() => setHistoryPage((p) => p + 1)}
                      >
                        Sonraki <ChevronRight size={16} />
                      </button>
                    </div>
                  </footer>
                )}
              </section>
            </>
          )}
          {page === 'sources' && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">VERİNİN ARKASINDAKİ KAYNAKLAR</span>
                  <h1>İstihbarat kaynakları</h1>
                  <p>Kaynak kapsamını ve yapılandırmayı yönet. Bağlantıyı ayrı doğrula.</p>
                </div>
                <button
                  onClick={() =>
                    api<Config>('/config')
                      .then(setConfig)
                      .then(() => notify('Yapılandırma yenilendi.'))
                      .catch(fail)
                  }
                >
                  <RefreshCw size={16} /> Yenile
                </button>
              </div>
              <div className="source-grid">
                {config?.providers.map((p) => (
                  <section className="panel configuration-card" key={p.id}>
                    <div className="source-top">
                      <span className={'provider-icon ' + p.id}>{p.name[0]}</span>
                      <h2>{p.name}</h2>
                    </div>
                    <span className={'badge ' + (p.configured ? 'good' : 'warn')}>
                      {p.configured ? <Check size={13} /> : <Info size={13} />}{' '}
                      {p.configured ? 'Yapılandırılmış' : 'Anahtar gerekli'}
                    </span>
                    <p>
                      {p.id === 'internetdb'
                        ? 'Portlar, host adları ve pasif ağ görünürlüğü.'
                        : p.id === 'virustotal'
                          ? 'IP, domain ve dosya hash’leri için mevcut analiz raporları.'
                          : 'IP adreslerine ilişkin kötüye kullanım raporları.'}
                    </p>
                    <div className="type-list">
                      {p.types.map((t) => (
                        <span className="type-badge" key={t}>
                          {t.toUpperCase()}
                        </span>
                      ))}
                    </div>
                    {p.env && (
                      <div className="key-instructions">
                        <small>Sunucu ortam değişkeni</small>
                        <code>{p.env}</code>
                        <p>
                          Anahtarı sunucunun ortamında veya .streamlit/secrets.toml dosyasında
                          tanımlayın. Anahtar tarayıcıya gönderilmez.
                        </p>
                      </div>
                    )}
                    <button
                      className="secondary full"
                      disabled={!!testing}
                      onClick={() => void testSource(p.id)}
                    >
                      <Activity size={16} />
                      {testing === p.id ? 'Test ediliyor…' : 'Kaynağı test et'}
                    </button>
                    <small className="muted">
                      1.1.1.1 sorgusu; önbellek yoksa kotayı kullanır. Geçmişe kaydedilmez.
                    </small>
                    {sourceTests[p.id] && (
                      <div className="test-result">
                        <Badge status={sourceTests[p.id].status} />
                        <p>
                          {sourceTests[p.id].cached
                            ? 'Önbellek kullanıldı; canlı bağlantı doğrulanmadı.'
                            : sourceTests[p.id].status === 'ok'
                              ? 'Bu testte veri alındı.'
                              : sourceTests[p.id].message}
                        </p>
                        <small>{stamp(sourceTests[p.id].retrieved_at)}</small>
                      </div>
                    )}
                  </section>
                ))}
              </div>
              <div className="notice">
                <Info size={17} />
                <p>
                  Yapılandırılmış olmak sağlıklı bağlantı anlamına gelmez. Kaynakların hesap kotası
                  ve kullanım koşulları geçerlidir.
                </p>
              </div>
            </>
          )}
          {page === 'settings' && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">SANA UYGUN BİR ÇALIŞMA ALANI</span>
                  <h1>Ayarlar</h1>
                  <p>Görünüm tercihleri yalnızca bu tarayıcıda saklanır.</p>
                </div>
              </div>
              <section className="panel settings-panel">
                <div className="setting-row">
                  <div>
                    <h3>Görünüm</h3>
                    <p>Koyu veya açık çalışma alanı.</p>
                  </div>
                  <div className="segmented">
                    <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
                      <Moon size={16} />
                      Koyu
                    </button>
                    <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
                      <Sun size={16} />
                      Açık
                    </button>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <h3>Kompakt tablolar</h3>
                    <p>Daha fazla kaydı aynı alanda görüntüle.</p>
                  </div>
                  <input
                    aria-label="Kompakt tablolar"
                    type="checkbox"
                    role="switch"
                    checked={compact}
                    onChange={(e) => setCompact(e.target.checked)}
                  />
                </div>
                <div className="setting-row">
                  <div>
                    <h3>Hareket tercihi</h3>
                    <p>İşletim sisteminizin azaltılmış hareket tercihi otomatik uygulanır.</p>
                  </div>
                  <Activity size={20} />
                </div>
                <div className="setting-row">
                  <div>
                    <h3>Veri saklama</h3>
                    <p>
                      Mevcut SQLite arşivi kullanılır. Yedeklemek için uygulamayı durdurup
                      veritabanı dosyasını kopyalayın.
                    </p>
                  </div>
                  <Shield size={20} />
                </div>
              </section>
            </>
          )}
          <footer className="app-footer">
            <span>
              IoC Platform <i /> Intelligence Workspace
            </span>
            <span>Kanıta dayalı araştırma. Açık belirsizlik.</span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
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
              <>
                <span className="type-badge">{preview.kind.toUpperCase()}</span>
                <div className="preview-indicator">
                  <code>{preview.indicator}</code>
                  <CopyButton value={preview.indicator} notify={notify} />
                </div>
                <Badge status={preview.report.status} />
                <h3>Ne biliyoruz?</h3>
                <p>{preview.summary.headline}</p>
                <p className="muted small">{preview.summary.coverage}</p>
                <hr />
                <h3>Sonraki adım</h3>
                <p>{preview.summary.actions[0]}</p>
                <small>{stamp(preview.created_at)}</small>
                <button className="primary full" onClick={() => fullReport(preview)}>
                  Tam raporu aç <ArrowRight size={16} />
                </button>
              </>
            )
          )}
        </Modal>
      )}
      {command && (
        <Modal title="Hızlı erişim" onClose={() => setCommand(false)}>
          <label className="command-search">
            <Search size={20} />
            <input
              autoFocus
              placeholder="Sayfa ara veya gösterge yapıştır…"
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
                  <n.icon size={18} />
                  {n.label}
                  <ArrowUpRight size={15} />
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
                <ScanLine size={18} />
                Bu göstergeyi araştırma alanına taşı
                <ArrowRight size={15} />
              </button>
            )}
          </div>
          <p className="muted small">Gösterge taşımak sorgu göndermez. Esc ile kapat.</p>
        </Modal>
      )}
    </div>
  );
}

function Result({
  record,
  tab,
  setTab,
  config,
  notify,
  onNew,
  onRun,
  download,
  onSave,
}: {
  record: Analysis;
  tab: string;
  setTab: (s: string) => void;
  config: Config | null;
  notify: (s: string) => void;
  onNew: () => void;
  onRun: (p?: string[]) => void;
  download: (f: string) => void;
  onSave: (r: Analysis) => void;
}) {
  const [notes, setNotes] = useState(record.notes),
    [tags, setTags] = useState(record.tags),
    [state, setState] = useState(record.state),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setNotes(record.notes);
    setTags(record.tags);
    setState(record.state);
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
  const available = sources.filter((s) => s.status === 'ok').length;
  const hasGraph = record.relationships.edges.length > 0;
  const vt = sources.find((s) => s.provider === 'virustotal' && s.status === 'ok');
  const stats = vt?.data.stats as Record<string, number> | undefined;
  return (
    <div className="result-enter">
      <div className="result-breadcrumb">
        <button className="text-btn muted" onClick={onNew}>
          <ChevronLeft size={15} /> Yeni araştırma
        </button>
        <span className="muted small">Analiz / {record.id.slice(0, 8)}</span>
      </div>
      {record.report.demo && (
        <div className="notice">DEMO · Kurgusal bulgular · Canlı sorgu değil</div>
      )}
      <div className="result-header">
        <div>
          <div className="eyebrow">
            GÖSTERGE RAPORU <span className="type-badge">{record.kind.toUpperCase()}</span>
          </div>
          <div className="result-indicator">
            <h1>{record.indicator}</h1>
            <CopyButton value={record.indicator} notify={notify} />
          </div>
          <div className="result-meta">
            <Badge status={record.report.status} />
            <span>
              <Clock size={14} />
              {stamp(record.created_at)}
            </span>
          </div>
        </div>
        <div className="result-actions">
          <button onClick={() => onRun()}>
            <RefreshCw size={16} /> Yeniden analiz
          </button>
          <button className="primary" onClick={() => download('json')}>
            <Download size={16} /> JSON indir
          </button>
        </div>
      </div>
      <div className="result-tabs" role="tablist" aria-label="Analiz bölümleri">
        {[
          { label: 'Genel Bakış', icon: LayoutDashboard },
          { label: 'Kaynak Bulguları', icon: Layers },
          { label: 'İlişkiler', icon: Network },
          { label: 'Ham Veri', icon: FileJson },
        ].map(({ label, icon: Icon }) => (
          <button
            key={label}
            role="tab"
            id={'tab-' + label}
            aria-selected={tab === label}
            aria-controls="result-panel"
            tabIndex={tab === label ? 0 : -1}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
              e.preventDefault();
              const tabs = Array.from(
                e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                  '[role="tab"]:not(:disabled)',
                ),
              );
              const i = tabs.indexOf(e.currentTarget);
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? tabs.length - 1
                    : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
              tabs[next].focus();
              tabs[next].click();
            }}
            disabled={label === 'İlişkiler' && !hasGraph}
            onClick={() => setTab(label)}
          >
            <Icon size={16} />
            {label}
            {label === 'İlişkiler' && (
              <span className="count">{record.relationships.edges.length}</span>
            )}
          </button>
        ))}
      </div>
      {!hasGraph && (
        <p className="muted small relation-note">
          İlişkiler: kaynaklar bu analiz için ilişki verisi bildirmedi.
        </p>
      )}
      <div
        role="tabpanel"
        id="result-panel"
        aria-labelledby={'tab-' + tab}
        key={tab}
        className="tab-content"
      >
        {tab === 'Genel Bakış' && (
          <>
            <div className="result-grid">
              <section
                className={'panel verdict-panel ' + (record.summary.risk ? 'has-signal' : '')}
              >
                <div className="eyebrow">
                  <Shield size={15} /> BULGU ÖZETİ
                </div>
                <h2>
                  {record.summary.risk
                    ? 'İncelenmesi gereken kaynak bulguları var'
                    : available
                      ? 'Kaynak verileri incelemeye hazır'
                      : 'Değerlendirme için veri yetersiz'}
                </h2>
                <p>{record.summary.headline}</p>
                <div className="verdict-foot">
                  <span>
                    {available}/{sources.length} kaynaktan veri
                  </span>
                  <span>Birleşik risk / güven puanı yok</span>
                </div>
              </section>
              <section className="panel next-step">
                <span className="eyebrow">
                  <ArrowUpRight size={15} /> SONRAKİ ADIM
                </span>
                <h3>Kanıtı bağlamıyla doğrula.</h3>
                <p>{record.summary.actions[0]}</p>
                <small>Yerel kayıt kontrolü analist tarafından yapılır.</small>
              </section>
            </div>
            {record.summary.differences.map((d) => (
              <div className="notice" key={d}>
                <Info size={18} />
                {d}
              </div>
            ))}
            <div className="section-head">
              <div>
                <h2>Kaynak kapsamı</h2>
                <p>Sorgu zamanı, kaynağın veriyi güncellediği zaman değildir.</p>
              </div>
              <button className="text-btn" onClick={() => setTab('Kaynak Bulguları')}>
                Ayrıntıları incele <ArrowRight size={15} />
              </button>
            </div>
            <div className="source-grid">
              {sources.map((s) => (
                <SourceCard
                  key={s.provider}
                  provider={s.provider}
                  source={s}
                  retry={() => onRun([s.provider])}
                />
              ))}
            </div>
            <div className="review-grid">
              <section className="panel evidence-panel">
                <h2>Değerlendirme bağlamı</h2>
                <p>{record.summary.coverage}</p>
                {stats ? (
                  <div className="detection-bars">
                    {Object.entries(stats).map(([key, value]) => (
                      <div key={key}>
                        <span>
                          {(
                            {
                              malicious: 'Zararlı',
                              suspicious: 'Şüpheli',
                              harmless: 'Zararsız sınıflaması',
                              undetected: 'Tespit yok',
                            } as Record<string, string>
                          )[key] || key}
                        </span>
                        <div>
                          <i
                            className={key}
                            style={{
                              width: `${Math.max(0, (value / Math.max(1, ...Object.values(stats))) * 100)}%`,
                            }}
                          />
                        </div>
                        <b>{value}</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">
                    Karşılaştırılabilir tespit istatistiği bildirilmedi. Eksik değerler sıfır kabul
                    edilmez.
                  </p>
                )}
                <p className="small muted">
                  Tespit yokluğu güvenlik kanıtı değildir. Portlar ve host adları yalnızca ağ
                  bağlamıdır.
                </p>
                {record.report.indicator.original_input !== record.indicator && (
                  <>
                    <h4>Özgün girdi</h4>
                    <code className="break">{record.report.indicator.original_input}</code>
                  </>
                )}
              </section>
              <form className="panel review-form" onSubmit={save}>
                <div className="section-head">
                  <h2>Analist değerlendirmesi</h2>
                  <span className="badge neutral">Yerel kayıt</span>
                </div>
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
                    placeholder="olay-2026-01, inceleme"
                  />
                </label>
                <label>
                  Analist notu
                  <textarea
                    value={notes}
                    maxLength={10000}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Bulgular, bağlam ve sonraki adım…"
                    rows={3}
                  />
                </label>
                <small className="muted">Tamamlandı, güvenli hükmü değil inceleme durumudur.</small>
                {error && (
                  <p role="alert" className="field-error">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={saving}>
                  {saving ? 'Kaydediliyor…' : 'Değerlendirmeyi kaydet'}
                  <Check size={15} />
                </button>
              </form>
            </div>
          </>
        )}
        {tab === 'Kaynak Bulguları' && (
          <div className="technical-sources">
            {sources.map((s) => (
              <section className="panel" key={s.provider}>
                <SourceCard provider={s.provider} source={s} retry={() => onRun([s.provider])} />
                {s.status === 'ok' && (
                  <details>
                    <summary>Teknik alanları göster</summary>
                    <dl className="technical-fields">
                      {Object.entries(s.data)
                        .filter(([, v]) => v !== null)
                        .map(([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>
                              <pre>
                                {typeof value === 'object'
                                  ? JSON.stringify(value, null, 2)
                                  : String(value)}
                              </pre>
                            </dd>
                          </div>
                        ))}
                    </dl>
                  </details>
                )}
              </section>
            ))}
          </div>
        )}
        {tab === 'İlişkiler' && hasGraph && <Graph key={record.id} data={record.relationships} />}
        {tab === 'Ham Veri' && (
          <section className="panel raw-panel">
            <div className="section-head">
              <div>
                <h2>Rapor verisi</h2>
                <p>JSON tam kaynak bulgularını içerir; CSV sorgu ve inceleme özetidir.</p>
              </div>
              <button onClick={() => download('csv')}>
                <Download size={16} />
                CSV özeti
              </button>
            </div>
            <pre>{JSON.stringify(record.report, null, 2)}</pre>
          </section>
        )}
      </div>
    </div>
  );
}
