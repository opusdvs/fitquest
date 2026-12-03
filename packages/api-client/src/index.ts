import createClient from 'openapi-fetch'
import type { paths } from './schema'

export type { components, operations, paths } from './schema'

export function createApiClient() {
  return createClient<paths>({ baseUrl: '/api/v1' })
}

// Browsers supply Origin for same-origin mutations.
type BrowserOperation<T> = T extends { parameters: infer Parameters }
  ? Parameters extends { header: { Origin: string } }
    ? Omit<T, 'parameters'> & {
        parameters: Omit<Parameters, 'header'> &
          (keyof Omit<Parameters['header'], 'Origin'> extends never
            ? { header?: never }
            : { header: Omit<Parameters['header'], 'Origin'> })
      }
    : T
  : T

type BrowserPaths = {
  [Path in keyof paths]: {
    [Method in keyof paths[Path]]: BrowserOperation<paths[Path][Method]>
  }
}

export function createBrowserApiClient() {
  return createClient<BrowserPaths>({ baseUrl: '/api/v1', credentials: 'same-origin' })
}
