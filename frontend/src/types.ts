export type Provider = {
  id: string;
  name: string;
  types: string[];
  configured: boolean;
  requires_key: boolean;
  env: string | null;
  description?: string;
  category?: string;
  homepage?: string;
};
export type Tone = 'finding' | 'context' | 'clean' | 'silent' | 'unreachable' | 'pending';
export type Fact = { label: string; value: string };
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
  facts?: Fact[];
  tone?: Tone;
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
  nodes: { id: string; value: string; kind: string; layer?: number }[];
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
  strip?: { provider: string; tone: Tone }[];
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
export const providerInfo: Record<string, { name: string; category: string }> = {
  threatfeeds: { name: 'Açık Tehdit Listeleri', category: 'Tehdit listesi' },
  otx: { name: 'AlienVault OTX', category: 'Topluluk istihbaratı' },
  subdomains: { name: 'Alt alan adları', category: 'Saldırı yüzeyi' },
  footprint: { name: 'Web ayak izi', category: 'Popülerlik, geçmiş, e-posta' },
  dshield: { name: 'SANS ISC DShield', category: 'Saldırı sensörleri' },
  ripestat: { name: 'RIPEstat', category: 'Yönlendirme ve konum' },
  reverseip: { name: 'Ters IP', category: 'Ortak barındırma' },
  urlscan: { name: 'urlscan.io', category: 'Geçmiş taramalar' },
  greynoise: { name: 'GreyNoise', category: 'İnternet taraması' },
  internetdb: { name: 'InternetDB', category: 'Ağ görünürlüğü' },
  rdap: { name: 'RDAP', category: 'Kayıt ve sahiplik' },
  dns: { name: 'DNS', category: 'Altyapı' },
  hashlookup: { name: 'CIRCL hashlookup', category: 'Bilinen dosya' },
  virustotal: { name: 'VirusTotal', category: 'Çoklu motor taraması' },
  abuseipdb: { name: 'AbuseIPDB', category: 'Kötüye kullanım raporu' },
};
export const providerNames: Record<string, string> = Object.fromEntries(
  Object.entries(providerInfo).map(([id, info]) => [id, info.name]),
);
export const toneNames: Record<Tone, string> = {
  finding: 'Bulgu bildirdi',
  context: 'Bağlam bildirdi',
  clean: 'Bulgu bildirmedi',
  silent: 'Kaydı yok',
  unreachable: 'Ulaşılamadı',
  pending: 'Bekleniyor',
};
export function toneOf(source?: Source): Tone {
  if (!source) return 'pending';
  if (source.tone) return source.tone;
  return source.status === 'ok'
    ? 'clean'
    : source.status === 'not_found'
      ? 'silent'
      : 'unreachable';
}
export const kindNames: Record<string, string> = {
  ip: 'IP adresi',
  domain: 'Alan adı',
  hash: 'Dosya hash',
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
