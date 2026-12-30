/** @import { Server } from '@hapi/hapi' */
import { withErrorContext } from '@defra/lis-infra-ui-services/errors'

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
        withErrorContext('Cattle details', [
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
