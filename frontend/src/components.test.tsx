import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { SourceCard, CopyButton } from './components';
import { Graph } from './Graph';
import { Source } from './types';
afterEach(cleanup);
const source: Source = {
  provider: 'internetdb',
  status: 'ok',
  finding: '443 portu bildirildi.',
  message: '',
  retrieved_at: '2026-10-27T10:00:00Z',
  source_updated_at: null,
  cached: false,
  data: {},
};
test('partial failure does not hide available evidence or imply safety', () => {
  render(
    <>
      <SourceCard provider="internetdb" source={source} />
      <SourceCard
        provider="abuseipdb"
        source={{
          ...source,
          provider: 'abuseipdb',
          status: 'timeout',
          finding: 'Kaynak verisi alınamadı.',
        }}
      />
    </>,
  );
  expect(screen.getByText('443 portu bildirildi.')).toBeVisible();
  expect(screen.getByText('Zaman aşımı')).toBeVisible();
  // Kaynak veri zamanı bilinmiyorsa uydurulmaz; satır hiç gösterilmez.
  document
    .querySelectorAll('.t-meta')
    .forEach((meta) => expect(meta.textContent).not.toContain('Kaynak verisi'));
  expect(screen.queryByText('Güvenli')).not.toBeInTheDocument();
});
test('pending source has no fabricated percentage or verdict', () => {
  render(<SourceCard provider="virustotal" />);
  expect(screen.getByText('Bekleniyor')).toBeVisible();
  expect(screen.queryByText(/%|Güvenli/)).not.toBeInTheDocument();
});
test('copy preserves the full hash', async () => {
  const value = 'a'.repeat(64),
    writeText = vi.fn().mockResolvedValue(undefined),
    notify = vi.fn();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  render(<CopyButton value={value} notify={notify} />);
  fireEvent.click(screen.getByRole('button', { name: 'Göstergeyi kopyala' }));
  expect(writeText).toHaveBeenCalledWith(value);
});
test('graph keyboard selection displays actual relationship evidence', () => {
  render(
    <Graph
      data={{
        nodes: [
          { id: 'root', value: '1.1.1.1', kind: 'ip' },
          { id: 'n1', value: 'host.example', kind: 'domain' },
        ],
        edges: [
          {
            source: 'root',
            target: 'n1',
            provider: 'internetdb',
            label: 'Bildirilen host adı',
            retrieved_at: '2026-10-27T10:00:00Z',
          },
        ],
      }}
    />,
  );
  const node = screen.getByRole('button', { name: 'domain: host.example' });
  fireEvent.keyDown(node, { key: 'Enter' });
  expect(node).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Bildirilen host adı')).toBeVisible();
});
