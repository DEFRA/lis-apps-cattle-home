/** @import { Server } from '@hapi/hapi' */
import { withErrorContext } from '@defra/lis-infra-ui-services/errors'

import { copy } from '#server/copy/index.js'
import { animalAccess } from './access.js'
import { cattleDetailsController } from './controller.js'

export const animals = {
  plugin: {
    name: 'animals',
    /**
     * Registers the routes with the server.
     *
     * @param {Server} server - the Hapi server
     */
    register(server) {
      server.route(
        // LRS-1501 Cattle details
        withErrorContext(copy('LRS-1501'), [
          {
            method: 'GET',
            path: '/animals/cattle/{earTag}',
            ...cattleDetailsController,
            options: animalAccess
          }
        ])
      )
    }
  }
}
