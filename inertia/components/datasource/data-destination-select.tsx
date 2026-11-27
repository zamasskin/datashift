import { usePage } from '@inertiajs/react'
import { Field, FieldLabel } from '../ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import DataDestination from '#models/data_destination'
import { useI18n } from '~/hooks/useI18nLocal'

export type DataDestinationSelectProps = {
  value?: number
  onChange?: (value: number) => void
}

export function DataDestinationSelect(props: DataDestinationSelectProps) {
  const { t } = useI18n()
  const value = props.value ? props.value.toString() : undefined
  const { props: pageProps } = usePage<{ dataDestinations: DataDestination[] }>()
  return (
    <Field>
      <FieldLabel>{t('destinations.form.sourceLabel', 'Приёмник')}</FieldLabel>
      <Select value={value} onValueChange={(v) => props.onChange?.(Number(v))}>
        <SelectTrigger>
          <SelectValue
            placeholder={t('destinations.form.sourcePlaceholder', 'Выберите приёмник')}
          />
        </SelectTrigger>
        <SelectContent>
          {pageProps.dataDestinations.map((source) => (
            <SelectItem key={source.id} value={source.id.toString()}>
              {source.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
