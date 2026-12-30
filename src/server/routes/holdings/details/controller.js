/** @import { Request, ResponseObject, ResponseToolkit } from '@hapi/hapi' */

import { getMountPath } from '@defra/lis-hubs-infra-registry'

import { copy } from '#server/copy/index.js'
import * as cattleHomeBe4FeClient from '#server/services/cattle-home-be4fe-client.js'
import { isFromBackOffice } from '#server/common/helpers/hub.js'
import { buildHoldingHeading } from '../holding-heading.js'
import {
  buildHerdMarksRow,
  buildHoldingRows,
  buildKeeperDetails,
  findRegisteredKeeper
} from './view-model.js'

export const holdingDetailsController = {
  /**
   * Handles the request and returns the response.
   *
   * @param {Request} request - the Hapi request
   * @param {ResponseToolkit} h - the Hapi response toolkit
   * @returns {Promise<ResponseObject>} the response
   */
  async handler(request, h) {
    const cph = request.params.cph
    const holding = await cattleHomeBe4FeClient.getHoldingDetails(cph)
    const isBackOffice = isFromBackOffice(request)
    const holdingHeading = buildHoldingHeading(holding, isBackOffice)
    const keeper = findRegisteredKeeper(holding.associations)
    const { listReferrer } = request.pre
    const { link } = request.server.app.listReferrer

    return h.view('holdings/details/index', {
      // LRS-1532 Holding details
      pageTitle: isBackOffice
        ? `${holdingHeading} - ${copy('LRS-1532')}`
        : `${copy('LRS-1532')} - ${holdingHeading}`,
      isBackOffice,
      holdingHeading,
      backLinkHref: listReferrer?.href,
      holdingRows: buildHoldingRows(holding, {
        isBackOffice,
        // LRS-1560 Inactive
        // LRS-1506 Active
        status: holding.active === false ? copy('LRS-1560') : copy('LRS-1506')
      }),
      herdMarksRow: isBackOffice ? buildHerdMarksRow(holding) : null,
      keeper: keeper ? buildKeeperDetails(keeper) : null,
      tabs: [
        {
          // LRS-1532 Holding details
          text: copy('LRS-1532'),
          href: link(
            getMountPath('cattle-home', 'holding', { cph }),
            listReferrer?.id
          ),
          active: true
        },
        {
          // LRS-1542 Animals on holding
          text: copy('LRS-1542'),
          href: link(
            `${getMountPath('cattle-home', 'holding', { cph })}/animals`,
            listReferrer?.id
          )
        }
      ]
    })
  }
}
