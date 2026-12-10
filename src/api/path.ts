/**
 * Builds an API path from a fixed prefix and the segments that vary (identifiers from a route or
 * a response). Each segment is percent-encoded, and an empty segment, `.` or `..` (also in encoded
 * form) is refused, so a crafted identifier can never change which endpoint is called.
 */
export function apiPath(prefix: string, ...segments: readonly string[]): string {
  const encoded = segments.map((segment) => {
    const decoded = safeDecode(segment)
    if (segment === '' || decoded === '' || decoded === '.' || decoded === '..' || /[/\\]/.test(decoded)) {
      throw new Error('An API path segment is not valid.')
    }
    return encodeURIComponent(segment)
  })
  return [prefix.replace(/\/+$/, ''), ...encoded].join('/')
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** The pattern a GUID route parameter must match; anything else is not a screen. */
export const GUID_PARAM = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
