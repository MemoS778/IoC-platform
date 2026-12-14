import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { SettingsPage } from './SettingsPage';
import { SourcesPage } from './SourcesPage';
import { Config } from '../types';
afterEach(cleanup);

const config = {
  providers: [
    {
      id: 'internetdb',
      name: 'InternetDB',
      types: ['ip'],
      configured: true,
      requires_key: false,
      env: null,
    },
    {
      id: 'virustotal',
      name: 'VirusTotal',
      types: ['ip', 'domain', 'hash'],
      configured: false,
      requires_key: true,
      env: 'VIRUSTOTAL_API_KEY',
    },
  ],
} as unknown as Config;

test('sources page shows configuration state and never asks for the key in the browser', () => {
  render(
    <SourcesPage
      config={config}
      setConfig={vi.fn()}
      notify={vi.fn()}
      fail={vi.fn()}
      testing=""
      testSource={vi.fn()}
      sourceTests={{}}
    />,
  );
  expect(screen.getByText('Yapılandırılmış')).toBeVisible();
  expect(screen.getByText('Anahtar gerekli')).toBeVisible();
  expect(screen.getByText('VIRUSTOTAL_API_KEY')).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test('sources page test button runs the selected provider and is disabled while testing', () => {
  const testSource = vi.fn().mockResolvedValue(undefined);
  const { rerender } = render(
    <SourcesPage
      config={config}
      setConfig={vi.fn()}
      notify={vi.fn()}
      fail={vi.fn()}
      testing=""
      testSource={testSource}
      sourceTests={{}}
    />,
  );
  fireEvent.click(screen.getAllByRole('button', { name: /Kaynağı test et/ })[1]);
  expect(testSource).toHaveBeenCalledWith('virustotal');
  rerender(
    <SourcesPage
      config={config}
      setConfig={vi.fn()}
      notify={vi.fn()}
      fail={vi.fn()}
      testing="virustotal"
      testSource={testSource}
      sourceTests={{}}
    />,
  );
  expect(screen.getByText('Test ediliyor…')).toBeVisible();
  screen
    .getAllByRole('button', { name: /test/i })
    .forEach((button) => expect(button).toBeDisabled());
});

test('settings page switches theme and compact tables', () => {
  const setTheme = vi.fn(),
    setCompact = vi.fn();
  render(<SettingsPage theme="dark" setTheme={setTheme} compact={false} setCompact={setCompact} />);
  expect(screen.getByRole('button', { name: /Koyu/ })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: /Açık/ }));
  expect(setTheme).toHaveBeenCalledWith('light');
  fireEvent.click(screen.getByRole('switch', { name: 'Kompakt tablolar' }));
  expect(setCompact).toHaveBeenCalledWith(true);
});
