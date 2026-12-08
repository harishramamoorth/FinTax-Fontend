'use client';

import { lazy, Suspense } from 'react';
import { t3 } from '../../clientPageUtils';
import type { ClientAreaDispatcherProps } from './types';
import ClientMessageComposer from '../../components/portal/shared/ClientMessageComposer';

const AppointmentsAreaPage = lazy(() => import('./AppointmentsAreaPage'));
const BookkeepingAreaPage = lazy(() => import('./BookkeepingAreaPage'));
const CompanyDetailsAreaPage = lazy(() => import('./CompanyDetailsAreaPage'));
const ContractsAreaPage = lazy(() => import('./ContractsAreaPage'));
const CorrespondenceAreaPage = lazy(() => import('./CorrespondenceAreaPage'));
const InvoicesAreaPage = lazy(() => import('./InvoicesAreaPage'));
const PayrollAreaPage = lazy(() => import('./PayrollAreaPage'));

export default function ClientAreaPage({ area, ...props }: ClientAreaDispatcherProps) {
  const page = (() => {
    switch (area) {
      case 'stamm':
        return <CompanyDetailsAreaPage {...props} />;
      case 'inv':
        return <InvoicesAreaPage {...props} />;
      case 'vert':
        return <ContractsAreaPage {...props} />;
      case 'post':
        return <CorrespondenceAreaPage {...props} />;
      case 'fibu':
        return <BookkeepingAreaPage {...props} />;
      case 'lohn':
        return <PayrollAreaPage {...props} />;
      case 'term':
        return <AppointmentsAreaPage {...props} />;
    }
  })();

  return (
    <div className="space-y-4">
      <Suspense fallback={<p role="status" aria-live="polite" className="m-0 py-6 text-center text-sm text-[var(--portal-muted)]">
        {t3(props.lang, 'Loading area…', 'Bereich wird geladen…', 'جارٍ تحميل القسم…')}
      </p>}>
        {page}
      </Suspense>
      <ClientMessageComposer
        lang={props.lang}
        clientKey={props.clientKey || ''}
        companyName={props.companyName}
        area={area}
        compact
      />
    </div>
  );
}
