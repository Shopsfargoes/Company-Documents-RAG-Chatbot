// Picks the answer provider. The retrieval pipeline never changes when you
// switch providers, and there is NO silent fallback to another provider.
//
// Order of precedence:
//   1. the provider an administrator chose on the admin page (stored setting)
//   2. the AI_PROVIDER environment variable
//   3. gemini
import { ProviderError, envValue } from './ai-common.js';
import { gemini } from './providers/gemini.js';
import { openai } from './providers/openai.js';
import { anthropic } from './providers/anthropic.js';
import { openrouter } from './providers/openrouter.js';

const PROVIDERS = { gemini, openai, anthropic, openrouter };
export const PROVIDER_SETTING_KEY = 'answer_provider';

export function listProviders() {
  return Object.values(PROVIDERS);
}

export function isProviderId(id) {
  return typeof id === 'string' && Object.hasOwn(PROVIDERS, id.toLowerCase());
}

export function getProvider(id = envValue('AI_PROVIDER') ?? 'gemini') {
  if (!isProviderId(id)) {
    throw new ProviderError(`AI_PROVIDER must be one of: ${Object.keys(PROVIDERS).join(', ')}`, 500);
  }
  return PROVIDERS[String(id).toLowerCase()];
}

// readSetting(key) -> stored value or null. A stored value that is not a valid
// provider (for example one that was removed) is ignored.
export async function resolveProvider(readSetting) {
  const stored = await readSetting(PROVIDER_SETTING_KEY);
  if (isProviderId(stored)) return { provider: getProvider(stored), source: 'admin setting' };
  const fromEnv = envValue('AI_PROVIDER');
  return { provider: getProvider(), source: fromEnv ? 'environment variable' : 'default' };
}