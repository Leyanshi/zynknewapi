import { createFileRoute, redirect } from '@tanstack/react-router'

import { ServiceStatus } from '@/features/service-status'
import { resolveAuthentication } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/status/')({
  beforeLoad: async ({ location }) => {
    await resolveAuthentication()

    const { auth } = useAuthStore.getState()
    if (!auth.user || !auth.accessToken) {
      throw redirect({ to: '/sign-in', search: { redirect: location.href } })
    }
  },
  component: ServiceStatus,
})
