import ConnectionsController from './connections_controller.js'
import DataDestination from '#models/data_destination'

export default class DataDestinationsController extends ConnectionsController {
  protected model = DataDestination
  protected section = 'destinations'
  protected listKey = 'dataDestinations'
}
