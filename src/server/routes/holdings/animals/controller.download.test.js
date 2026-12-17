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
import { statusCodes } from '@defra/lis-infra-ui-services/status-codes'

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

describe('animalsOnHoldingController download button', () => {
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

  test('it shows a "Download cattle history" link button after the list in the front office', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2 })
    )

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    const downloadHref = 'href="/holdings/22/001/0001/cattle/download"'
    expect(result).toEqual(expect.stringContaining(downloadHref))
    expect(result).toEqual(expect.stringContaining('govuk-button--secondary'))
    expect(result).toEqual(expect.stringContaining('Download cattle history'))
    expect(result.indexOf(downloadHref)).toBeGreaterThan(
      result.indexOf('govuk-pagination')
    )
  })

  test('it keeps the search, sort and page out of the download link', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2, currentPage: 2 })
    )

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male&sort=age&direction=desc&page=2',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining('href="/holdings/22/001/0001/cattle/download"')
    )
    expect(result).not.toEqual(expect.stringContaining('cattle/download?'))
  })

  test('it still shows "Download cattle history" when a search matches nothing', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=zzzz',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(expect.stringContaining('Download cattle history'))
    expect(result).toEqual(
      expect.stringContaining('href="/holdings/22/001/0001/cattle/download"')
    )
  })

  test('it shows "Download a list of cattle on your holding" after the BCMS paragraph for a holding with no cattle', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/052/0052/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    const label = 'Download a list of cattle on your holding'
    expect(result).toEqual(expect.stringContaining(label))
    expect(result).toEqual(
      expect.stringContaining('href="/holdings/22/052/0052/cattle/download"')
    )
    expect(result.indexOf(label)).toBeGreaterThan(
      result.indexOf('British Cattle Movement Service (BCMS)')
    )
    expect(result).not.toEqual(
      expect.stringContaining('Download cattle history')
    )
  })

  test('it returns not found for the download page until it is built', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/download',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toEqual(expect.stringContaining('Page not found'))
  })
})
