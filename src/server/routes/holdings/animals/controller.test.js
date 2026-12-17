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

const incompleteAnimal = {
  cattle_id: 'UK400000000001',
  eartag: 'UK400000000001',
  sex: 'Female',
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

describe('animalsOnHoldingController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()

    mocks.getCattleForCph.mockResolvedValue(page([animal]))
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

  test('it renders the results for an authenticated user', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2 })
    )

    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toEqual(
      expect.stringContaining(
        '<h1 class="govuk-heading-l">Cattle on holding</h1>'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        'href="/holdings/22/001/0001" class="govuk-back-link"'
      )
    )
    expect(result).not.toEqual(expect.stringContaining('govuk-caption-l'))
    expect(result).not.toEqual(expect.stringContaining('lis-sub-navigation'))
    expect(result).toEqual(
      expect.stringContaining('Search cattle on your holding')
    )
    expect(result).toEqual(
      expect.stringContaining(
        'Use all or part of the animal ear tag number, for example the last 3 digits, or search by sex or breed.'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        'Changes may take up to 24 hours to move from ‘In progress’ to ‘Cattle on holding’ and to flag any cattle with errors.'
      )
    )
    expect(result).toEqual(expect.stringContaining('UK 200000 000001'))
    expect(result).toEqual(expect.stringContaining('Date on holding'))
    const count = '<p class="govuk-body">Showing 1 to 25 of 34 results</p>'
    expect(result).toEqual(expect.stringContaining(count))
    expect(result.indexOf(count)).toBeLessThan(
      result.indexOf('govuk-pagination')
    )
    expect(result).not.toEqual(
      expect.stringContaining('govuk-!-text-align-right')
    )
    expect(result).toEqual(expect.stringContaining('aria-sort="ascending"'))
    expect(result).toEqual(
      expect.stringContaining(
        '<a class="govuk-link" href="/animals/cattle/UK200000000001">UK 200000 000001</a>'
      )
    )
    expect(result).toEqual(
      expect.stringContaining('Cattle on holding (page 1 of 2)')
    )
  })

  test('it renders a no-wrap table, labelled as sortable and scrollable', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=UK200000000001',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '<table class="govuk-table lis-sortable-table lis-sortable-table--no-wrap">'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        '<span class="govuk-visually-hidden"> (column headers with links are sortable).</span>'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        'role="region" tabindex="0" aria-label="Animals on holding table"'
      )
    )
  })

  test('it puts the search, page, sort and holding in the page title', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal], { totalItems: 15 }))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male&sort=age&direction=desc',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '15 results for &#39;male&#39; - Cattle on holding, sorted by age descending - Oakfield Farm - Cattle - Livestock Information'
      )
    )
  })

  test('it shows no sub navigation and breaks long search terms', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).not.toEqual(
      expect.stringContaining('aria-label="Holding sections"')
    )
    expect(result).toEqual(
      expect.stringContaining('<p class="govuk-body govuk-!-text-break-word">')
    )
  })

  test('it passes a 150-character search term to the client in full', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal]))

    // Act
    await server.inject({
      method: 'GET',
      url: `/holdings/22/001/0001/cattle?search=${'a'.repeat(150)}`,
      auth: spokeAuth(user)
    })

    // Assert
    expect(mocks.getCattleForCph).toHaveBeenCalledWith(
      '22/001/0001',
      expect.objectContaining({ q: 'a'.repeat(150) })
    )
  })

  test('it uses the first value when search is repeated', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal]))

    // Act
    const response = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=a&search=b',
      auth: spokeAuth(user)
    })

    // Assert
    expect(response.statusCode).toBe(200)
    expect(mocks.getCattleForCph).toHaveBeenCalledWith(
      '22/001/0001',
      expect.objectContaining({ q: 'a' })
    )
  })

  test('it shows no caption when the holding has no name', async () => {
    // Arrange
    const user = createUser()
    mocks.getHoldingDetails.mockResolvedValue({ cph: '22/098/0098' })

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/098/0098/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).not.toEqual(expect.stringContaining('govuk-caption-l'))
    expect(result).toEqual(
      expect.stringContaining(
        '<h1 class="govuk-heading-l">Cattle on holding</h1>'
      )
    )
  })

  test('it does not mention a sort in the page title when none was asked for', async () => {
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
    expect(result).toEqual(
      expect.stringContaining(
        'Cattle on holding (page 1 of 2) - Oakfield Farm - Cattle - Livestock Information'
      )
    )
  })

  test('it does not mark the search results as a live region', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).not.toEqual(expect.stringContaining('aria-live'))
  })

  test('it shows dates as day, short month and year', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=UK200000000001',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining('<td class="govuk-table__cell">1 Feb 2023</td>')
    )
    expect(result).not.toEqual(expect.stringContaining('2023-02-01'))
  })

  test("it shows each animal's age in years and months", async () => {
    // Arrange
    const user = createUser()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-10') })

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=UK200000000001',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '<td class="govuk-table__cell">3 years, 7 months</td>'
      )
    )
  })

  test('it shows "Not supplied" for the age when the date of birth is in the future', async () => {
    // Arrange
    const user = createUser()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-01-01') })

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=UK200000000001',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '<td class="govuk-table__cell"><strong class="govuk-tag govuk-tag--red">Not supplied</strong></td>'
      )
    )
    expect(result).not.toEqual(expect.stringContaining('-3 years'))
  })

  test('it asks the client for page 2 and renders what it returns', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2, currentPage: 2 })
    )

    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?page=2',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.ok)
    expect(mocks.getCattleForCph).toHaveBeenCalledWith(
      '22/001/0001',
      expect.objectContaining({ page: 2 })
    )
    expect(result).toEqual(
      expect.stringContaining('Showing 26 to 34 of 34 results')
    )
    expect(result).toEqual(
      expect.stringContaining('Cattle on holding (page 2 of 2)')
    )
  })

  test('it points the sort, page and clear search links at the holding path', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(
      page([animal], { totalItems: 34, totalPages: 2 })
    )

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining('href="/holdings/22/001/0001/cattle?')
    )
    expect(result).toEqual(
      expect.stringContaining(
        '<a class="govuk-link" href="/holdings/22/001/0001/cattle">Clear search</a>'
      )
    )
    expect(result).not.toEqual(expect.stringContaining('/cattle/animals'))
  })

  test('it states the plural count for a search with several matches', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal], { totalItems: 15 }))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=male',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '15 registered cattle records match <strong>‘male’</strong>'
      )
    )
  })

  test('it returns not found for the separate animals list', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle/animals',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toEqual(expect.stringContaining('Page not found'))
    expect(mocks.getCattleForCph).not.toHaveBeenCalled()
  })

  test('it passes the requested sort column and direction to the client', async () => {
    // Arrange
    const user = createUser()

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?sort=date_of_birth&direction=desc',
      auth: spokeAuth(user)
    })

    // Assert
    expect(mocks.getCattleForCph).toHaveBeenCalledWith(
      '22/001/0001',
      expect.objectContaining({ orderBy: 'date_of_birth', direction: 'desc' })
    )
    expect(result).toEqual(expect.stringContaining('aria-sort="descending"'))
  })

  test('it passes the search term to the client and renders the matches', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([animal]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=UK200000000001',
      auth: spokeAuth(user)
    })

    // Assert
    expect(mocks.getCattleForCph).toHaveBeenCalledWith(
      '22/001/0001',
      expect.objectContaining({ q: 'UK200000000001' })
    )
    expect(result).toEqual(
      expect.stringContaining(
        '1 registered cattle record matches <strong>‘UK200000000001’</strong>'
      )
    )
    expect(result).toEqual(expect.stringContaining('UK 200000 000001'))
  })

  test('it shows no table and a "Clear search" link when nothing matches', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle?search=not-a-real-animal',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        '0 registered cattle records match <strong>‘not-a-real-animal’</strong>'
      )
    )
    expect(result).toEqual(expect.stringContaining('Clear search'))
    expect(result).not.toEqual(expect.stringContaining('govuk-table__body'))
  })

  test('it shows the no-cattle empty state, with the 24 hours notice, when the holding has none recorded', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/095/0095/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(result).toEqual(
      expect.stringContaining(
        'There are no cattle currently registered on your holding.'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        '<div class="govuk-inset-text">Changes may take up to 24 hours to move from ‘In progress’ to ‘Cattle on holding’ and to flag any cattle with errors.'
      )
    )
    expect(result).toEqual(
      expect.stringContaining(
        'href="https://www.gov.uk/government/organisations/british-cattle-movement-service'
      )
    )
    expect(result).not.toEqual(
      expect.stringContaining('Search cattle on your holding')
    )
    expect(result).not.toEqual(expect.stringContaining('govuk-table__body'))
  })

  test('it shows "Not supplied", styled as an error, for missing animal fields', async () => {
    // Arrange
    const user = createUser()
    mocks.getCattleForCph.mockResolvedValue(page([incompleteAnimal]))

    // Act
    const { result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/096/0096/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    // Date of birth, age and date on holding are all missing for this animal.
    const notSuppliedCount = (
      result.match(
        /<strong class="govuk-tag govuk-tag--red">Not supplied<\/strong>/g
      ) ?? []
    ).length
    expect(notSuppliedCount).toBe(3)
    expect(result).toEqual(expect.stringContaining('UK 400000 000001'))
    expect(result).not.toEqual(expect.stringContaining('page 1 of'))
  })

  test('it returns not found when the BE4FE does not know the holding', async () => {
    // Arrange
    const user = createUser()
    const notFoundError = new Error('Request failed - 404')
    notFoundError.statusCode = statusCodes.notFound
    mocks.getHoldingDetails.mockRejectedValue(notFoundError)

    // Act
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/holdings/99/999/9999/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('it returns forbidden when the user lacks the cattle module permission', async () => {
    // Arrange
    const user = {
      ...createUser(),
      statements: [
        {
          role: 'lis-role-cattle-move-read',
          cphs: '*',
          permissions: ['lis-perm-cattle-move-read']
        }
      ]
    }

    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle',
      auth: spokeAuth(user)
    })

    // Assert
    expect(statusCode).toBe(statusCodes.forbidden)
    expect(result).toEqual(
      expect.stringContaining('Sorry, you are not authorised to view this page')
    )
    expect(mocks.getHoldingDetails).not.toHaveBeenCalled()
  })

  test('it rejects a request without a hub service token', async () => {
    // Act
    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: '/holdings/22/001/0001/cattle'
    })

    // Assert
    expect(statusCode).toBe(statusCodes.unauthorized)
    expect(result).toEqual({ message: 'Service authentication required' })
  })
})
