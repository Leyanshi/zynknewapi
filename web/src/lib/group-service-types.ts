/* Copyright (C) 2023-2026 QuantumNous — AGPL-3.0-or-later */
export const GROUP_SERVICE_TYPES = [
  'self_operated',
  'mixed',
  'integrated',
] as const

export type GroupServiceType = (typeof GROUP_SERVICE_TYPES)[number]

export function isGroupServiceType(value: unknown): value is GroupServiceType {
  return GROUP_SERVICE_TYPES.some((serviceType) => serviceType === value)
}
