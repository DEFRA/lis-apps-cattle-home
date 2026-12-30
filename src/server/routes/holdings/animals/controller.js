/** @import { Request, ResponseObject, ResponseToolkit } from '@hapi/hapi' */

import { getMountPath } from '@defra/lis-hubs-infra-registry'

import { copy } from '#server/copy/index.js'
import { buildHoldingHeading } from '../holding-heading.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'
import { isFromBackOffice } from '#server/common/helpers/hub.js'

const animalsBasePath = getMountPath('cattle-home', 'animal')
const PAGE_SIZE = 25
const columns = [
  // LRS-1509 Ear tag number
  { text: copy('LRS-1509'), sortKey: 'ear_tag' },
  // LRS-1510 Date of birth
  { text: copy('LRS-1510'), sortKey: 'date_of_birth' },
  // LRS-1513 Age
  { text: copy('LRS-1513'), sortKey: 'age' },
  // LRS-1512 Date on holding
  { text: copy('LRS-1512'), sortKey: 'date_on_cph' },
  // LRS-1514 Sex
  { text: copy('LRS-1514'), sortKey: 'sex' },
  // LRS-1515 Breed
  { text: copy('LRS-1515'), sortKey: 'breed' }
]
// LRS-1535 Ear tag
const backOfficeColumns = [
  { text: copy('LRS-1535'), sortKey: 'ear_tag' }
].concat(columns.slice(1))

/**
 * @param {{ currentPage: number, itemsPerPage: number, totalItems: number }} page
 * @param {boolean} [namesResults] whether "results" follows the total
 * @returns {string} the count below the list, e.g. "Showing 1 to 25 of 34"
 */
export function buildRangeSummary(
  { currentPage, itemsPerPage, totalItems },
  namesResults = false
) {
  const first = (currentPage - 1) * itemsPerPage + 1
  const last = Math.min(currentPage * itemsPerPage, totalItems)

  const values = { first, last, total: totalItems }

  // LRS-1536 Showing {first} to {last} of {total}
  // LRS-1537 Showing {first} to {last} of {total} results
  return namesResults ? copy('LRS-1537', values) : copy('LRS-1536', values)
}

/**
 * The page reloads on every search, sort and page change, so the title is
 * what tells a screen reader user what they have landed on.
 * @param {object} state
 * @param {string} state.holdingHeading
 * @param {string} state.listName what the list is called, e.g. "Animals on holding"
 * @param {string} state.search
 * @param {number} state.totalItems
 * @param {number} state.totalPages
 * @param {number} state.currentPage
 * @param {string} [state.requestedSort] the sort column asked for, if any
 * @param {'asc'|'desc'} state.direction
 * @param {Array<{ text: string, sortKey: string }>} state.columns
 * @returns {string} e.g. "15 results for 'male' - Animals on holding (page 1 of 2), sorted by age ascending - Oakfield Farm"
 */
export function buildPageTitle({
  holdingHeading,
  listName,
  search,
  totalItems,
  totalPages,
  currentPage,
  requestedSort,
  direction,
  columns: pageColumns
}) {
  // LRS-1538 {count, plural, one {{count} result for '{search}'} other {{count}...
  const results = search
    ? `${copy('LRS-1538', { count: totalItems, search })} - `
    : ''
  // LRS-1539 {listName} (page {page} of {pages})
  const list =
    totalPages > 1
      ? copy('LRS-1539', { listName, page: currentPage, pages: totalPages })
      : listName
  const sortColumn = pageColumns.find(
    ({ sortKey }) => sortKey === requestedSort
  )
  // LRS-1540 sorted by {column} ascending
  // LRS-1541 sorted by {column} descending
  const sortCode = direction === 'desc' ? 'LRS-1541' : 'LRS-1540'
  const sorted = sortColumn
    ? `, ${copy(sortCode, { column: sortColumn.text.toLowerCase() })}`
    : ''

  return `${results}${list}${sorted} - ${holdingHeading}`
}

/**
 * Back office keeps the animals list at its own URL under the holding;
 * front office lists cattle at the holding path itself.
 * @param {object} settings
 * @param {boolean} settings.isBackOffice
 * @param {string} settings.cph
 * @param {string} settings.holdingPath
 * @param {{ href: string }} [settings.listReferrer]
 * @returns {{ name: string, path: string, backLinkHref?: string, namesResults: boolean, downloadHref?: string }}
 */
function buildListSettings({ isBackOffice, cph, holdingPath, listReferrer }) {
  return isBackOffice
    ? {
        // LRS-1542 Animals on holding
        name: copy('LRS-1542'),
        path: `${holdingPath}/animals`,
        backLinkHref: listReferrer?.href,
        namesResults: false
      }
    : {
        // LRS-1533 Cattle on holding
        name: copy('LRS-1533'),
        path: holdingPath,
        backLinkHref: `/holdings/${cph}`,
        namesResults: true,
        downloadHref: `${holdingPath}/download`
      }
}

/**
 * @param {object} animal an animal as the BE4FE returns it
 * @returns {object} the animal as the template reads it
 */
function toAnimalRow(animal) {
  return {
    eartag: animal.eartag,
    dateOfBirth: animal.date_of_birth,
    dateOnCph: animal.date_on_cph,
    sex: animal.sex,
    breedCode: animal.breed_code,
    breedName: animal.breed_name
  }
}

/**
 * @param {object} state
 * @param {string} state.holdingPath
 * @param {(path: string, referrerId?: string) => string} state.link
 * @param {string} [state.referrerId]
 * @returns {Array<{ text: string, href: string, active?: boolean }>} the back-office sub navigation
 */
function buildTabs({ holdingPath, link, referrerId }) {
  return [
    // LRS-1532 Holding details
    { text: copy('LRS-1532'), href: link(holdingPath, referrerId) },
    {
      // LRS-1542 Animals on holding
      text: copy('LRS-1542'),
      href: link(`${holdingPath}/animals`, referrerId),
      active: true
    }
  ]
}

export const animalsOnHoldingController = {
  /**
   * Handles the request and returns the response.
   *
   * @param {Request} request - the Hapi request
   * @param {ResponseToolkit} h - the Hapi response toolkit
   * @returns {Promise<ResponseObject>} the response
   */
  async handler(request, h) {
    const cph = request.params.cph
    const isBackOffice = isFromBackOffice(request)
    const pageColumns = isBackOffice ? backOfficeColumns : columns
    const search = [request.query.search].flat()[0]?.trim() || ''
    const sort = request.query.sort || 'ear_tag'
    const direction = request.query.direction === 'desc' ? 'desc' : 'asc'
    const [
      holding,
      { animals, totalItems, totalPages, currentPage, itemsPerPage }
    ] = await Promise.all([
      cattleHomeBe4FeClient.getHoldingDetails(cph),
      cattleHomeBe4FeClient.getCattleOnHolding(cph, {
        q: search,
        orderBy: sort,
        direction,
        page: Number(request.query.page) || 1,
        pageSize: PAGE_SIZE
      })
    ])
    const holdingHeading = buildHoldingHeading(holding, isBackOffice)
    const { listReferrer } = request.pre
    const { link } = request.server.app.listReferrer
    const holdingPath = getMountPath('cattle-home', 'holding', { cph })
    const list = buildListSettings({
      isBackOffice,
      cph,
      holdingPath,
      listReferrer
    })

    return h.view('holdings/animals/index', {
      pageTitle: buildPageTitle({
        holdingHeading,
        listName: list.name,
        search,
        totalItems,
        totalPages,
        currentPage,
        requestedSort: request.query.sort,
        direction,
        columns: pageColumns
      }),
      isBackOffice,
      backLinkHref: list.backLinkHref,
      downloadHref: list.downloadHref,
      referrerId: listReferrer?.id,
      holdingHeading,
      listName: list.name,
      summaryText: buildRangeSummary(
        { currentPage, itemsPerPage, totalItems },
        list.namesResults
      ),
      columns: pageColumns,
      animals: animals.map(toAnimalRow),
      search,
      totalItems,
      sort,
      direction,
      baseHref: list.path,
      clearSearchHref: link(list.path, listReferrer?.id),
      animalsBasePath,
      pagination: {
        currentPage,
        totalPages,
        totalItems,
        itemsPerPage
      },
      tabs: isBackOffice
        ? buildTabs({ holdingPath, link, referrerId: listReferrer?.id })
        : undefined
    })
  }
}
