import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { ModelGroupSelector } from '@/components/model-group-selector'
import { getUserGroups } from '@/features/playground/api'
import { api } from '@/lib/api'

afterEach(() => vi.unstubAllGlobals())

it.each([
  { layout: 'desktop', width: 1024 },
  { layout: 'mobile', width: 375 },
])(
  'shows group metadata and allows keyboard selection on $layout',
  async ({ width }) => {
    vi.stubGlobal('innerWidth', width)
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          direct: {
            desc: 'Direct access',
            ratio: 1.25,
            service_type: 'self_operated',
          },
          relay: { ratio: 0, service_type: 'integrated' },
          hybrid: { desc: 'Mixed access', ratio: 1, service_type: 'mixed' },
          auto: { desc: 'Automatically chooses a group', ratio: 'auto' },
        },
      },
    })
    const groups = await getUserGroups()
    const changeGroup = vi.fn()
    const user = userEvent.setup()

    render(
      <ModelGroupSelector
        groups={groups}
        selectedGroup='direct'
        onGroupChange={changeGroup}
        models={[]}
        selectedModel=''
        onModelChange={vi.fn()}
      />
    )
    await user.click(screen.getByRole('combobox'))
    const direct = await screen.findByRole('button', {
      name: /direct/i,
      pressed: true,
    })
    expect(within(direct).getByText('Self-operated')).toBeVisible()
    expect(within(direct).getByText('Direct access')).toBeVisible()
    expect(within(direct).getByText('1.25x')).toBeVisible()

    const relay = screen.getByRole('button', { name: /relay/i, pressed: false })
    expect(within(relay).getByText('Integrated')).toBeVisible()
    expect(within(relay).getByText('0x')).toBeVisible()
    expect(
      within(screen.getByRole('button', { name: /hybrid/i })).getByText('Mixed')
    ).toBeVisible()
    expect(
      within(
        screen.getByRole('button', { name: /automatically chooses/i })
      ).getByText('Auto')
    ).toBeVisible()

    relay.focus()
    await user.keyboard('{Enter}')
    expect(changeGroup).toHaveBeenCalledWith('relay')
  }
)
