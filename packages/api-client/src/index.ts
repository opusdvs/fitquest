import createClient from 'openapi-fetch'
import type { paths } from './schema'

export type { components, operations, paths } from './schema'

export function createApiClient() {
  return createClient<paths>({ baseUrl: '/api/v1' })
}
