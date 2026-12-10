import { expect, test, type APIRequestContext } from '@playwright/test'
import { apiAs, persona, PLATFORM_SUPPORT, saveBaseline, type Baseline, type Persona } from './support/system'

/**
 * The synthetic baseline (plan, section 5.3), created through the application's own API as each persona would create it: the
 * Super User onboards broker companies A and B, each first System Administrator activates their account, and A's System
 * Administrator creates the branches, the users of section 5.2, the brokerages and the brokers. Every name starts with "E2E" and
 * every address ends in @example.test. The seed version is recorded in the evidence; change it whenever this file changes what
 * it creates.
 */
export const SEED_VERSION = '1.2'

const REASON = 'E2E baseline'

interface Created {
  id: string
  code?: string
}

async function ok<T>(response: Awaited<ReturnType<APIRequestContext['post']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return (text === '' ? {} : JSON.parse(text)) as T
}

function tokenOf(link: string): string {
  const at = link.indexOf('#token=')
  expect(at, 'an activation link carries its token in the fragment').toBeGreaterThan(0)
  return link.slice(at + '#token='.length)
}

async function activate(who: Persona, link: string): Promise<void> {
  const api = await apiAs(who)
  try {
    await ok(await api.post('/api/activation', { data: { token: tokenOf(link) } }), `activate ${who.key}`)
  } finally {
    await api.dispose()
  }
}

async function onboard(code: string, name: string, administrator: Persona) {
  const platform = await apiAs(PLATFORM_SUPPORT)
  try {
    return await ok<{ tenant: { id: string; code: string; name: string; hostname: string }; administrator: { userId: string; activationLink: string } }>(
      await platform.post('/api/platform/tenants', {
        data: {
          code,
          name,
          hostname: `${code.toLowerCase()}.e2e.example.test`,
          timeZone: 'Africa/Johannesburg',
          seedProfile: 'ifalink',
          administrator: { email: administrator.email, firstName: 'E2E', surname: administrator.displayName.replace(/^E2E /, ''), displayName: administrator.displayName },
        },
      }),
      `onboard ${code}`,
    )
  } finally {
    await platform.dispose()
  }
}

test('baseline: broker companies A and B, the personas and the master data', async () => {
  test.setTimeout(300_000)
  const personas: Baseline['personas'] = {}
  const records: Baseline['records'] = {}
  const tenants: Baseline['tenants'] = {}

  // Broker company A, with the IFAnet configuration, and its first System Administrator.
  const aSa = persona('a-sa', 1, 'E2E A System Administrator')
  const a = await onboard('E2EA', 'E2E Broker Company A', aSa)
  tenants['A'] = a.tenant
  await activate(aSa, a.administrator.activationLink)
  personas['A-SA'] = { ...aSa, userId: a.administrator.userId, tenant: 'A' }

  const admin = await apiAs(aSa)
  try {
    const region = await ok<Created>(await admin.post('/api/admin/regions', { data: { name: 'E2E Region', reason: REASON } }), 'region')
    records['region'] = region.id
    for (const [key, name] of [
      ['branch.north', 'E2E North'],
      ['branch.south', 'E2E South'],
    ] as const) {
      const branch = await ok<Created>(await admin.post('/api/admin/branches', { data: { name, regionId: region.id, reason: REASON } }), name)
      records[key] = branch.id
    }
    const north = records['branch.north'] ?? ''
    const south = records['branch.south'] ?? ''

    // The users of section 5.2, each invited by A-SA and activated by its own sign-in.
    // The staff record each user is linked to, where the role requires one (E02-C08) or the BRS names the user's staff role.
    const users: [string, number, string, string, { scopeType: string; scopeTargetId: string }[], boolean, string | null, string | null][] = [
      ['A-EA', 2, 'E2E A Executive Assistant', 'ExecutiveAssistant', [{ scopeType: 'Branch', scopeTargetId: north }, { scopeType: 'Branch', scopeTargetId: south }], false, 'GeneralAssistant', null],
      ['A-OM', 3, 'E2E A Operational Manager', 'OperationalManager', [{ scopeType: 'Branch', scopeTargetId: north }], false, 'AdministrationManager', north],
      ['A-OA', 4, 'E2E A Operational Administrator', 'OperationalAdministrator', [{ scopeType: 'Branch', scopeTargetId: north }], false, 'MarketingAssistant', north],
      ['A-OA2', 5, 'E2E A Operational Administrator South', 'OperationalAdministrator', [{ scopeType: 'Branch', scopeTargetId: south }], false, 'MarketingAssistant', south],
      ['A-OA3', 9, 'E2E A Operational Administrator North', 'OperationalAdministrator', [{ scopeType: 'Branch', scopeTargetId: north }], false, 'MarketingAssistant', north],
      ['A-GM', 6, 'E2E A General Manager', 'GeneralManager', [], true, null, null],
      ['A-EV', 7, 'E2E A Executive Viewer', 'ExecutiveViewer', [], false, null, null],
      ['A-GU', 8, 'E2E A General User', 'GeneralUser', [{ scopeType: 'Branch', scopeTargetId: north }], false, 'BrokerConsultant', north],
    ]
    for (const [key, index, displayName, role, scopes, isNational, staffRole, staffBranch] of users) {
      const who = persona(key.toLowerCase(), index, displayName)
      let staffRecordId: string | null = null
      if (staffRole !== null) {
        const staff = await ok<Created>(
          await admin.post('/api/admin/staff', { data: { fullName: displayName, roleType: staffRole, branchId: staffBranch, email: who.email, reason: REASON } }),
          `staff record ${key}`,
        )
        staffRecordId = staff.id
        records[`staff.${key}`] = staff.id
      }
      const created = await ok<{ id: string; activationLink: string }>(
        await admin.post('/api/admin/users', {
          data: { email: who.email, firstName: 'E2E', surname: displayName.replace(/^E2E /, ''), displayName, roles: [role], scopes, isNational, staffRecordId },
        }),
        `user ${key}`,
      )
      await activate(who, created.activationLink)
      personas[key] = { ...who, userId: created.id, tenant: 'A' }
    }

    // Two brokerages and four brokers, two per branch.
    for (const [suffix, branch] of [
      ['north', north],
      ['south', south],
    ] as const) {
      const brokerage = await ok<Created>(
        await admin.post('/api/admin/brokerages', { data: { name: `E2E Brokerage ${suffix === 'north' ? 'North' : 'South'}`, branchId: branch, reason: REASON } }),
        `brokerage ${suffix}`,
      )
      records[`brokerage.${suffix}`] = brokerage.id
      for (const number of [1, 2]) {
        const broker = await ok<Created>(
          await admin.post('/api/admin/brokers', {
            data: {
              firstNames: 'E2E',
              surname: `Broker ${suffix === 'north' ? 'North' : 'South'} ${String(number)}`,
              brokerageId: brokerage.id,
              branchId: branch,
              email: `broker.${suffix}.${String(number)}.e2e@example.test`,
              // The North brokers have their Broker Consultant (A-GU) and Marketing Assistant (A-OA), as report 3 lists them.
              ...(suffix === 'north' ? { brokerConsultantStaffId: records['staff.A-GU'], marketingAssistantStaffId: records['staff.A-OA'] } : {}),
              reason: REASON,
            },
          }),
          `broker ${suffix} ${String(number)}`,
        )
        records[`broker.${suffix}.${String(number)}`] = broker.id
      }
    }
  } finally {
    await admin.dispose()
  }

  // Broker company B: its System Administrator, one branch and one broker, to prove separation (ACC-07).
  const bSa = persona('b-sa', 21, 'E2E B System Administrator')
  const b = await onboard('E2EB', 'E2E Broker Company B', bSa)
  tenants['B'] = b.tenant
  await activate(bSa, b.administrator.activationLink)
  personas['B-SA'] = { ...bSa, userId: b.administrator.userId, tenant: 'B' }
  const adminB = await apiAs(bSa)
  try {
    const region = await ok<Created>(await adminB.post('/api/admin/regions', { data: { name: 'E2E B Region', reason: REASON } }), 'B region')
    const branch = await ok<Created>(await adminB.post('/api/admin/branches', { data: { name: 'E2E B Branch', regionId: region.id, reason: REASON } }), 'B branch')
    records['b.branch'] = branch.id
    const brokerage = await ok<Created>(await adminB.post('/api/admin/brokerages', { data: { name: 'E2E B Brokerage', branchId: branch.id, reason: REASON } }), 'B brokerage')
    const broker = await ok<Created>(
      await adminB.post('/api/admin/brokers', { data: { firstNames: 'E2E', surname: 'B Broker', brokerageId: brokerage.id, branchId: branch.id, reason: REASON } }),
      'B broker',
    )
    records['b.broker'] = broker.id
  } finally {
    await adminB.dispose()
  }

  personas['platform-support'] = { ...PLATFORM_SUPPORT, userId: '', tenant: '' }
  saveBaseline({ seedVersion: SEED_VERSION, tenants, personas, records })
})
