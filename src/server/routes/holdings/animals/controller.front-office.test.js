import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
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

// Inline fixtures: this suite tests what the controller renders and what it
// asks the client for. Search, sort and paging behaviour is covered by
// animals/search and animals/paginate.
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

describe('animalsOnHoldingController front office list', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    mocks.getCattleForCph.mockResolvedValue(page([animal]))
    mocks.getHoldingDetails.mockResolvedValue({
      cph: '22/001/0001',
      name: 'Oakfield Farm'
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  test('it shows the count and no page links when the holding has 25 cattle or fewer', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining('Showing 1 to 1 of 1 results')
    )
    expect(result).not.toEqual(expect.stringContaining('govuk-pagination'))
  })

  test('it sends a sort link from page 2 back to page 1', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2, currentPage: 2 })
    )

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?page=2',
      auth: spokeAuth(user)
    })

    // Assert
    const sortLinks = result
      .slice(result.indexOf('<thead'), result.indexOf('</thead>'))
      .split('href="')
      .slice(1)
      .map((rest) => rest.slice(0, rest.indexOf('"')))
      .filter((href) => href.includes('sort='))
    expect(sortLinks).toHaveLength(6)
    expect(sortLinks.filter((href) => !href.endsWith('page=1'))).toEqual([])
  })

  test.each([
    ['male', 'Male'],
    ['FEMALE', 'Female']
  ])('it shows the sex "%s" as "%s"', async (sex, shown) => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([{ ...animal, sex }]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(expect.stringContaining(`>${shown}</td>`))
    expect(result).not.toEqual(expect.stringContaining(`>${sex}</td>`))
  })
})
