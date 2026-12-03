// Picks the answer provider. The retrieval pipeline never changes when you
// switch providers, and there is NO silent fallback to another provider.
import { ProviderError, envValue } from './ai-common.js';
import { gemini } from './providers/gemini.js';
import { openai } from './providers/openai.js';
import { anthropic } from './providers/anthropic.js';
import { openrouter } from './providers/openrouter.js';

const PROVIDERS = { gemini, openai, anthropic, openrouter };

export function listProviders() {
  return Object.values(PROVIDERS);
}

export function getProvider(id = envValue('AI_PROVIDER') ?? 'gemini') {
  const provider = PROVIDERS[String(id).toLowerCase()];
  if (!provider) {
    throw new ProviderError(`AI_PROVIDER must be one of: ${Object.keys(PROVIDERS).join(', ')}`, 500);
  }
  return provider;
}