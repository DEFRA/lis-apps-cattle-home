import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi
} from 'vitest'

import { spokeAuth } from '#test-helpers/spoke-auth.js'
import { createServer } from '#server/server.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'

vi.mock('#server/services/cattle-home-be4fe-client.js')
vi.mock('@defra/cdp-auditing')

const mocks = {
  getCattleDetails: vi.mocked(cattleHomeBe4FeClient.getCattleDetails)
}

const fullRecord = {
  eartag: 'UK200000000001',
  current_location: {
    identifier: '22/001/0001',
    sub_identifier: null,
    full_identifier: '22/001/0001',
    name: 'Oakfield Farm',
    premises_type: 'AH'
  },
  breed: 'HF',
  sex: 'Male',
  date_of_birth: '2023-04-15',
  date_registered: '2023-04-18',
  date_on_cph: '2023-04-15',
  state: 'Alive',
  restriction_status: 'None',
  dam_type: 'genetic',
  genetic_dam_tag: 'UK200000000098',
  surrogate_tag: null,
  sire_tag: 'UK200000000099',
  sire_name: null
}

// The Age row's key cell in the rendered summary list
const AGE_KEY = />\s*Age\s*<\/dt>/
const VALUE_CELL = '<dd class="govuk-summary-list__value">'

function ageValue(html) {
  const keyIndex = html.search(AGE_KEY)
  if (keyIndex === -1) {
    return undefined
  }
  const valueStart = html.indexOf(VALUE_CELL, keyIndex) + VALUE_CELL.length
  return html.slice(valueStart, html.indexOf('</dd>', valueStart)).trim()
}

const hubHost = 'front-office.lis.defra'

function fromAnimalsOnHolding() {
  return {
    'x-forwarded-host': hubHost,
    referer: `https://${hubHost}/holdings/22/001/0001/cattle`
  }
}

function createUser() {
  return {
    sub: 'test-user',
    email: 'test.user@example.com',
    firstName: 'Test',
    lastName: 'User',
    statements: [
      {
        role: 'lis-role-cattle-read',
        cphs: '*',
        permissions: ['lis-perm-cattle-read', 'lis-perm-cattle-home-read']
      }
    ],
    serviceId: 'test-service'
  }
}

describe('cattleDetailsController in the front office', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  test('it shows the Animal details sub-navigation item as the current page in the front office', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleDetails.mockResolvedValue(fullRecord)
    const request = {
      method: 'GET',
      url: '/animals/cattle/UK200000000001',
      auth: spokeAuth(user),
      headers: fromAnimalsOnHolding()
    }

    // Act
    const { result } = await server.inject(request)

    // Assert
    expect(result).toEqual(
      expect.stringContaining('aria-label="Sub navigation"')
    )
    expect(result).toEqual(
      expect.stringContaining(
        'aria-current="page" href="/animals/cattle/UK200000000001">Animal details'
      )
    )
    expect(result.match(/lis-sub-navigation__item/g)).toHaveLength(1)
  })

  test('it puts the ear tag alone at the start of the title in the front office', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleDetails.mockResolvedValue(fullRecord)
    const request = {
      method: 'GET',
      url: '/animals/cattle/UK200000000001',
      auth: spokeAuth(user),
      headers: fromAnimalsOnHolding()
    }

    // Act
    const { result } = await server.inject(request)

    // Assert
    const title = /<title>([\s\S]*?)<\/title>/.exec(result)[1].trim()
    expect(title.startsWith('UK 200000 000001 - ')).toBe(true)
    expect(title).not.toEqual(expect.stringContaining('Cattle details -'))
  })

  test('it shows the age after the date on holding in the front office', async () => {
    // Arrange
    const user = createUser()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'))
    mocks.getCattleDetails.mockResolvedValue(fullRecord)
    const request = {
      method: 'GET',
      url: '/animals/cattle/UK200000000001',
      auth: spokeAuth(user),
      headers: fromAnimalsOnHolding()
    }

    // Act
    const { result } = await server.inject(request)

    // Assert
    expect(ageValue(result)).toBe('3 years, 8 months')
    const ageIndex = result.search(AGE_KEY)
    expect(ageIndex).toBeGreaterThan(result.indexOf('Date on holding'))
    expect(ageIndex).toBeLessThan(result.search(/>\s*Sex\s*</))
  })

  test.each([
    ['missing', null],
    ['in the future', '2027-01-01']
  ])(
    'it shows "Not supplied" for the age when the date of birth is %s',
    async (_, dateOfBirth) => {
      // Arrange
      const user = createUser()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-16T12:00:00Z'))
      mocks.getCattleDetails.mockResolvedValue({
        ...fullRecord,
        date_of_birth: dateOfBirth
      })
      const request = {
        method: 'GET',
        url: '/animals/cattle/UK200000000001',
        auth: spokeAuth(user),
        headers: fromAnimalsOnHolding()
      }

      // Act
      const { result } = await server.inject(request)

      // Assert
      expect(ageValue(result)).toBe(
        '<strong class="govuk-tag govuk-tag--red">Not supplied</strong>'
      )
    }
  )

  test('it shows no animal status in the front office', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleDetails.mockResolvedValue(fullRecord)
    const request = {
      method: 'GET',
      url: '/animals/cattle/UK200000000001',
      auth: spokeAuth(user),
      headers: fromAnimalsOnHolding()
    }

    // Act
    const { result } = await server.inject(request)

    // Assert
    expect(result).not.toEqual(expect.stringContaining('Animal status'))
  })

  test('it links back to the cattle list when the referrer is the animal page itself in the front office', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleDetails.mockResolvedValue(fullRecord)
    const request = {
      method: 'GET',
      url: '/animals/cattle/UK200000000001',
      auth: spokeAuth(user),
      headers: {
        'x-forwarded-host': hubHost,
        referer: `https://${hubHost}/animals/cattle/UK200000000001`
      }
    }

    // Act
    const { result } = await server.inject(request)

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        'href="/holdings/22/001/0001/cattle" class="govuk-back-link"'
      )
    )
  })
})
