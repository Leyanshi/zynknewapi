export function getGroupLabel(group: string, names?: Record<string, string>) {
  return names && Object.hasOwn(names, group) ? names[group] || group : group
}

export function groupNameCollator(locale: string | undefined) {
  return new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
}

export function sortGroupOptions<T extends { value: string; label: string }>(
  options: readonly T[],
  locale: string | undefined
): T[] {
  const collator = groupNameCollator(locale)
  return [...options].sort((left, right) => {
    if (left.value === 'auto' && right.value !== 'auto') return -1
    if (right.value === 'auto' && left.value !== 'auto') return 1
    return (
      collator.compare(left.label, right.label) ||
      left.value.localeCompare(right.value)
    )
  })
}
