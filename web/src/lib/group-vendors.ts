export const GROUP_VENDORS = [
  { value: 'openai', label: 'OpenAI', icons: ['OpenAI'] },
  { value: 'anthropic', label: 'Anthropic', icons: ['Claude.Color'] },
  {
    value: 'domestic',
    label: 'Chinese models',
    icons: ['DeepSeek.Color', 'Moonshot'],
  },
  { value: 'google', label: 'Google', icons: ['Gemini.Color'] },
  { value: 'xai', label: 'SpaceXSI', icons: ['Grok'] },
  { value: 'other', label: 'Other', icons: [] },
] as const

export type GroupVendor = (typeof GROUP_VENDORS)[number]['value']
export type GroupMetadata = { name?: string; vendor?: GroupVendor }

export function isGroupVendor(value: unknown): value is GroupVendor {
  return GROUP_VENDORS.some((vendor) => vendor.value === value)
}
