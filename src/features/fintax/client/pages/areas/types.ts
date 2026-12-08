import type { DemoDocument } from '../../../shared/demoWorkflow';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import type { ClientPortalAreaKey } from '../../components/portal/types';

export type DocumentAreaKey = Exclude<ClientPortalAreaKey, 'inv' | 'term'>;

export interface ClientAreaPageProps {
  lang: AssistantLanguage;
  documents: DemoDocument[];
  companyName: string;
  clientKey?: string;
  activePeriod?: { year: number; month: number };
  onOpenHelp?: () => void;
}

export interface ClientAreaDispatcherProps extends ClientAreaPageProps {
  area: ClientPortalAreaKey;
}
