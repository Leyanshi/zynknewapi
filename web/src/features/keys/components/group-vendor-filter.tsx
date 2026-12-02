import { Check, LayoutGrid } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  GROUP_VENDORS,
  isGroupVendor,
  type GroupVendor,
} from '@/lib/group-vendors'
import { getLobeIcon } from '@/lib/lobe-icon'

export function GroupVendorFilter(props: {
  value: GroupVendor | undefined
  onChange: (value: GroupVendor | undefined) => void
}) {
  const { t } = useTranslation()

  return (
    <div className='space-y-2'>
      <p id='key-group-vendor-label' className='text-sm font-medium'>
        {t('Vendor category')}
      </p>
      <ToggleGroup
        aria-labelledby='key-group-vendor-label'
        value={props.value ? [props.value] : []}
        onValueChange={([value]) =>
          props.onChange(isGroupVendor(value) ? value : undefined)
        }
        className='grid w-full grid-cols-3 gap-2 sm:grid-cols-6'
        variant='outline'
        spacing={2}
      >
        {GROUP_VENDORS.map((vendor) => (
          <ToggleGroupItem
            key={vendor.value}
            value={vendor.value}
            className='group/vendor data-pressed:border-primary data-pressed:bg-primary/10 relative min-h-20 min-w-0 flex-col gap-2 rounded-xl p-2 text-center text-xs leading-tight whitespace-normal'
          >
            <span aria-hidden='true' className='flex items-center gap-1'>
              {vendor.icons.length > 0 ? (
                vendor.icons.map((icon) => (
                  <span key={icon}>{getLobeIcon(icon, 20)}</span>
                ))
              ) : (
                <LayoutGrid className='size-5' />
              )}
            </span>
            {t(vendor.label)}
            <Check
              aria-hidden='true'
              className='bg-primary text-primary-foreground absolute end-1 top-1 hidden size-4 rounded-full p-0.5 group-data-pressed/vendor:block'
            />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className='text-muted-foreground text-xs' aria-live='polite'>
        {props.value
          ? t('Choose a group from the selected vendor.')
          : t('Showing all available groups.')}
      </p>
    </div>
  )
}
