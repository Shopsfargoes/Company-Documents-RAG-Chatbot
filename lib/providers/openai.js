// OpenAI (Chat Completions API).
import { ProviderError, emptyReplyError, modelFromEnv, postJson, requireKey, envValue } from '../ai-common.js';

const LABEL = 'OpenAI';

export const openai = {
  id: 'openai',
  label: 'OpenAI',
  keyEnv: 'OPENAI_API_KEY',
  modelEnv: 'OPENAI_MODEL',
  isConfigured: () => envValue('OPENAI_API_KEY') !== null,
  get model() {
    return modelFromEnv('OPENAI_MODEL', 'gpt-5.4-mini');
  },

  async generate({ system, messages, maxOutputTokens }) {
    const model = this.model;
    const key = requireKey('OPENAI_API_KEY', LABEL);
    // Newer OpenAI models are "reasoning" models: they use max_completion_tokens
    // (reasoning tokens count towards it) and accept no temperature setting.
    const data = await postJson({
      label: LABEL,
      url: 'https://api.openai.com/v1/chat/completions',
      headers: { Authorization: `Bearer ${key}` },
      body: {
        model,
        messages: [{ role: 'system', content: system }, ...messages],
        max_completion_tokens: maxOutputTokens,
      },
      modelEnv: 'OPENAI_MODEL',
      model,
    });

    const choice = data.choices?.[0];
    if (choice?.message?.refusal) throw new ProviderError(`${LABEL} declined to answer this request`, 422);
    const text = typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';
    if (!text) throw emptyReplyError(LABEL, choice?.finish_reason);

    return {
      text,
      usage: data.usage
        ? { inputTokens: data.usage.prompt_tokens ?? null, outputTokens: data.usage.completion_tokens ?? null }
        : null,
    };
  },
};