// POST /api/chat  { question, conversationId? }
// Answers a question using ONLY passages the signed-in user may read, and saves
// the exchange to the user's conversation.
//   1. load the conversation history from the DATABASE (never from the browser)
//   2. embed the question (short follow-ups are searched with the previous question)
//   3. retrieve as the user (RLS + can_read_document)
//   4. ask the configured AI provider to answer from those passages, with citations
//   5. save question + answer (service role, after ownership was verified)
// Provider: AI_PROVIDER = gemini | openai | anthropic | openrouter (no silent fallback).
import { route, HttpError } from '../lib/http.js';
import { authenticate } from '../lib/auth-middleware.js';
import { getAdminClient, getUserClient } from '../lib/supabase.js';
import { EmbeddingError, embedQuery, getEmbeddingModel } from '../lib/embeddings.js';
import { ProviderError } from '../lib/ai-common.js';
import { getProvider } from '../lib/ai-provider.js';
import { checkRateLimit } from '../lib/rate-limit.js';
import { answerQuestion, getChatSettings, parseChatRequest, rowsToChunks } from '../lib/rag.js';
import {
  ConversationError,
  HISTORY_MESSAGES,
  MAX_MESSAGES_PER_CONVERSATION,
  buildRetrievalQuery,
  countMessages,
  createConversation,
  getOwnedConversation,
  isUuid,
  loadRecentMessages,
  saveExchange,
  titleFromQuestion,
} from '../lib/conversation-store.js';

export default route({
  async POST(request) {
    const questionAt = new Date();
    const { accessToken, profile } = await authenticate(request);

    let body;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON');
    }
    const { question } = parseChatRequest(body);
    let conversationId = null;
    if (body.conversationId !== undefined && body.conversationId !== null) {
      if (!isUuid(body.conversationId)) throw new HttpError(400, 'Invalid conversation id');
      conversationId = body.conversationId;
    }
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

    // 1. history (only from a conversation that really belongs to this user)
    const userClient = getUserClient(accessToken);
    let history = [];
    try {
      if (conversationId) {
        if (!(await getOwnedConversation(userClient, conversationId))) {
          throw new HttpError(404, 'Conversation not found');
        }
        if ((await countMessages(userClient, conversationId)) >= MAX_MESSAGES_PER_CONVERSATION) {
          throw new HttpError(400, 'This conversation is full. Please start a new chat.');
        }
        history = await loadRecentMessages(userClient, conversationId, HISTORY_MESSAGES);
      }
    } catch (err) {
      if (err instanceof ConversationError) throw new HttpError(500, err.message);
      throw err;
    }

    // 2. embed
    let vector;
    try {
      vector = await embedQuery(buildRetrievalQuery(question, history));
    } catch (err) {
      if (err instanceof EmbeddingError) {
        console.error('Question embedding failed:', err.message);
        throw new HttpError(err.status === 429 ? 429 : 503, 'The assistant is temporarily unavailable. Please try again shortly.');
      }
      throw err;
    }

    // 3. retrieve as the user
    const { data, error } = await userClient.rpc('match_document_chunks', {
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

    // 4. answer
    let result;
    try {
      result = await answerQuestion({ provider, question, chunks, history, maxOutputTokens: settings.maxOutputTokens });
    } catch (err) {
      if (err instanceof ProviderError) {
        console.error(`Answer provider ${provider.id} failed:`, err.message);
        throw new HttpError(err.status === 429 ? 429 : 503, 'The assistant is temporarily unavailable. Please try again shortly.');
      }
      throw err;
    }

    // 5. save (a saving problem must not lose the answer the user already waited for)
    const usedProvider = chunks.length > 0;
    let saved = true;
    let title = null;
    try {
      const admin = getAdminClient();
      if (!conversationId) {
        const created = await createConversation(admin, profile.id, titleFromQuestion(question));
        conversationId = created.id;
        title = created.title;
      }
      await saveExchange(admin, {
        conversationId,
        question,
        questionAt,
        answer: result.answer,
        sources: result.sources,
        provider: usedProvider ? provider.id : null,
        model: usedProvider ? provider.model : null,
      });
    } catch (err) {
      if (!(err instanceof ConversationError)) throw err;
      saved = false;
    }

    return {
      conversationId: saved ? conversationId : null,
      title,
      saved,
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