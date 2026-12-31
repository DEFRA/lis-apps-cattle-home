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

const mocks = {
  getCattleForCph: vi.mocked(cattleHomeBe4FeClient.getCattleOnHolding),
  getHoldingDetails: vi.mocked(cattleHomeBe4FeClient.getHoldingDetails)
}

const animal = {
  cattle_id: 'UK200000000001',
  eartag: 'UK200000000001',
  date_of_birth: '2023-02-01',
  date_on_cph: '2023-02-10',
  sex: 'Male',
  breed_code: 'AA',
  breed_name: 'Aberdeen Angus'
}

function page(animals, overrides = {}) {
  return {
    animals,
    totalItems: animals.length,
    totalPages: 1,
    currentPage: 1,
    itemsPerPage: 25,
    ...overrides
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

describe('animalsOnHoldingController copy', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()

    mocks.getHoldingDetails.mockResolvedValue({
      cph: '22/001/0001',
      name: 'Oakfield Farm'
    })
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test.each([
    [0, '0 registered cattle records match'],
    [1, '1 registered cattle record matches'],
    [2, '2 registered cattle records match']
  ])(
    'it escapes the search in the summary of %i matches',
    async (totalItems, expected) => {
      // Arrange
      const user = createUser()
      mocks.getCattleForCph.mockResolvedValueOnce(
        page(Array(totalItems).fill(animal))
      )

      // Act
      const { result } = await server.inject({
        method: 'GET',
        url: `/holdings/22/001/0001/cattle?search=${encodeURIComponent('<script>alert(1)</script>')}`,
        auth: spokeAuth(user)
      })

      // Assert
      expect(result).toEqual(
        expect.stringContaining(
          `${expected} <strong>‘&lt;script&gt;alert(1)&lt;/script&gt;’</strong>`
        )
      )
    }
  )

  test.each([
    [
      'front-office',
      '/holdings/22/001/0001/cattle',
      'Search cattle on your holding',
      'Use all or part of the animal ear tag number, for example the last 3 digits, or search by sex or breed.',
      'Ear tag number'
    ],
    [
      'back-office',
      '/holdings/22/001/0001/cattle/animals',
      'Search animals on holding',
      'You can use all or part of the animal ear tag number, or search by sex or breed.',
      'Ear tag'
    ]
  ])(
    'it words the search and the column headers for the %s',
    async (hub, url, label, hint, earTagHeader) => {
      // Arrange
      const user = createUser()
      mocks.getCattleForCph.mockResolvedValueOnce(page([animal]))

      // Act
      const { result } = await server.inject({
        method: 'GET',
        url,
        auth: spokeAuth(user, hub)
      })

      // Assert
      const headers = result
        .split('<th scope="col"')
        .slice(1)
        .map((cell) =>
          `<th${cell.split('</th>')[0]}`.replaceAll(/<[^<>]*>/g, '').trim()
        )
      expect(result).toEqual(expect.stringContaining(label))
      expect(result).toEqual(expect.stringContaining(hint))
      expect(headers).toEqual([
        earTagHeader,
        'Date of birth',
        'Age',
        'Date on holding',
        'Sex',
        'Breed'
      ])
    }
  )

  test('it links to BCMS from the no-cattle empty state', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValueOnce(page([]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        'If you believe this is incorrect, contact the <a class="govuk-link" href="https://www.gov.uk/government/organisations/british-cattle-movement-service#:~:text=guidance%20and%20regulation-,Contact%20BCMS,-British%20Cattle%20Movement">British Cattle Movement Service (BCMS)</a>.'
      )
    )
  })
})
