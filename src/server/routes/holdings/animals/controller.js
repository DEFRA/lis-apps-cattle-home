/** @import { Request, ResponseObject, ResponseToolkit } from '@hapi/hapi' */

import { getMountPath } from '@defra/lis-hubs-infra-registry'

import { buildHoldingHeading } from '../holding-heading.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'
import { isFromBackOffice } from '#server/common/helpers/hub.js'

const animalsBasePath = getMountPath('cattle-home', 'animal')
const PAGE_SIZE = 25
const columns = [
  { text: 'Ear tag number', sortKey: 'ear_tag' },
  { text: 'Date of birth', sortKey: 'date_of_birth' },
  { text: 'Age', sortKey: 'age' },
  { text: 'Date on holding', sortKey: 'date_on_cph' },
  { text: 'Sex', sortKey: 'sex' },
  { text: 'Breed', sortKey: 'breed' }
]
const backOfficeColumns = [{ text: 'Ear tag', sortKey: 'ear_tag' }].concat(
  columns.slice(1)
)

/**
 * @param {{ currentPage: number, itemsPerPage: number, totalItems: number }} page
 * @param {string} [suffix] wording after the total, e.g. " results"
 * @returns {string} the count below the list, e.g. "Showing 1 to 25 of 34"
 */
export function buildRangeSummary(
  { currentPage, itemsPerPage, totalItems },
  suffix = ''
) {
  const first = (currentPage - 1) * itemsPerPage + 1
  const last = Math.min(currentPage * itemsPerPage, totalItems)

  return `Showing ${first} to ${last} of ${totalItems}${suffix}`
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
function buildPageTitle({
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
  const resultsNoun = totalItems === 1 ? 'result' : 'results'
  const results = search
    ? `${totalItems} ${resultsNoun} for '${search}' - `
    : ''
  const page = totalPages > 1 ? ` (page ${currentPage} of ${totalPages})` : ''
  const sortColumn = pageColumns.find(
    ({ sortKey }) => sortKey === requestedSort
  )
  const directionText = direction === 'desc' ? 'descending' : 'ascending'
  const sorted = sortColumn
    ? `, sorted by ${sortColumn.text.toLowerCase()} ${directionText}`
    : ''

  return `${results}${listName}${page}${sorted} - ${holdingHeading}`
}

/**
 * Back office keeps the animals list at its own URL under the holding;
 * front office lists cattle at the holding path itself.
 * @param {object} settings
 * @param {boolean} settings.isBackOffice
 * @param {string} settings.cph
 * @param {string} settings.holdingPath
 * @param {{ href: string }} [settings.listReferrer]
 * @returns {{ name: string, path: string, backLinkHref?: string, rangeSuffix: string, downloadHref?: string }}
 */
function buildListSettings({ isBackOffice, cph, holdingPath, listReferrer }) {
  return isBackOffice
    ? {
        name: 'Animals on holding',
        path: `${holdingPath}/animals`,
        backLinkHref: listReferrer?.href,
        rangeSuffix: ''
      }
    : {
        name: 'Cattle on holding',
        path: holdingPath,
        backLinkHref: `/holdings/${cph}`,
        rangeSuffix: ' results',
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
    { text: 'Holding details', href: link(holdingPath, referrerId) },
    {
      text: 'Animals on holding',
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
        list.rangeSuffix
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
