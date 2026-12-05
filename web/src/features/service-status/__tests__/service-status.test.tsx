import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ServiceStatusContent } from '..'
import type { GroupStatus } from '../api'

const queryKey = ['service-status', 'status-session']
const minuteRates = Array.from({ length: 60 }, (_, slot) =>
  slot === 0 ? 0 : null
)
const groups: GroupStatus[] = [
  {
    group: 'official',
    name: 'Official route',
    vendor: 'openai',
    short_success_rate: null,
    window_success_rate: 0,
    models: [
      {
        model_name: 'gpt-test',
        short_success_rate: null,
        window_success_rate: 0,
        minutes: minuteRates,
      },
    ],
  },
  {
    group: 'backup',
    name: 'Backup route',
    vendor: 'anthropic',
    short_success_rate: null,
    window_success_rate: 0,
    models: [
      {
        model_name: 'claude-test',
        short_success_rate: null,
        window_success_rate: 0,
        minutes: minuteRates,
      },
    ],
  },
]
const snapshot = {
  window_start: 1796472000,
  bucket_seconds: 60,
  short_window_minutes: 5,
  groups,
}

let client: QueryClient

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  useAuthStore.getState().auth.setBundle({
    access_token: 'test-token',
    token_type: 'Bearer',
    access_expires_at: 4_000_000_000,
    user: { id: 1, username: 'tester', role: 1 },
    session: {
      sid: 'status-session',
      current: true,
      login_method: 'test',
      ip: '',
      user_agent: '',
      created_at: 0,
      last_active_at: 0,
      expires_at: 4_000_000_000,
    },
  })
})

afterEach(() => {
  client.clear()
  useAuthStore.getState().auth.reset()
})

function renderStatus() {
  render(
    <QueryClientProvider client={client}>
      <ServiceStatusContent />
    </QueryClientProvider>
  )
}

describe('service status', () => {
  it('shows all vendors by default and lets the user filter and clear the filter', () => {
    client.setQueryData(queryKey, snapshot)
    renderStatus()

    expect(
      screen.getByRole('heading', { name: 'Official route' })
    ).toBeVisible()
    expect(screen.getByText('claude-test')).toBeVisible()

    const anthropic = screen.getByRole('button', { name: 'Anthropic' })
    fireEvent.click(anthropic)
    expect(anthropic).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('gpt-test')).not.toBeInTheDocument()
    expect(screen.getByText('claude-test')).toBeVisible()

    fireEvent.click(anthropic)
    expect(anthropic).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('gpt-test')).toBeVisible()
    expect(screen.getByText('claude-test')).toBeVisible()
  })

  it('shows an idle group first without losing the active models’ timelines', () => {
    client.setQueryData(queryKey, {
      ...snapshot,
      groups: [
        {
          group: 'archive',
          name: 'Archive route',
          short_success_rate: null,
          window_success_rate: null,
          models: [],
        },
        ...groups,
      ],
    })
    renderStatus()

    expect(screen.getByRole('heading', { name: 'Archive route' })).toBeVisible()
    expect(screen.getByText('No requests in the last hour')).toBeVisible()
    expect(screen.getByRole('slider', { name: /gpt-test/ })).toBeVisible()
  })

  it('makes an unsuccessful minute distinguishable from a minute without requests by keyboard', async () => {
    client.setQueryData(queryKey, snapshot)
    renderStatus()

    const timeline = screen.getByRole('slider', { name: /gpt-test/ })
    expect(timeline).toHaveAttribute('aria-valuemax', '59')
    expect(timeline).toHaveAttribute(
      'aria-valuetext',
      expect.stringContaining('No requests')
    )

    fireEvent.keyDown(timeline, { key: 'Home' })
    expect(timeline).toHaveAttribute(
      'aria-valuetext',
      expect.stringContaining('0.00%')
    )
    expect(await screen.findByRole('tooltip')).toHaveTextContent('0.00%')
    fireEvent.keyDown(timeline, { key: 'ArrowRight' })
    expect(timeline).toHaveAttribute(
      'aria-valuetext',
      expect.stringContaining('No requests')
    )
  })

  it('offers retry on a failed request and distinguishes an empty result', async () => {
    vi.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('Request failed'))
      .mockResolvedValueOnce({
        data: { success: true, data: { ...snapshot, groups: [] } },
      })
    renderStatus()

    expect(
      await screen.findByText('Unable to load service status')
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No data available')).toBeVisible()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })
})
