import { useState, useRef } from 'react';
import { ZoomIn, ZoomOut, Maximize, Network } from 'lucide-react';
import { GraphData, stamp, providerNames } from './types';

/** Etiketi düğümün merkezden uzak tarafına koyar; komşu etiketler üst üste binmez. */
function labelPlacement(id: string, p: { x: number; y: number }) {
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

export function Graph({ data }: { data: GraphData }) {
  const [selected, setSelected] = useState('root');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const initial = () =>
    Object.fromEntries(
      data.nodes.map((n, i) => [
        n.id,
        i === 0
          ? { x: 350, y: 230 }
          : {
              x: 350 + 160 * Math.cos(((i - 1) * Math.PI * 2) / Math.max(1, data.nodes.length - 1)),
              y: 230 + 165 * Math.sin(((i - 1) * Math.PI * 2) / Math.max(1, data.nodes.length - 1)),
            },
      ]),
    );
  const [positions, setPositions] = useState(initial);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; ox: number; oy: number } | null>(null);
  const node = data.nodes.find((n) => n.id === selected)!;
  const edges = data.edges.filter((e) => e.source === selected || e.target === selected);
  return (
    <div className="graph-layout">
      <div className="graph-board">
        <div className="graph-tools">
          <span>
            <Network size={16} /> Kaynak ilişkileri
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
                setPositions(initial());
              }}
            >
              <Maximize size={17} />
            </button>
          </div>
        </div>
        <svg
          ref={svg}
          viewBox="0 0 700 460"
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
            const ratio = 700 / svg.current.getBoundingClientRect().width;
            const dx = (e.clientX - d.x) * ratio,
              dy = (e.clientY - d.y) * ratio;
            if (d.id === 'pan') setPan({ x: d.ox + dx, y: d.oy + dy });
            else
              setPositions((p) => ({ ...p, [d.id]: { x: d.ox + dx / zoom, y: d.oy + dy / zoom } }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <g
            transform={`translate(${pan.x + 350 * (1 - zoom)},${pan.y + 230 * (1 - zoom)}) scale(${zoom})`}
          >
            {data.edges.map((e, i) => (
              <line
                key={i}
                x1={positions[e.source].x}
                y1={positions[e.source].y}
                x2={positions[e.target].x}
                y2={positions[e.target].y}
                className={
                  e.source === selected || e.target === selected ? 'edge selected' : 'edge'
                }
              />
            ))}
            {data.nodes.map((n) => (
              <g
                key={n.id}
                role="button"
                tabIndex={0}
                aria-label={`${n.kind}: ${n.value}`}
                aria-pressed={selected === n.id}
                transform={`translate(${positions[n.id].x},${positions[n.id].y})`}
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
                  drag.current = {
                    id: n.id,
                    x: e.clientX,
                    y: e.clientY,
                    ox: positions[n.id].x,
                    oy: positions[n.id].y,
                  };
                }}
                className={'graph-node ' + (selected === n.id ? 'selected' : '')}
              >
                <circle r={n.id === 'root' ? 29 : 21} />
                <text textAnchor="middle" y="5" className="node-kind">
                  {n.kind.toUpperCase()}
                </text>
                <text className="node-label" {...labelPlacement(n.id, positions[n.id])}>
                  {n.value.length > 20 ? n.value.slice(0, 19) + '…' : n.value}
                </text>
              </g>
            ))}
          </g>
        </svg>
        <p className="graph-hint">
          Düğümleri veya boş alanı sürükleyin. Klavyeyle düğüm seçebilirsiniz.
        </p>
      </div>
      <aside className="panel node-panel">
        <span className="eyebrow">Seçili varlık</span>
        <h3>{node.kind === 'ip' ? 'IP adresi' : 'Domain'}</h3>
        <code className="break">{node.value}</code>
        <hr />
        <h4>Bağlantı kanıtı</h4>
        {edges.map((e, i) => (
          <div className="edge-proof" key={i}>
            <strong>{providerNames[e.provider]}</strong>
            <p>{e.label}</p>
            <small>{stamp(e.retrieved_at)}</small>
          </div>
        ))}
        <p className="muted small">İlişki, zararlı faaliyet veya ortak sahiplik kanıtı değildir.</p>
      </aside>
    </div>
  );
}
