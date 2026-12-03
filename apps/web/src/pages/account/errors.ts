type FieldError = {
  field: string
  message: string
  location?: 'body' | 'query' | 'path'
}

type RequestError = {
  status: number
  code: string
  message: string
  fieldErrors?: FieldError[]
  retryAfter?: number
}

export function asRequestError(error: unknown): RequestError | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number' &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error as RequestError
  }
  return undefined
}

export function fieldMessage(error: RequestError | undefined, field: string) {
  return error?.fieldErrors?.find(
    (entry) => (entry.location === undefined || entry.location === 'body') && entry.field === field,
  )?.message
}

export function generalMessage(error: RequestError | undefined, fields: string[]) {
  return error?.fieldErrors?.find(
    (entry) => (entry.location !== undefined && entry.location !== 'body') || !fields.includes(entry.field),
  )?.message
}
