import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi
} from 'vitest'

import { statusCodes } from '@defra/lis-infra-ui-services/status-codes'

import { spokeAuth } from '#test-helpers/spoke-auth.js'
import { createServer } from '#server/server.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'

vi.spyOn(cattleHomeBe4FeClient, 'getHoldingDetails').mockResolvedValue({
  cph: '22/001/0001',
  name: 'Oakfield Farm',
  address: ['Oakfield Farm'],
  herd_marks: [{ mark: 'UK 324537', species: ['cattle'] }]
})
vi.spyOn(cattleHomeBe4FeClient, 'getCattleOnHolding').mockResolvedValue({
  animals: [],
  totalItems: 0,
  totalPages: 1,
  currentPage: 1,
  itemsPerPage: 25
})

/**
 * @param {'*'|string[]} cphs CPH scope granted to the user
 * @returns {object} hydrated user granted cattle read on those CPHs
 */
function createUser(cphs) {
  return {
    sub: 'test-user',
    email: 'test.user@example.com',
    firstName: 'Test',
    lastName: 'User',
    statements: [
      {
        role: 'lis-role-cattle-read',
        cphs,
        permissions: ['lis-perm-cattle-read', 'lis-perm-cattle-home-read']
      }
    ],
    serviceId: 'test-service'
  }
}

describe('holdings CPH access', () => {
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
  })

  test('it shows the cattle list at the holding path for a CPH the user is granted', async () => {
    // Arrange
    const user = createUser(['22/001/0001'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.ok)
  })

  test('it returns forbidden for the cattle list at the holding path on a CPH a front-office user is not granted', async () => {
    // Arrange
    const user = createUser(['22/002/0002'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.forbidden)
    expect(cattleHomeBe4FeClient.getHoldingDetails).not.toHaveBeenCalled()
  })

  test.each(['front-office', 'back-office'])(
    'it returns forbidden from the %s hub when the user has species-level cattle read only',
    async (hub) => {
      // Arrange
      const user = {
        ...createUser(['22/001/0001']),
        statements: [
          {
            role: 'lis-role-cattle-read',
            cphs: ['22/001/0001'],
            permissions: ['lis-perm-cattle-read']
          }
        ]
      }

      // Act
      const { statusCode } = await server.inject({
        method: 'GET',
        url: '/holdings/22/001/0001/cattle',
        auth: spokeAuth(user, hub)
      })

      // Assert
      expect(statusCode).toBe(statusCodes.forbidden)
      expect(cattleHomeBe4FeClient.getHoldingDetails).not.toHaveBeenCalled()
    }
  )

  test('it shows animals on holding for a back-office user granted the CPH', async () => {
    // Arrange
    const user = createUser(['22/001/0001'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/animals',
      auth: spokeAuth(user, 'back-office')
    })

    // Assert
    expect(statusCode).toBe(statusCodes.ok)
  })

  test('it returns not found for animals on holding on a CPH a back-office user is not granted', async () => {
    // Arrange
    const user = createUser(['22/002/0002'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/animals',
      auth: spokeAuth(user, 'back-office')
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
    expect(cattleHomeBe4FeClient.getCattleOnHolding).not.toHaveBeenCalled()
  })

  test('it shows holding details at the holding path for a back-office user granted the CPH', async () => {
    // Arrange
    const user = createUser(['22/001/0001'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user, 'back-office')
    })

    // Assert
    expect(statusCode).toBe(statusCodes.ok)
    expect(cattleHomeBe4FeClient.getCattleOnHolding).not.toHaveBeenCalled()
  })

  test('it returns not found for holding details on a CPH a back-office user is not granted', async () => {
    // Arrange
    const user = createUser(['22/002/0002'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user, 'back-office')
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
    expect(cattleHomeBe4FeClient.getHoldingDetails).not.toHaveBeenCalled()
  })

  test('it returns not found for animals on holding for a front-office user granted the CPH', async () => {
    // Arrange
    const user = createUser(['22/001/0001'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/animals',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
    expect(cattleHomeBe4FeClient.getCattleOnHolding).not.toHaveBeenCalled()
  })

  test('it returns forbidden for animals on holding on a CPH a front-office user is not granted', async () => {
    // Arrange
    const user = createUser(['22/002/0002'])

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/animals',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.forbidden)
    expect(cattleHomeBe4FeClient.getCattleOnHolding).not.toHaveBeenCalled()
  })
})
