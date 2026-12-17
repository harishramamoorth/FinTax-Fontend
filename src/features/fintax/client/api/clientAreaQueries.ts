import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClientPortalAreaKey } from '../components/portal/types';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  createClientAreaRecord,
  deleteClientAreaDraft,
  getClientAreaRecords,
  markClientAreaRecordPaid,
  replyToClientAreaRecord,
  updateClientAreaDraft,
  type ClientAreaDraftUpdate,
  type ClientAreaReplyInput,
  type ClientAreaRecordInput,
} from './clientAreaApi';

export const clientAreaQueryKeys = {
  records: (area: ClientPortalAreaKey, clientScope?: string) =>
    clientScope
      ? ['client-area', area, 'records', clientScope] as const
      : ['client-area', area, 'records'] as const,
};

export function useClientAreaRecords(area: ClientPortalAreaKey, enabled = true, clientScope = '') {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return subscribeLiveEvents((event) => {
      if (
        event.type === 'live_events_connected' ||
        (event.type === 'client_area_updated' && (!event.area || event.area === area))
      ) {
        void queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
      }
    });
  }, [area, enabled, queryClient]);

  return useQuery({
    queryKey: clientAreaQueryKeys.records(area, clientScope),
    queryFn: ({ signal }) => getClientAreaRecords(area, signal),
    enabled,
    staleTime: 15_000,
    refetchInterval: area === 'fibu' || area === 'stamm' ? false : 30_000,
    retry: 1,
  });
}

export function useCreateClientAreaRecord(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClientAreaRecordInput) => createClientAreaRecord(area, input),
    onSuccess: () => {
      const invalidation = queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
      if (area === 'stamm') {
        void invalidation;
        return;
      }
      return invalidation;
    },
  });
}

export function useUpdateClientAreaDraft(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...update }: { id: string } & ClientAreaDraftUpdate) => updateClientAreaDraft(area, id, update),
    onSuccess: () => {
      const invalidation = queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
      if (area === 'stamm') {
        void invalidation;
        return;
      }
      return invalidation;
    },
  });
}

export function useDeleteClientAreaDraft(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (recordId: string) => deleteClientAreaDraft(area, recordId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
    },
  });
}

export function useReplyToClientAreaRecord(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reply }: { id: string; reply: ClientAreaReplyInput }) => replyToClientAreaRecord(area, id, reply),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
    },
  });
}

export function useMarkClientAreaRecordPaid(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (recordId: string) => markClientAreaRecordPaid(area, recordId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
    },
  });
}
