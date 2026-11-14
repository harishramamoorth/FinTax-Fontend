'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/services/api';
import ClientsPage from '@/features/fintax/shared/ClientsPage';

export default function PortalClientsPage() {
  const router = useRouter();
  const account = useQuery({ queryKey: ['fintax-user'], queryFn: api.me, staleTime: 30_000 });

  if (account.data?.user.role === 'client') {
    router.replace('/portal');
    return null;
  }

  return <ClientsPage />;
}
