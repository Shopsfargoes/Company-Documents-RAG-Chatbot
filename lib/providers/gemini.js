// Google Gemini (generateContent). Uses the same GEMINI_API_KEY as embeddings.
import { ProviderError, emptyReplyError, modelFromEnv, postJson, requireKey, envValue } from '../ai-common.js';

const LABEL = 'Gemini';

export const gemini = {
  id: 'gemini',
  label: 'Google Gemini',
  keyEnv: 'GEMINI_API_KEY',
  modelEnv: 'GEMINI_MODEL',
  isConfigured: () => envValue('GEMINI_API_KEY') !== null,
  get model() {
    return modelFromEnv('GEMINI_MODEL', 'gemini-3.7-flash');
  },

  // messages: [{ role: 'user' | 'assistant', content }]
  async generate({ system, messages, maxOutputTokens }) {
    const model = this.model;
    const key = requireKey('GEMINI_API_KEY', LABEL);
    const data = await postJson({
      label: LABEL,
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      headers: { 'x-goog-api-key': key },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: { maxOutputTokens },
      },
      modelEnv: 'GEMINI_MODEL',
      model,
    });

    if (data.promptFeedback?.blockReason) {
      throw new ProviderError(`${LABEL} blocked the request (${String(data.promptFeedback.blockReason).slice(0, 40)})`, 422);
    }
    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => typeof part.text === 'string' && !part.thought)
      .map((part) => part.text)
      .join('')
      .trim();
    if (!text) throw emptyReplyError(LABEL, candidate?.finishReason);

    return {
      text,
      usage: data.usageMetadata
        ? { inputTokens: data.usageMetadata.promptTokenCount ?? null, outputTokens: data.usageMetadata.candidatesTokenCount ?? null }
        : null,
    };
  },
};