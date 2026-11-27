import { Head } from '@inertiajs/react'
import { DataTable } from '~/pages/destinations/data-table'
import { RootLayout } from '~/components/root-layout'

import React from 'react'
import { useI18n } from '~/hooks/useI18nLocal'

const DestinationsPage = () => {
  const { t } = useI18n()
  return (
    <>
      <Head title={t('destinations.title', 'Приёмники')} />
      <DataTable />
    </>
  )
}

function DestinationsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  return <RootLayout title={t('destinations.title', 'Приёмники')}>{children}</RootLayout>
}

DestinationsPage.layout = (page: React.ReactNode) => {
  return <DestinationsLayout>{page}</DestinationsLayout>
}

export default DestinationsPage
