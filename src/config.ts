import { readFileSync } from 'node:fs';
import type { Lang } from './types.ts';

const env = process.env;
const num = (name: string, fallback: number) => { const n = Number(env[name]); return env[name]?.trim() && Number.isFinite(n) ? n : fallback; }; // "60s" would become NaN, and a timer set to NaN never rests
const flag = (name: string, fallback: boolean) => (env[name] === undefined || env[name] === '' ? fallback : ['1', 'true', 'yes'].includes(env[name]!.toLowerCase()));

/** Hosts often offer the address inside a command (psql 'postgresql://...') or in quotes. Take the address out of it. Errors never repeat the value: it holds a password. */
export function databaseUrl(raw = ''): string {
  if (!raw.trim()) return '';
  const url = /postgres(?:ql)?:\/\/[^\s'"`]+/i.exec(raw)?.[0];
  if (!url) throw new Error('DATABASE_URL has no address starting with postgresql:// in it. Copy the whole connection string from the database host.');
  if (/:(?:\*|%2A|•)+@/i.test(url)) throw new Error('DATABASE_URL has a hidden password (****). Choose "Show password" before copying the connection string.');
  if (!/^[^/]+\/\/[^/@]+@[^/@]+/.test(url)) throw new Error('DATABASE_URL is cut short. Copy the whole connection string from the database host.');
  return url;
}

/** Published in the README so that judges can sign in. Set OPS_PASSWORD to anything else and the sign-in page stops offering it. */
export const TEST_PASSWORD = 'rescue-demo-2026';
/** Published here, so it protects nothing. Production refuses to start with it. */
export const DEV_SECRET = 'dev-only-secret-change-me';
export const config = {
  port: num('PORT', 8080),
  publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
  appSecret: env.APP_SECRET || DEV_SECRET,
  opsUser: env.OPS_USER || 'ops@dellivery.test',
  opsPassword: env.OPS_PASSWORD || TEST_PASSWORD,
  tmsBase: (env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/$/, ''),
  tmsKey: env.TMS_API_KEY || '',
  evalHooks: flag('EVAL_HOOKS', false),
  databaseUrl: databaseUrl(env.DATABASE_URL),
  sqlitePath: env.SQLITE_PATH || 'data/ndr.db',
  worker: flag('WORKER', true),
  // Weather per delivery slot and official disaster alerts, read in the background. Off means neither service is ever called.
  outside: flag('OUTSIDE_FEEDS', true),
  // Sites that may show the customer chat inside their own pages, separated by spaces. The chat link is secret, so any site may by default.
  embedSites: env.EMBED_SITES?.trim() || '*',
  // Days after which the link of a finished chat stops opening. 0 keeps links forever.
  linkDays: num('LINK_DAYS', 60),
  // SMS and phone calls. Empty means both are off and answer 404. Twilio calls this value the auth token.
  phoneAuthToken: env.PHONE_AUTH_TOKEN?.trim() || '',
  pollSeconds: num('POLL_SECONDS', 60),
  // Free hosting stops a server nobody has visited for 15 minutes, and does not always start it again. One visit to ourselves every few minutes prevents that. 0 turns it off.
  keepAwakeMinutes: num('KEEP_AWAKE_MINUTES', env.RENDER_EXTERNAL_URL ? 5 : 0),
  outreachDailyCap: num('OUTREACH_DAILY_CAP', 60),
  reminderMinutes: num('REMINDER_MINUTES', 120),
  handoffMinutes: num('HANDOFF_MINUTES', 120),
  // Indian hours in which the agent starts no contact, such as "21-9". Replies to a customer are always sent. Empty means none.
  quietHours: env.QUIET_HOURS || '',
  voiceRingSeconds: num('VOICE_RING_SECONDS', 45),
  anthropicKey: env.ANTHROPIC_API_KEY || '',
  llmWaitMs: 8000,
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
