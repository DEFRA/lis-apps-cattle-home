import { describe, expect, test } from 'vitest'

import { buildPageTitle } from './controller.js'

const columns = [
  { text: 'Ear tag', sortKey: 'ear_tag' },
  { text: 'Age', sortKey: 'age' }
]

describe('buildPageTitle()', () => {
  test.each([
    [
      'a search, several pages and an ascending sort',
      { search: 'male', totalItems: 15, totalPages: 2, requestedSort: 'age' },
      "15 results for 'male' - Animals on holding (page 1 of 2), sorted by age ascending - Oakfield Farm"
    ],
    [
      'a search that finds one',
      { search: 'male', totalItems: 1 },
      "1 result for 'male' - Animals on holding - Oakfield Farm"
    ],
    [
      'a search that finds two',
      { search: 'male', totalItems: 2 },
      "2 results for 'male' - Animals on holding - Oakfield Farm"
    ],
    [
      'a search that finds none',
      { search: 'male', totalItems: 0 },
      "0 results for 'male' - Animals on holding - Oakfield Farm"
    ],
    ['no search, on one page', {}, 'Animals on holding - Oakfield Farm'],
    [
      'no search, on several pages',
      { totalItems: 60, totalPages: 3, currentPage: 2 },
      'Animals on holding (page 2 of 3) - Oakfield Farm'
    ],
    [
      'a descending sort',
      { requestedSort: 'ear_tag', direction: 'desc' },
      'Animals on holding, sorted by ear tag descending - Oakfield Farm'
    ],
    [
      'a sort by a column the page does not have',
      { requestedSort: 'colour' },
      'Animals on holding - Oakfield Farm'
    ]
  ])('it words %s', (_description, overrides, expected) => {
    // Arrange
    const state = {
      holdingHeading: 'Oakfield Farm',
      listName: 'Animals on holding',
      search: '',
      totalItems: 15,
      totalPages: 1,
      currentPage: 1,
      direction: 'asc',
      columns,
      ...overrides
    }

    // Act
    const result = buildPageTitle(state)

    // Assert
    expect(result).toBe(expected)
  })
})
