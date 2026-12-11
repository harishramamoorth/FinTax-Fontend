import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';
import type { ClientTodoConfig, TodoStatus } from '@/features/fintax/shared/kanzleiTodos';

export interface AdminTodoClient {
  client_folder: string;
  company_name: string;
  configuration: ClientTodoConfig | null;
  statuses: Record<string, Record<string, TodoStatus>>;
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...extra,
    'x-user-role': 'admin',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchAdminTodoClients(): Promise<AdminTodoClient[]> {
  const response = await fetchWithBackendFallback('/api/admin/todos', {
    headers: headers(),
    cache: 'no-store',
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not load client to-dos.' }));
    throw new Error(error.detail || 'Could not load client to-dos.');
  }
  const body = await response.json() as AdminTodoClient[];
  if (!Array.isArray(body)) throw new Error('To-dos response was invalid.');
  return body;
}

export async function updateAdminTodoConfiguration(
  clientFolder: string,
  configuration: ClientTodoConfig,
): Promise<void> {
  const response = await fetchWithBackendFallback(
    `/api/admin/todos/${encodeURIComponent(clientFolder)}/configuration`,
    {
      method: 'PUT',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(configuration),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not save client to-do settings.' }));
    throw new Error(error.detail || 'Could not save client to-do settings.');
  }
}

export async function updateAdminTodoStatus(
  clientFolder: string,
  period: string,
  taskId: string,
  value: TodoStatus,
): Promise<void> {
  const response = await fetchWithBackendFallback(
    `/api/admin/todos/${encodeURIComponent(clientFolder)}/status`,
    {
      method: 'PUT',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ period, task_id: taskId, value }),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not update task status.' }));
    throw new Error(error.detail || 'Could not update task status.');
  }
}
