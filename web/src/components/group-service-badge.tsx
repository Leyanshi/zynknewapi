/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import CheckmarkBadge01Icon from '@hugeicons/core-free-icons/CheckmarkBadge01Icon'
import CircleIcon from '@hugeicons/core-free-icons/CircleIcon'
import MinusSignIcon from '@hugeicons/core-free-icons/MinusSignIcon'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import type { GroupServiceType } from '@/lib/group-service-types'

import '@/styles/group-service-badge.css'

export type { GroupServiceType } from '@/lib/group-service-types'

export function GroupServiceBadge(props: { serviceType: GroupServiceType }) {
  const { t } = useTranslation()
  let icon = MinusSignIcon
  let label = t('Integrated')
  if (props.serviceType === 'self_operated') {
    icon = CheckmarkBadge01Icon
    label = t('Self-operated')
  } else if (props.serviceType === 'mixed') {
    icon = CircleIcon
    label = t('Mixed')
  }

  return (
    <StatusBadge
      type='badge'
      copyable={false}
      className='group-service-badge shrink-0 border'
      data-group-service-type={props.serviceType}
    >
      <HugeiconsIcon
        icon={icon}
        className='size-3 shrink-0'
        strokeWidth={2.2}
        aria-hidden='true'
      />
      {label}
    </StatusBadge>
  )
}
