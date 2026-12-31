import { useState, useRef, useMemo } from 'react';
import { ZoomIn, ZoomOut, Maximize, Network, Crosshair } from 'lucide-react';
import { GraphData, stamp, providerNames } from './types';

type Point = { x: number; y: number };
type Layout = { width: number; height: number; layered: boolean; positions: Record<string, Point> };

const KIND_NAMES: Record<string, string> = {
  ip: 'IP adresi',
  domain: 'Alan adı',
  hash: 'Dosya hash',
  asn: 'Otonom sistem',
  prefix: 'BGP prefix',
  aile: 'Zararlı yazılım ailesi',
  aktör: 'Tehdit aktörü',
};
const KIND_SHORT: Record<string, string> = {
  ip: 'IP',
  domain: 'DOM',
  hash: 'HASH',
  asn: 'AS',
  prefix: 'NET',
  aile: 'MAL',
  aktör: 'APT',
};
const PIVOTABLE = new Set(['ip', 'domain', 'hash']);
const COLUMN_X = [70, 330, 610];
const ROW = 24;

/** Katmanlı yerleşim: kök → doğrudan bağlantılar → ikinci adım. İkinci katman, bağlı olduğu
 * düğümlerin ortalama yüksekliğine dizilir; böylece çizgiler daha az kesişir. */
function layered(data: GraphData): Layout {
  const byLayer: string[][] = [[], [], []];
  data.nodes.forEach((n) => byLayer[Math.min(2, n.layer ?? (n.id === 'root' ? 0 : 1))].push(n.id));
  const value = Object.fromEntries(data.nodes.map((n) => [n.id, n.value]));
  const kind = Object.fromEntries(data.nodes.map((n) => [n.id, n.kind]));
  byLayer[1].sort((a, b) => kind[a].localeCompare(kind[b]) || value[a].localeCompare(value[b]));
  const rows = Math.max(byLayer[1].length, byLayer[2].length, 1);
  const height = Math.max(460, rows * ROW + 60);
  const positions: Record<string, Point> = {};
  const place = (ids: string[], x: number) => {
    const top = (height - (ids.length - 1) * ROW) / 2;
    ids.forEach((id, i) => (positions[id] = { x, y: top + i * ROW }));
  };
  place(byLayer[1], COLUMN_X[1]);
  const parentY = (id: string) => {
    const ys = data.edges
      .filter((e) => e.target === id && positions[e.source])
      .map((e) => positions[e.source].y);
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : height / 2;
  };
  byLayer[2].sort((a, b) => parentY(a) - parentY(b));
  place(byLayer[2], COLUMN_X[2]);
  positions.root = { x: COLUMN_X[0], y: height / 2 };
  return { width: byLayer[2].length ? 820 : 640, height, layered: true, positions };
}

function radial(data: GraphData): Layout {
  const positions: Record<string, Point> = {};
  const others = data.nodes.filter((n) => n.id !== 'root');
  positions.root = { x: 350, y: 230 };
  others.forEach((n, i) => {
    const angle = (i * Math.PI * 2) / Math.max(1, others.length);
    positions[n.id] = { x: 350 + 160 * Math.cos(angle), y: 230 + 165 * Math.sin(angle) };
  });
  return { width: 700, height: 460, layered: false, positions };
}

/** Dairesel görünümde etiketi düğümün merkezden uzak tarafına koyar. */
function radialLabel(id: string, p: Point) {
  const dx = p.x - 350,
    dy = p.y - 230;
  const length = Math.hypot(dx, dy);
  if (id === 'root' || length < 1) return { textAnchor: 'middle' as const, x: 0, y: 48 };
  const cos = dx / length;
  if (cos > 0.4) return { textAnchor: 'start' as const, x: 28, y: 4 };
  if (cos < -0.4) return { textAnchor: 'end' as const, x: -28, y: 4 };
  const y = dy < 0 ? -30 : 40;
  if (cos > 0.08) return { textAnchor: 'start' as const, x: -12, y };
  if (cos < -0.08) return { textAnchor: 'end' as const, x: 12, y };
  return { textAnchor: 'middle' as const, x: 0, y };
}

export function Graph({
  data,
  onInvestigate,
}: {
  data: GraphData;
  onInvestigate?: (value: string) => void;
}) {
  const layout = useMemo(
    () =>
      data.nodes.length > 14 || data.nodes.some((n) => (n.layer ?? 0) > 1)
        ? layered(data)
        : radial(data),
    [data],
  );
  const [selected, setSelected] = useState('root');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [positions, setPositions] = useState(layout.positions);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; ox: number; oy: number } | null>(null);
  const node = data.nodes.find((n) => n.id === selected)!;
  const edges = data.edges.filter((e) => e.source === selected || e.target === selected);
  const neighbours = new Set(edges.flatMap((e) => [e.source, e.target]));
  const cx = layout.width / 2,
    cy = layout.height / 2;
  const counts = data.nodes.reduce<Record<string, number>>(
    (acc, n) => ({ ...acc, [n.kind]: (acc[n.kind] || 0) + 1 }),
    {},
  );
  return (
    <div className="graph-layout">
      <div className="graph-board">
        <div className="graph-tools">
          <span>
            <Network size={16} /> Kaynak ilişkileri ·{' '}
            {Object.entries(counts)
              .map(([k, n]) => `${n} ${(KIND_NAMES[k] || k).toLowerCase()}`)
              .join(', ')}
          </span>
          <div>
            <button aria-label="Yakınlaştır" onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}>
              <ZoomIn size={17} />
            </button>
            <button aria-label="Uzaklaştır" onClick={() => setZoom((z) => Math.max(0.5, z - 0.2))}>
              <ZoomOut size={17} />
            </button>
            <button
              aria-label="Görünümü sıfırla"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setPositions(layout.positions);
              }}
            >
              <Maximize size={17} />
            </button>
          </div>
        </div>
        <svg
          ref={svg}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className={layout.layered ? 'layered' : ''}
          aria-label="Kaynakların bildirdiği gösterge ilişkileri"
          onPointerDown={(e) => {
            if (e.target === svg.current) {
              svg.current.setPointerCapture(e.pointerId);
              drag.current = { id: 'pan', x: e.clientX, y: e.clientY, ox: pan.x, oy: pan.y };
            }
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !svg.current) return;
            const ratio = layout.width / svg.current.getBoundingClientRect().width;
            const dx = (e.clientX - d.x) * ratio,
              dy = (e.clientY - d.y) * ratio;
            if (d.id === 'pan') setPan({ x: d.ox + dx, y: d.oy + dy });
            else
              setPositions((p) => ({ ...p, [d.id]: { x: d.ox + dx / zoom, y: d.oy + dy / zoom } }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {layout.layered && (
            <g className="graph-columns" aria-hidden>
              <text x={COLUMN_X[0] - 20} y="22">
                Gösterge
              </text>
              <text x={COLUMN_X[1] - 6} y="22">
                Doğrudan bağlantı
              </text>
              {layout.width > 700 && (
                <text x={COLUMN_X[2] - 6} y="22">
                  DNS çözümlemesi
                </text>
              )}
            </g>
          )}
          <g
            transform={`translate(${pan.x + cx * (1 - zoom)},${pan.y + cy * (1 - zoom)}) scale(${zoom})`}
          >
            {data.edges.map((e, i) => {
              const a = positions[e.source],
                b = positions[e.target];
              const active = e.source === selected || e.target === selected;
              const mid = (a.x + b.x) / 2;
              return layout.layered ? (
                <path
                  key={i}
                  d={`M${a.x},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`}
                  className={active ? 'edge selected' : 'edge'}
                />
              ) : (
                <line
                  key={i}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={active ? 'edge selected' : 'edge'}
                />
              );
            })}
            {data.nodes.map((n) => {
              const p = positions[n.id];
              const root = n.id === 'root';
              const small = layout.layered && !root;
              const label = small
                ? { textAnchor: 'start' as const, x: 12, y: 4 }
                : radialLabel(n.id, p);
              const max = small ? 30 : 20;
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.kind}: ${n.value}`}
                  aria-pressed={selected === n.id}
                  transform={`translate(${p.x},${p.y})`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(n.id);
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    svg.current?.setPointerCapture(e.pointerId);
                    setSelected(n.id);
                    drag.current = { id: n.id, x: e.clientX, y: e.clientY, ox: p.x, oy: p.y };
                  }}
                  className={
                    'graph-node kind-' +
                    n.kind +
                    (selected === n.id ? ' selected' : '') +
                    (neighbours.has(n.id) && selected !== n.id ? ' linked' : '')
                  }
                >
                  <circle r={root ? 29 : small ? 6 : 21} />
                  {!small && (
                    <text textAnchor="middle" y="4" className="node-kind">
                      {KIND_SHORT[n.kind] || n.kind.toUpperCase()}
                    </text>
                  )}
                  <text className="node-label" {...label}>
                    {n.value.length > max ? n.value.slice(0, max - 1) + '…' : n.value}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
        <p className="graph-hint">
          Düğümleri veya boş alanı sürükleyin. Klavyeyle düğüm seçebilirsiniz.
        </p>
      </div>
      <aside className="panel node-panel">
        <span className="eyebrow">Seçili varlık</span>
        <h3>{KIND_NAMES[node.kind] || node.kind}</h3>
        <code className="break">{node.value}</code>
        {onInvestigate && node.id !== 'root' && PIVOTABLE.has(node.kind) && (
          <button className="pivot-btn" onClick={() => onInvestigate(node.value)}>
            <Crosshair size={15} /> Bu varlığı araştır
          </button>
        )}
        <hr />
        <h4>Bağlantı kanıtı · {edges.length}</h4>
        <div className="edge-list">
          {edges.slice(0, 30).map((e, i) => (
            <div className="edge-proof" key={i}>
              <strong>{providerNames[e.provider] || e.provider}</strong>
              <p>{e.label}</p>
              <small>{stamp(e.retrieved_at)}</small>
            </div>
          ))}
          {edges.length > 30 && <p className="muted small">+{edges.length - 30} bağlantı daha</p>}
        </div>
        <p className="muted small">İlişki, zararlı faaliyet veya ortak sahiplik kanıtı değildir.</p>
      </aside>
    </div>
  );
}
