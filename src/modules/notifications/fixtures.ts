import type { NotificationView } from './notificationsApi'

/** Obviously fake notifications for tests: low-entropy GUIDs and example text. */
let next = 0

/**
 * A notification as the hub pushes it to its recipient (ADR-0022, ADR-0065): its type, and the type and identifier of the
 * record it links to. The title and body are text for the notification centre only; no screen builds a row from them.
 */
export function pushedNotification(type: string, linkEntityType: string, linkEntityId: string, overrides: Partial<NotificationView> = {}): NotificationView {
  next += 1
  return {
    id: `00000000-0000-4000-8000-0000000b${String(next).padStart(4, '0')}`,
    type,
    title: 'Pushed title that no list shows',
    body: 'Pushed body that no list shows',
    linkEntityType,
    linkEntityId,
    createdAt: '2026-11-04T08:00:00Z',
    readAt: null,
    ...overrides,
  }
}
