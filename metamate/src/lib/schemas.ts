import { z } from 'zod';

export const RoleSchema = z.enum(['ADMIN', 'SALES', 'PRODUCT']);
export type UserRole = z.infer<typeof RoleSchema>;

export const UserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: RoleSchema,
  created_at: z.string().optional(),
});
export type User = z.infer<typeof UserSchema>;

export interface KnowledgeSource {
  id: string;
  agent_id?: string;
  type: 'url' | 'pdf' | 'excel';
  origin: string;
  status: string;
  text?: string | null;
  created_at?: string;
}

export interface Feature {
  id: string;
  agent_id: string;
  name: string;
  description?: string | null;
  created_at?: string;
}

export interface Agent {
  id: string;
  name: string;
  product_name?: string | null;
  status: string;
  scrape_level?: string;
  progress?: string | null;
  created_at?: string;
  updated_at?: string;
  sources?: KnowledgeSource[];
  features?: Feature[];
  featureCount?: number;
  pageCount?: number;
  workflowCount?: number;
  hasDemoLogin?: boolean;
  pages?: { url: string; title: string; purpose: string }[];
  workflows?: { name: string; steps: { goal: string; tool: string }[] }[];
}

export interface DemoRequest {
  id: string;
  prospect_name: string;
  prospect_email: string;
  agent_id: string;
  agent_name?: string;
  preferred_time?: string | null;
  status: 'pending' | 'scheduled' | 'live' | 'ended' | 'failed';
  room_id?: string | null;
  created_at: string;
}

export interface Participant {
  id: string;
  meeting_id: string;
  kind: 'CLIENT' | 'AI' | 'HUMAN';
  user_id?: string | null;
  user_name?: string | null;
  user_role?: string | null;
  joined_at: string;
  left_at?: string | null;
}

export interface EventItem {
  id: string;
  meeting_id: string;
  type: string;
  payload_json?: string | null;
  ts: string;
}

export interface ReportContent {
  features_shown?: string[];
  customer_needs?: string[];
  requirements?: string[];
  sentiment?: { topic: string; sentiment: string }[];
  business_analysis?: string;
  handoffs?: string[];
  open_questions?: string[];
  demo_mode?: boolean;
}
