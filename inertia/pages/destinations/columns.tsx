import { ColumnDef } from '@tanstack/react-table'
import { Button } from '~/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { MoreHorizontal, Pencil, Trash } from 'lucide-react'
import { Checkbox } from '~/components/ui/checkbox'
import DataDestination from '#models/data_destination'
import { typesIcon } from './config'
import { Avatar, AvatarImage } from '~/components/ui/avatar'
import { DestinationsDelete } from './functions'

type TFunc = (key: string, fallback?: string) => string

export type Destinations = {
  id: number
  name: string
  type: 'mysql' | 'postgresql' | 'rest-api' | 'soap'
  connectionUrl: string
  createdBy: string
}

export const makeColumns = ({
  onEdit,
  t,
}: {
  onEdit: (destination: DataDestination) => void
  t: TFunc
}): ColumnDef<DataDestination>[] => [
  {
    id: 'select',
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label={t('destinations.table.ariaSelectAll', 'Select all')}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label={t('destinations.table.ariaSelectRow', 'Select row')}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    id: 'actions',
    cell: ({ row }) => {
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0">
              <span className="sr-only">{t('destinations.actions.menuAria', 'Open menu')}</span>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{t('destinations.actions.label', 'Actions')}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onEdit(row.original)}>
              <Pencil /> {t('destinations.actions.edit', 'Изменить')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() =>
                DestinationsDelete(
                  [row.original.id],
                  t('destinations.actions.confirmDelete', 'Вы точно уверены?')
                )
              }
            >
              <Trash /> {t('destinations.actions.delete', 'Удалить')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )
    },
  },
  {
    accessorKey: 'name',
    header: t('destinations.table.name', 'Имя'),
  },
  {
    accessorKey: 'type',
    header: t('destinations.table.type', 'Тип'),
    cell: ({ row }) => {
      const type = row.original.type
      const icon = typesIcon[type] || ''
      return (
        <div className="flex items-center gap-2">
          {icon && (
            <Avatar className="h-6 w-6 rounded-lg grayscale">
              <AvatarImage src={icon} />
            </Avatar>
          )}
          <span>{type}</span>
        </div>
      )
    },
  },
  {
    accessorKey: 'createdBy',
    header: t('destinations.table.createdBy', 'Создано пользователем'),
    cell: ({ row }) => {
      return row.original.user.fullName
    },
  },
  {
    accessorKey: 'createdAtFormatted',
    header: t('destinations.table.createdAt', 'Дата создания'),
  },
  {
    accessorKey: 'updatedAtFormatted',
    header: t('destinations.table.updatedAt', 'Дата обновления'),
  },
]
