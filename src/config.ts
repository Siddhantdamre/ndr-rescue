import { readFileSync } from 'node:fs';
import type { Lang } from './types.ts';

const env = process.env;
const num = (name: string, fallback: number) => (env[name] ? Number(env[name]) : fallback);
const flag = (name: string, fallback: boolean) => (env[name] === undefined || env[name] === '' ? fallback : ['1', 'true', 'yes'].includes(env[name]!.toLowerCase()));

export const config = {
  port: num('PORT', 8080),
  publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
  appSecret: env.APP_SECRET || 'dev-only-secret-change-me',
  opsUser: env.OPS_USER || 'ops@dellivery.test',
  opsPassword: env.OPS_PASSWORD || 'rescue-demo-2026',
  tmsBase: (env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/$/, ''),
  tmsKey: env.TMS_API_KEY || '',
  evalHooks: flag('EVAL_HOOKS', false),
  databaseUrl: env.DATABASE_URL || '',
  sqlitePath: env.SQLITE_PATH || 'data/ndr.db',
  worker: flag('WORKER', true),
  pollSeconds: num('POLL_SECONDS', 60),
  outreachDailyCap: num('OUTREACH_DAILY_CAP', 60),
  reminderMinutes: num('REMINDER_MINUTES', 120),
  handoffMinutes: num('HANDOFF_MINUTES', 120),
  // Indian hours in which the agent starts no contact, such as "21-9". Replies to a customer are always sent. Empty means none.
  quietHours: env.QUIET_HOURS || '',
  voiceRingSeconds: num('VOICE_RING_SECONDS', 45),
  anthropicKey: env.ANTHROPIC_API_KEY || '',
  llmModel: env.LLM_MODEL || 'claude-opus-5-6',
  // Assumptions behind the rupee figure; replace them with invoice rates before quoting finance.
  // Every outbound message is counted, because replies inside the 24-hour window are billed since October 2026.
  waMessageInr: num('WA_MESSAGE_INR', 0.145),
  usdInr: num('USD_INR', 90),
};

export interface BrandConfig { tone: 'warm' | 'formal'; pilot: boolean; languages: Lang[]; allowedActions: string[]; /** The courier says a word to the customer before asking for money. */ doorWord: boolean }
const brands = JSON.parse(readFileSync(new URL('../config/brands.json', import.meta.url), 'utf8')) as Record<string, Partial<BrandConfig>>;
export function brandConfig(brand: string): BrandConfig {
  return { ...(brands.default as BrandConfig), ...(brands[brand] ?? {}) };
}
