import { useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  SimulationNodeDatum,
} from 'd3-force';
import { Crosshair, Maximize, Minimize, ZoomIn, ZoomOut, LocateFixed } from 'lucide-react';
import { GraphData, providerNames, stamp } from './types';

/** Varlık türleri: her türün sabit bir rengi vardır; renk yalnızca türü anlatır, hükmü değil. */
export const KINDS: Record<string, { name: string; short: string }> = {
  ip: { name: 'IP adresi', short: 'IP' },
  domain: { name: 'Alan adı', short: 'DOM' },
  hash: { name: 'Dosya hash', short: 'HASH' },
  asn: { name: 'Otonom sistem', short: 'AS' },
  prefix: { name: 'BGP prefix', short: 'NET' },
  aile: { name: 'Zararlı yazılım ailesi', short: 'MAL' },
  aktör: { name: 'Tehdit aktörü', short: 'APT' },
};
const PIVOTABLE = new Set(['ip', 'domain', 'hash']);
const kindName = (k: string) => KINDS[k]?.name || k;

type Node = GraphData['nodes'][number] & SimulationNodeDatum & { degree: number };
type Placed = { nodes: Node[]; box: { x: number; y: number; w: number; h: number } };

/** Kuvvet yerleşimi bir kez, eşzamanlı hesaplanır: ekran titremez, test ortamında da aynı sonuç çıkar. */
function place(data: GraphData): Placed {
  const degree: Record<string, number> = {};
  data.edges.forEach((e) => {
    degree[e.source] = (degree[e.source] || 0) + 1;
    degree[e.target] = (degree[e.target] || 0) + 1;
  });
  const count = data.nodes.length;
  const nodes: Node[] = data.nodes.map((n, i) => {
    const angle = (i / Math.max(1, count)) * Math.PI * 2;
    return {
      ...n,
      degree: degree[n.id] || 0,
      x: n.id === 'root' ? 0 : Math.cos(angle) * 120,
      y: n.id === 'root' ? 0 : Math.sin(angle) * 120,
      ...(n.id === 'root' ? { fx: 0, fy: 0 } : {}),
    };
  });
  const links = data.edges.map((e) => ({ source: e.source, target: e.target }));
  const crowd = Math.min(1, 30 / Math.max(1, count));
  const simulation = forceSimulation(nodes)
    .force(
      'link',
      forceLink<Node, { source: string; target: string }>(links)
        .id((n) => n.id)
        .distance((l) => ((l.source as unknown as Node).id === 'root' ? 120 + count : 46))
        .strength(0.7),
    )
    .force('charge', forceManyBody().strength(-160 - 260 * crowd))
    .force(
      'collide',
      forceCollide<Node>().radius((n) => radius(n) + 10),
    )
    .force('x', forceX(0).strength(0.04))
    .force('y', forceY(0).strength(0.06))
    .stop();
  simulation.tick(320);
  const xs = nodes.map((n) => n.x || 0),
    ys = nodes.map((n) => n.y || 0);
  // Küçük ağlar dev görünmesin diye en küçük görüş alanı sabit; sağda etiket payı bırakılır.
  const minX = Math.min(...xs) - 60,
    maxX = Math.max(...xs) + 230,
    minY = Math.min(...ys) - 50,
    maxY = Math.max(...ys) + 50;
  const w = Math.max(600, maxX - minX),
    h = Math.max(380, maxY - minY, w * 0.6);
  const x = (minX + maxX) / 2 - w / 2,
    y = (minY + maxY) / 2 - h / 2;
  return { nodes, box: { x, y, w, h } };
}

function radius(n: { id: string; degree: number }) {
  if (n.id === 'root') return 17;
  return 5 + Math.min(8, Math.sqrt(n.degree) * 2.2);
}

export function Graph({
  data,
  onInvestigate,
  side,
}: {
  data: GraphData;
  onInvestigate?: (value: string) => void;
  side?: ReactNode;
}) {
  const placed = useMemo(() => place(data), [data]);
  const [selected, setSelected] = useState('root');
  const [hover, setHover] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const byId = useMemo(() => Object.fromEntries(placed.nodes.map((n) => [n.id, n])), [placed]);
  const visible = placed.nodes.filter((n) => n.id === 'root' || !hidden.has(n.kind));
  const shown = new Set(visible.map((n) => n.id));
  const edges = data.edges.filter((e) => shown.has(e.source) && shown.has(e.target));
  const focus = hover || selected;
  const near = new Set(
    edges
      .filter((e) => e.source === focus || e.target === focus)
      .flatMap((e) => [e.source, e.target]),
  );
  const node = byId[selected] || byId.root;
  const proof = data.edges.filter((e) => e.source === node.id || e.target === node.id);
  const neighbours = proof
    .map((e) => byId[e.source === node.id ? e.target : e.source])
    .filter(Boolean)
    .slice(0, 14);
  const counts = placed.nodes.reduce<Record<string, number>>(
    (acc, n) => (n.id === 'root' ? acc : { ...acc, [n.kind]: (acc[n.kind] || 0) + 1 }),
    {},
  );
  const many = visible.length > 36;
  // Büyük ağda görüş alanı genişler; yazı ekranda aynı boyda kalsın.
  const scale = Math.max(1, placed.box.w / 900);

  // Tekerlekle yakınlaştırma sayfayı kaydırmasın diye pasif olmayan dinleyici.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => ({ ...v, k: Math.min(4, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.12 : 0.89))) }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [full]);

  const { box } = placed;
  const cx = box.x + box.w / 2,
    cy = box.y + box.h / 2;
  const toggle = (kind: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  return (
    <div className={full ? 'canvas full' : 'canvas'}>
      <aside className="canvas-rail">
        <h4>Varlık katmanları</h4>
        <ul className="layers">
          {Object.entries(counts).map(([kind, n]) => (
            <li key={kind}>
              <label className={hidden.has(kind) ? 'off' : ''}>
                <input type="checkbox" checked={!hidden.has(kind)} onChange={() => toggle(kind)} />
                <span className={'swatch kind-' + kind} aria-hidden />
                <span className="layer-name">{kindName(kind)}</span>
                <span className="layer-count">{n}</span>
              </label>
            </li>
          ))}
          {!Object.keys(counts).length && (
            <li className="muted small">Kaynaklar bağlantı bildirmedi.</li>
          )}
        </ul>
        <p className="canvas-stats">
          {visible.length} düğüm · {edges.length} bağlantı
        </p>
        {side}
      </aside>

      <div className="canvas-stage">
        <div className="canvas-tools">
          <span>Düğüme tıkla: kanıtı sağda görünür. Tekerlek: yakınlaştır, sürükle: kaydır.</span>
          <div>
            <button
              aria-label="Yakınlaştır"
              onClick={() => setView((v) => ({ ...v, k: Math.min(4, v.k * 1.25) }))}
            >
              <ZoomIn size={16} />
            </button>
            <button
              aria-label="Uzaklaştır"
              onClick={() => setView((v) => ({ ...v, k: Math.max(0.4, v.k / 1.25) }))}
            >
              <ZoomOut size={16} />
            </button>
            <button aria-label="Görünümü sıfırla" onClick={() => setView({ k: 1, x: 0, y: 0 })}>
              <LocateFixed size={16} />
            </button>
            <button
              aria-label={full ? 'Tam ekrandan çık' : 'Tam ekran'}
              onClick={() => setFull((f) => !f)}
            >
              {full ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
          </div>
        </div>
        <svg
          ref={svg}
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          preserveAspectRatio="xMidYMid meet"
          aria-label="Kaynakların bildirdiği gösterge ilişkileri"
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget && !(e.target as Element).classList.contains('bg'))
              return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, ox: view.x, oy: view.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !svg.current) return;
            const ratio = box.w / svg.current.getBoundingClientRect().width || 1;
            setView((v) => ({
              ...v,
              x: d.ox + (e.clientX - d.x) * ratio,
              y: d.oy + (e.clientY - d.y) * ratio,
            }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <rect className="bg" x={box.x} y={box.y} width={box.w} height={box.h} />
          <g
            transform={`translate(${view.x + cx * (1 - view.k)},${view.y + cy * (1 - view.k)}) scale(${view.k})`}
          >
            {edges.map((e, i) => {
              const a = byId[e.source],
                b = byId[e.target];
              const on = e.source === focus || e.target === focus;
              return (
                <line
                  key={i}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={'link' + (on ? ' on' : focus !== 'root' ? ' dim' : '')}
                />
              );
            })}
            {visible.map((n) => {
              const root = n.id === 'root';
              const r = radius(n);
              const label = many
                ? root || n.id === focus || (focus !== 'root' && near.has(n.id)) || n.degree >= 6
                : true;
              const dim = focus !== 'root' && !near.has(n.id) && n.id !== focus;
              const text = n.value.length > 30 ? n.value.slice(0, 29) + '…' : n.value;
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.kind}: ${n.value}`}
                  aria-pressed={selected === n.id}
                  className={
                    'entity kind-' +
                    n.kind +
                    (root ? ' root' : '') +
                    (selected === n.id ? ' selected' : '') +
                    (dim ? ' dim' : '')
                  }
                  transform={`translate(${n.x},${n.y})`}
                  onClick={() => setSelected(n.id)}
                  onPointerEnter={() => setHover(n.id)}
                  onPointerLeave={() => setHover(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(n.id);
                    }
                  }}
                >
                  {root && <circle className="halo" r={r + 9} />}
                  <circle r={r} />
                  {root && (
                    <text className="glyph" y="4" textAnchor="middle">
                      {KINDS[n.kind]?.short || '●'}
                    </text>
                  )}
                  {label && (
                    <text
                      className="tag"
                      x={r + 6}
                      y={4 * scale}
                      style={{ fontSize: (root ? 13 : 10.5) * scale }}
                    >
                      {text}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <aside className="panel node-panel">
        <span className="eyebrow">Seçili varlık</span>
        <h3>
          <span className={'swatch kind-' + node.kind} aria-hidden /> {kindName(node.kind)}
        </h3>
        <code className="break">{node.value}</code>
        {onInvestigate && node.id !== 'root' && PIVOTABLE.has(node.kind) && (
          <button className="pivot-btn primary" onClick={() => onInvestigate(node.value)}>
            <Crosshair size={15} /> Bu varlığı araştır
          </button>
        )}
        <h4>Bağlantı kanıtı · {proof.length}</h4>
        <div className="edge-list">
          {proof.slice(0, 24).map((e, i) => (
            <div className="edge-proof" key={i}>
              <strong>{providerNames[e.provider] || e.provider}</strong>
              <p>{e.label}</p>
              <small>{stamp(e.retrieved_at)}</small>
            </div>
          ))}
          {proof.length > 24 && <p className="muted small">+{proof.length - 24} bağlantı daha</p>}
        </div>
        {neighbours.length > 0 && (
          <>
            <h4>Bağlı varlıklar</h4>
            <div className="neighbours">
              {neighbours.map((n) => (
                <button
                  key={n.id}
                  className={'nb kind-' + n.kind}
                  onClick={() => setSelected(n.id)}
                >
                  <span className={'swatch kind-' + n.kind} aria-hidden />
                  {n.value}
                </button>
              ))}
            </div>
          </>
        )}
        <p className="muted small">İlişki, zararlı faaliyet veya ortak sahiplik kanıtı değildir.</p>
      </aside>
    </div>
  );
}
