// POST /api/chat  { question }
// Answers a question using ONLY passages the signed-in user may read.
//   1. embed the question           2. retrieve as the user (RLS + can_read_document)
//   3. ask the configured AI provider to answer from those passages, with citations
// Provider: AI_PROVIDER = gemini | openai | anthropic | openrouter (no silent fallback).
// Conversations and history are added in Milestone 6.
import { route, HttpError } from '../lib/http.js';
import { authenticate } from '../lib/auth-middleware.js';
import { getUserClient } from '../lib/supabase.js';
import { EmbeddingError, embedQuery, getEmbeddingModel } from '../lib/embeddings.js';
import { ProviderError } from '../lib/ai-common.js';
import { getProvider } from '../lib/ai-provider.js';
import { checkRateLimit } from '../lib/rate-limit.js';
import { answerQuestion, getChatSettings, parseChatRequest, rowsToChunks } from '../lib/rag.js';

export default route({
  async POST(request) {
    const { accessToken, profile } = await authenticate(request);

    let body;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON');
    }
    const { question } = parseChatRequest(body);
    const settings = getChatSettings();

    const limit = checkRateLimit(`chat:${profile.id}`, { limit: settings.rateLimitPerMinute, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new HttpError(429, `You are asking too quickly. Please wait ${limit.retryAfterSeconds} seconds and try again.`);
    }

    let provider;
    try {
      provider = getProvider();
      provider.model; // validates the model setting early
    } catch (err) {
      console.error('Chat provider is not configured correctly:', err?.message ?? err);
      throw new HttpError(500, 'The assistant is not configured correctly. Please tell an administrator.');
    }

    let vector;
    try {
      vector = await embedQuery(question);
    } catch (err) {
      if (err instanceof EmbeddingError) {
        console.error('Question embedding failed:', err.message);
        throw new HttpError(err.status === 429 ? 429 : 503, 'The assistant is temporarily unavailable. Please try again shortly.');
      }
      throw err;
    }

    const { data, error } = await getUserClient(accessToken).rpc('match_document_chunks', {
      query_embedding: JSON.stringify(vector),
      p_embedding_model: getEmbeddingModel(),
      match_count: settings.matchCount,
      min_similarity: settings.minSimilarity,
    });
    if (error) {
      console.error('match_document_chunks failed:', error.code ?? '', error.message);
      throw new HttpError(500, 'Search failed');
    }
    const chunks = rowsToChunks(data);

    let result;
    try {
      result = await answerQuestion({ provider, question, chunks, maxOutputTokens: settings.maxOutputTokens });
    } catch (err) {
      if (err instanceof ProviderError) {
        console.error(`Answer provider ${provider.id} failed:`, err.message);
        throw new HttpError(err.status === 429 ? 429 : 503, 'The assistant is temporarily unavailable. Please try again shortly.');
      }
      throw err;
    }

    return {
      answer: result.answer,
      found: result.found,
      citationsFound: result.citationsFound,
      sources: result.sources,
      provider: provider.id,
      model: provider.model,
      retrieved: chunks.length,
    };
  },
});