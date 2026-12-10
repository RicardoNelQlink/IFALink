<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import DataTable, { type DataTableColumn, type TableSort } from '../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../components/FilterBar.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { useSessionStore } from '../../stores/session'
import { ROLE_OPTIONS, roleLabel, STATUS_OPTIONS } from './roles'
import { formatDateTime } from './format'
import UserDetailView from './UserDetailView.vue'
import { listUsers, type UserView } from './usersApi'

/**
 * Users (`admin.users`). The status filter is applied by the API and the list is read page by page
 * with its cursor. Search, role and sort work on the users loaded so far, because the API lists by
 * e-mail address and filters by status only. All of it lives in the route query, so Back from a
 * user restores the list as it was. Choosing a user opens their details, roles and scope in a panel beside the list
 * (frame 29); the chosen user is in the route query (`user`) too, and the list narrows to name, roles and status.
 */
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const columns: readonly DataTableColumn[] = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'roles', label: 'Roles', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'lastSignInAt', label: 'Last sign-in', sortable: true },
]

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

const status = computed(() => single(route.query['status']))
const chosen = computed(() => single(route.query['user']))
const shownColumns = computed(() => (chosen.value === '' ? columns : columns.filter((column) => ['name', 'roles', 'status'].includes(column.key))))

/** A change saved in the panel shows in the list at once. */
function onUpdated(user: UserView): void {
  list.items.value = list.items.value.map((item) => (item.id === user.id ? user : item))
}
const role = computed(() => single(route.query['role']))
const search = computed(() => single(route.query['q']))
const sort = computed<TableSort>(() => ({
  key: columns.some((column) => column.key === single(route.query['sort'])) ? single(route.query['sort']) : 'email',
  direction: single(route.query['dir']) === 'desc' ? 'desc' : 'asc',
}))

function setQuery(patch: Record<string, string>): void {
  const merged: LocationQueryRaw = { ...route.query, ...patch }
  const next = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== ''))
  void router.replace({ query: next })
}

const list = useKeysetList<UserView>(
  async (cursor, signal) => listUsers({ status: status.value, cursor }, signal),
  [status], { keepOnWatch: true }
)

function sortValue(user: UserView, key: string): string {
  switch (key) {
    case 'name':
      return user.displayName.toLowerCase()
    case 'roles':
      return user.roles.map(roleLabel).join(', ').toLowerCase()
    case 'status':
      return user.status
    case 'lastSignInAt':
      return user.lastSignInAt ?? ''
    default:
      return user.email.toLowerCase()
  }
}

const visible = computed(() => {
  const needle = search.value.trim().toLowerCase()
  const matching = list.items.value.filter(
    (user) =>
      (role.value === '' || user.roles.includes(role.value)) &&
      (needle === '' || user.displayName.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)),
  )
  const factor = sort.value.direction === 'asc' ? 1 : -1
  return [...matching].sort((a, b) => factor * sortValue(a, sort.value.key).localeCompare(sortValue(b, sort.value.key)))
})

const tableState = computed(() => (list.state.value === 'data' && visible.value.length === 0 ? 'empty' : list.state.value))
const filtered = computed(() => status.value !== '' || role.value !== '' || search.value.trim() !== '')

const filters = computed<FilterDefinition[]>(() => [
  { key: 'status', label: 'Status', options: STATUS_OPTIONS, value: status.value },
  { key: 'role', label: 'Role', options: ROLE_OPTIONS, value: role.value },
])

function onSort(key: string): void {
  const same = sort.value.key === key
  setQuery({ sort: key, dir: same && sort.value.direction === 'asc' ? 'desc' : 'asc' })
}

const emptyMessage = computed(() => (filtered.value ? 'No users match these filters.' : 'There are no users yet.'))
const canInvite = computed(() => session.hasAnyPermission('admin.users'))
</script>

<template>
  <PageHeader
    title="Users"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Users' }]"
  >
    <template #actions>
      <RouterLink
        v-if="canInvite"
        class="button button--primary"
        to="/admin/users/new"
      >
        Invite user
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body">
    <FilterBar
      search-label="Search by name or e-mail"
      :search="search"
      :filters="filters"
      @update:search="setQuery({ q: $event })"
      @update:filter="(key, value) => setQuery({ [key]: value })"
    />
    <p class="list-note">
      Search, role and sorting apply to the users loaded so far. Use Load more to bring in further users.
    </p>
    <div :class="['users', { 'users--chosen': chosen !== '' }]">
      <DataTable
        label="Users"
        :columns="shownColumns"
        :rows="visible"
        :row-key="(user: UserView) => user.id"
        :row-to="(user: UserView) => ({ query: { ...route.query, user: user.id } })"
        :row-selected="(user: UserView) => user.id === chosen"
        :state="tableState"
        :error="list.error.value"
        :empty-message="emptyMessage"
        :sort="sort"
        :has-more="list.hasMore.value"
        :loading-more="list.loadingMore.value"
        :more-error="list.moreError.value?.title"
        @sort="onSort"
        @retry="list.reload"
        @load-more="list.loadMore"
      >
        <template #cell-name="{ row }">
          {{ row.displayName }}
          <span
            v-if="chosen !== ''"
            class="users__email"
          >{{ row.email }}</span>
        </template>
        <template #cell-roles="{ row }">
          {{ row.roles.map(roleLabel).join(', ') }}
        </template>
        <template #cell-status="{ row }">
          <StatusPill :status="row.status" />
        </template>
        <template #cell-lastSignInAt="{ row }">
          {{ formatDateTime(row.lastSignInAt) }}
        </template>
        <template #empty-action>
          <RouterLink
            v-if="canInvite && !filtered"
            class="button button--primary"
            to="/admin/users/new"
          >
            Invite user
          </RouterLink>
        </template>
      </DataTable>
      <aside
        v-if="chosen !== ''"
        class="users__panel"
        aria-label="Chosen user"
      >
        <UserDetailView
          :key="chosen"
          :user-id="chosen"
          embedded
          @updated="onUpdated"
          @close="setQuery({ user: '' })"
        />
      </aside>
    </div>
  </div>
</template>

<style scoped>
.users {
  display: grid;
  gap: 1.25rem;
  align-items: start;
}

.users--chosen {
  grid-template-columns: minmax(0, 1fr) minmax(20rem, 27rem);
}

@media (width < 64rem) {
  .users--chosen {
    grid-template-columns: minmax(0, 1fr);
  }
}

.users__email {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 400;
}

.list-note {
  margin: 0 0 1rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
