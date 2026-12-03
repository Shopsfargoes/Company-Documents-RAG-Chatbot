// Anthropic Claude (Messages API).
import { ProviderError, emptyReplyError, modelFromEnv, postJson, requireKey, envValue } from '../ai-common.js';

const LABEL = 'Anthropic';

export const anthropic = {
  id: 'anthropic',
  label: 'Anthropic Claude',
  keyEnv: 'ANTHROPIC_API_KEY',
  modelEnv: 'ANTHROPIC_MODEL',
  isConfigured: () => envValue('ANTHROPIC_API_KEY') !== null,
  get model() {
    return modelFromEnv('ANTHROPIC_MODEL', 'claude-haiku-5-5');
  },

  async generate({ system, messages, maxOutputTokens }) {
    const model = this.model;
    const key = requireKey('ANTHROPIC_API_KEY', LABEL);
    const data = await postJson({
      label: LABEL,
      url: 'https://api.anthropic.com/v1/messages',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: { model, max_tokens: maxOutputTokens, system, messages },
      modelEnv: 'ANTHROPIC_MODEL',
      model,
    });

    if (data.stop_reason === 'refusal') throw new ProviderError(`${LABEL} declined to answer this request`, 422);
    const text = (data.content ?? [])
      .filter((block) => block?.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('')
      .trim();
    if (!text) throw emptyReplyError(LABEL, data.stop_reason);

    return {
      text,
      usage: data.usage
        ? { inputTokens: data.usage.input_tokens ?? null, outputTokens: data.usage.output_tokens ?? null }
        : null,
    };
  },
};