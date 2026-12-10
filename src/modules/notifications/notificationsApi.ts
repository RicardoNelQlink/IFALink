import { useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/** A notification as `GET /api/notifications` lists it and the hub pushes it (E01-R26). */
export interface NotificationView {
  id: string
  type: string
  title: string
  body: string
  /** The record type the notification links to: Case or Task. */
  linkEntityType: string
  linkEntityId: string
  createdAt: string
  /** Null while the notification is unread. */
  readAt: string | null
}

export interface NotificationPageView {
  items: NotificationView[]
  nextCursor: string | null
}

/** The largest page the API returns. */
export const NOTIFICATION_PAGE_LIMIT = 200

export function notificationListPath(unreadOnly: boolean, limit: number | null, cursor: string | null): string {
  const query: string[] = []
  if (unreadOnly) {
    query.push('unread=true')
  }
  if (limit !== null) {
    query.push(`limit=${String(limit)}`)
  }
  if (cursor !== null) {
    query.push(`cursor=${encodeURIComponent(cursor)}`)
  }
  return query.length === 0 ? '/api/notifications' : `/api/notifications?${query.join('&')}`
}

/** `GET /api/notifications`: the caller's notifications, newest first. */
export function listNotifications(
  options: { unreadOnly?: boolean; limit?: number; cursor?: string | null; signal?: AbortSignal } = {},
): Promise<NotificationPageView> {
  const path = notificationListPath(options.unreadOnly === true, options.limit ?? null, options.cursor ?? null)
  return useApi().get<NotificationPageView>(path, options.signal === undefined ? undefined : { signal: options.signal })
}

/** `POST /api/notifications/{id}/read`: marks the caller's notification read and returns it. */
export function markNotificationRead(id: string): Promise<NotificationView> {
  return useApi().post<NotificationView>(apiPath('/api/notifications', id, 'read'))
}

/** `POST /api/notifications/read-all`: marks every unread notification of the caller read; `marked` is how many were marked now. */
export interface NotificationsMarkedRead {
  marked: number
}

export function markAllNotificationsRead(): Promise<NotificationsMarkedRead> {
  return useApi().post<NotificationsMarkedRead>('/api/notifications/read-all')
}

/**
 * The screen a notification opens (E01-R27): the case, the task's detail screen, or the reports menu for an export that is ready. Null for a record type this
 * version does not know.
 */
export function notificationTarget(notification: Pick<NotificationView, 'linkEntityType' | 'linkEntityId'>): string | null {
  switch (notification.linkEntityType) {
    case 'Case':
      return apiPath('/cases', notification.linkEntityId)
    case 'Task':
      return apiPath('/tasks', notification.linkEntityId)
    case 'ReportExport':
      // A background export that is ready (ADR-0057 decision 9): the reports menu lists the user's exports.
      return '/reports'
    default:
      return null
  }
}
