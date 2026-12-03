// OpenRouter (OpenAI-compatible Chat Completions). One key, many models.
import { ProviderError, emptyReplyError, modelFromEnv, postJson, requireKey, envValue } from '../ai-common.js';

const LABEL = 'OpenRouter';

export const openrouter = {
  id: 'openrouter',
  label: 'OpenRouter',
  keyEnv: 'OPENROUTER_API_KEY',
  modelEnv: 'OPENROUTER_MODEL',
  isConfigured: () => envValue('OPENROUTER_API_KEY') !== null,
  get model() {
    return modelFromEnv('OPENROUTER_MODEL', 'google/gemini-3.7-flash', { allowSlash: true });
  },

  async generate({ system, messages, maxOutputTokens }) {
    const model = this.model;
    const key = requireKey('OPENROUTER_API_KEY', LABEL);
    const appUrl = envValue('APP_URL');
    const data = await postJson({
      label: LABEL,
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: {
        Authorization: `Bearer ${key}`,
        'X-Title': 'Company Docs Assistant',
        ...(appUrl && /^https?:\/\//.test(appUrl) ? { 'HTTP-Referer': appUrl } : {}),
      },
      body: {
        model,
        messages: [{ role: 'system', content: system }, ...messages],
        max_tokens: maxOutputTokens,
      },
      modelEnv: 'OPENROUTER_MODEL',
      model,
    });

    // OpenRouter can answer HTTP 200 with an error object in the body.
    if (data.error) {
      const code = data.error.code ?? '';
      throw new ProviderError(`${LABEL} reported an error${code ? ` (${String(code).slice(0, 40)})` : ''}. Check OPENROUTER_MODEL and your credits.`);
    }
    const choice = data.choices?.[0];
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