import SqlController from './sql_controller.js'
import DataDestination from '#models/data_destination'

export default class DestinationSqlController extends SqlController {
  protected model = DataDestination
  protected idField = 'dataDestinationId'
  protected notFoundMessage = 'Приёмник данных не найден'
}
