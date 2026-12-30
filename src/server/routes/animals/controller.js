/** @import { Request, ResponseObject, ResponseToolkit } from '@hapi/hapi' */

import { logger } from '@defra/lis-hubs-infra-core'
import { getMountPath } from '@defra/lis-hubs-infra-registry'
import { statusCodes } from '@defra/lis-infra-ui-services/status-codes'
import { formatEarTag } from '@defra/lis-infra-ui-services/nunjucks/filters'

import { copy } from '#server/copy/index.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'
import { isFromBackOffice } from '#server/common/helpers/hub.js'
import { getSameHostReferrerPath } from './referrer.js'
import { buildCattleDetailsViewModel } from './view-model.js'

const animalsBasePath = getMountPath('cattle-home', 'animal')

/**
 * The back office links a dam to its own record when the dam is currently
 * on the same holding as the animal (BO-597-08). A dam elsewhere, or not
 * known, is shown as plain text. The link is a convenience, so any lookup
 * failure is logged and leaves the dam as plain text rather than failing
 * the page.
 *
 * @param {string | null} damTag
 * @param {string} cph the animal's current holding
 * @returns {Promise<string | null>} the dam's detail path, or null
 */
async function getDamHref(damTag, cph) {
  if (!damTag || !cph) {
    return null
  }
  try {
    const dam = await cattleHomeBe4FeClient.getCattleDetails(damTag)
    return dam.current_location?.identifier === cph
      ? `${animalsBasePath}/${encodeURIComponent(damTag)}`
      : null
  } catch (error) {
    if (error.statusCode === statusCodes.notFound) {
      return null
    }
    if (error.statusCode) {
      logger.info(
        error,
        `Dam lookup for ${damTag} failed with status ${error.statusCode}; showing the dam ear tag without a link`
      )
    } else {
      logger.warn(
        error,
        `Dam lookup for ${damTag} failed; showing the dam ear tag without a link`
      )
    }
    return null
  }
}

/**
 * @param {{ geneticDamTag: string | null, surrogateTag: string | null }} dam
 * @param {string} cph
 * @returns {Promise<{ genetic: string | null, surrogate: string | null }>}
 */
async function getDamHrefs(dam, cph) {
  const [genetic, surrogate] = await Promise.all([
    getDamHref(dam.geneticDamTag, cph),
    getDamHref(dam.surrogateTag, cph)
  ])
  return { genetic, surrogate }
}

/**
 * @param {string} cph
 * @returns {Promise<{ cph: string, addressLines: string[] | null }>} the holding's CPH and address, with a null address when the holding is not found
 */
async function getCurrentLocation(cph) {
  try {
    const holding = await cattleHomeBe4FeClient.getHoldingDetails(cph)
    return { cph, addressLines: holding.address.filter(Boolean) }
  } catch (error) {
    if (error.statusCode === statusCodes.notFound) {
      return { cph, addressLines: null }
    }
    throw error
  }
}

/**
 * Where the animal's holding lists its cattle: back office at the animals
 * URL under the holding, front office at the holding path itself.
 * @param {string} cph
 * @param {boolean} isBackOffice
 * @returns {string} the list's path under the hub
 */
function holdingListPath(cph, isBackOffice) {
  const holdingPath = getMountPath('cattle-home', 'holding', { cph })
  return isBackOffice ? `${holdingPath}/animals` : holdingPath
}

export const cattleDetailsController = {
  /**
   * Handles the request and returns the response.
   *
   * @param {Request} request - the Hapi request
   * @param {ResponseToolkit} h - the Hapi response toolkit
   * @returns {Promise<ResponseObject>} the response
   */
  async handler(request, h) {
    const { record } = request.pre
    const cph = record.current_location.identifier
    const cattle = buildCattleDetailsViewModel(record)
    const formattedEarTag = formatEarTag(cattle.eartag)
    const isBackOffice = isFromBackOffice(request)
    const animalPath = `${animalsBasePath}/${encodeURIComponent(cattle.eartag)}`
    const referrerPath = getSameHostReferrerPath(request)
    // Arriving from this page (the sub-navigation item) must not make Back
    // point at the page itself.
    const isSelfReferral = referrerPath?.split('?')[0] === animalPath

    return h.view('animals/index', {
      // LRS-1502 Registered animal
      pageTitle: isBackOffice
        ? `${formattedEarTag} - ${copy('LRS-1502')}`
        : formattedEarTag,
      formattedEarTag,
      subNavigationItems: isBackOffice
        ? undefined
        : [
            {
              // LRS-1503 Animal details
              text: copy('LRS-1503'),
              href: animalPath,
              active: true
            }
          ],
      cattle,
      currentLocation: isBackOffice ? await getCurrentLocation(cph) : null,
      damHrefs: isBackOffice
        ? await getDamHrefs(cattle.dam, cph)
        : { genetic: null, surrogate: null },
      backLinkHref:
        (!isSelfReferral && referrerPath) || holdingListPath(cph, isBackOffice)
    })
  }
}
