import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { BatchPage } from './BatchPage';
import { Config } from '../types';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
  ],
} as unknown as Config;

function respond(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

test('batch submits pasted indicators and lists per-item outcomes without a verdict', async () => {
  const fetchMock = vi.fn((url: string, options?: RequestInit) => {
    if (url === '/api/batches') {
      expect(JSON.parse(String(options?.body))).toEqual({
        text: '1.1.1.1\n10.0.0.1',
        providers: ['internetdb'],
      });
      return respond({ job_id: 'job1' });
    }
    return respond({
      state: 'done',
      kind: 'batch',
      items: [
        {
          input: '1.1.1.1',
          valid: true,
          value: '1.1.1.1',
          kind: 'ip',
          status: 'done',
          record_id: 'r1',
          report_status: 'complete',
        },
        {
          input: '10.0.0.1',
          valid: false,
          status: 'invalid',
          message: 'Genel kullanıma açık bir IP adresi değil.',
        },
      ],
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  const openRecord = vi.fn(),
    onFinished = vi.fn(),
    notify = vi.fn();
  render(
    <BatchPage
      config={config}
      notify={notify}
      fail={vi.fn()}
      openRecord={openRecord}
      onFinished={onFinished}
    />,
  );
  fireEvent.change(screen.getByLabelText(/Göstergeler/), {
    target: { value: '1.1.1.1\n10.0.0.1' },
  });
  expect(screen.getByText('(2 girdi)')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Toplu analizi başlat/ }));
  await waitFor(() => expect(onFinished).toHaveBeenCalled());
  expect(notify).toHaveBeenCalledWith('Toplu sorgu tamamlandı.');
  expect(screen.getByText('Geçersiz')).toBeVisible();
  expect(screen.getByText('Genel kullanıma açık bir IP adresi değil.')).toBeVisible();
  expect(screen.queryByText(/Güvenli/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Raporu aç' }));
  expect(openRecord).toHaveBeenCalledWith('r1');
});

test('start is disabled without input', () => {
  render(
    <BatchPage
      config={config}
      notify={vi.fn()}
      fail={vi.fn()}
      openRecord={vi.fn()}
      onFinished={vi.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: /Toplu analizi başlat/ })).toBeDisabled();
});
