import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type RateSummary = {
  short_success_rate: number | null
  window_success_rate: number | null
}

export type ModelStatus = RateSummary & {
  model_name: string
  minutes: (number | null)[]
}

export type GroupStatus = RateSummary & {
  group: string
  name?: string
  description?: string
  vendor?: string
  models: ModelStatus[]
}

type ServiceStatusResult = {
  window_start: number
  bucket_seconds: number
  short_window_minutes: number
  groups: GroupStatus[]
}

export async function getServiceStatus(
  signal: AbortSignal
): Promise<ServiceStatusResult> {
  const response = await api.get<{
    success: boolean
    data: ServiceStatusResult
  }>('/api/service-status', { signal })
  return requireServerSuccess(response.data).data
}
