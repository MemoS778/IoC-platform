export type Provider = {
  id: string;
  name: string;
  types: string[];
  configured: boolean;
  requires_key: boolean;
  env: string | null;
};
export type Source = {
  provider: string;
  status: string;
  message: string;
  finding: string;
  retrieved_at: string;
  source_updated_at: string | null;
  cached: boolean;
  retry_at?: string;
  report_url?: string;
  data: Record<string, unknown>;
};
export type Summary = {
  headline: string;
  coverage: string;
  risk: boolean;
  actions: string[];
  differences: string[];
};
export type GraphData = {
  nodes: { id: string; value: string; kind: string }[];
  edges: {
    source: string;
    target: string;
    provider: string;
    label: string;
    retrieved_at: string;
  }[];
};
export type Analysis = {
  id: string;
  indicator: string;
  kind: string;
  created_at: string;
  state: string;
  notes: string;
  tags: string;
  summary: Summary;
  relationships: GraphData;
  report: {
    indicator: { value: string; type: string; original_input: string };
    status: string;
    created_at: string;
    sources: Source[];
    risk_score: null | number;
    demo?: boolean;
  };
};
export type Row = {
  id: string;
  indicator: string;
  kind: string;
  created_at: string;
  state: string;
  result_status: string;
  flagged: boolean;
  coverage: string;
  headline: string;
};
export type Config = {
  providers: Provider[];
  states: string[];
  statuses: Record<string, string>;
  types: string[];
};
export type Job = {
  state: 'running' | 'done' | 'error';
  sources: Source[];
  record?: Analysis;
  report?: Analysis['report'];
  error?: string;
};
export type BatchItem = {
  input: string;
  valid: boolean;
  value?: string;
  kind?: string;
  status: string;
  message?: string;
  duplicate?: boolean;
  record_id?: string | null;
  report_status?: string | null;
};
export type BatchJob = {
  state: 'running' | 'done' | 'error' | 'cancelled';
  kind: 'batch';
  items: BatchItem[];
  error?: string;
};
export const providerNames: Record<string, string> = {
  internetdb: 'InternetDB',
  virustotal: 'VirusTotal',
  abuseipdb: 'AbuseIPDB',
};
export const statusNames: Record<string, string> = {
  ok: 'Veri alındı',
  not_found: 'Kayıt yok',
  missing_key: 'Anahtar gerekli',
  unauthorized: 'Erişim reddedildi',
  rate_limited: 'Kota / bekleme',
  timeout: 'Zaman aşımı',
  error: 'Kaynak hatası',
  invalid_response: 'Yanıt doğrulanamadı',
  complete: 'Tamamlandı',
  partial: 'Kısmi sonuç',
  unavailable: 'Sorgulanamadı',
};
export function stamp(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat('tr-TR', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(value)) + ' UTC'
    : 'Kaynak bildirmedi';
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'X-Ioc-Request': '1', ...options.headers },
  });
  if (!res.ok) {
    let msg = 'İstek tamamlanamadı.';
    try {
      const body = await res.json();
      msg = typeof body.detail === 'string' ? body.detail : msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}
