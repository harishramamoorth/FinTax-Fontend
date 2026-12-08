import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClientPortalAreaKey } from '../components/portal/types';
import {
  createClientAreaRecord,
  deleteClientAreaDraft,
  getClientAreaRecords,
  markClientAreaRecordPaid,
  replyToClientAreaRecord,
  updateClientAreaDraft,
  type ClientAreaReplyInput,
  type ClientAreaRecordInput,
  type JsonObject,
} from './clientAreaApi';

export const clientAreaQueryKeys = {
  records: (area: ClientPortalAreaKey) => ['client-area', area, 'records'] as const,
};

export function useClientAreaRecords(area: ClientPortalAreaKey, enabled = true) {
  return useQuery({
    queryKey: clientAreaQueryKeys.records(area),
    queryFn: ({ signal }) => getClientAreaRecords(area, signal),
    enabled,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useCreateClientAreaRecord(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClientAreaRecordInput) => createClientAreaRecord(area, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
    },
  });
}

export function useUpdateClientAreaDraft(area: ClientPortalAreaKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: JsonObject }) => updateClientAreaDraft(area, id, data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records(area) });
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
