// POST /api/search  { query, matchCount? }
// Finds the most relevant chunks the SIGNED-IN USER is allowed to read.
// Retrieval runs as the user (their access token), so row-level security and
// the can_read_document() check apply. No AI answer yet: that is Milestone 5.
import { route, HttpError } from '../lib/http.js';
import { authenticate } from '../lib/auth-middleware.js';
import { getUserClient } from '../lib/supabase.js';
import { EmbeddingError, embedQuery, getEmbeddingModel } from '../lib/embeddings.js';
import { formatSearchResults, getMinSimilarity, parseSearchRequest } from '../lib/search.js';

export default route({
  async POST(request) {
    const { accessToken } = await authenticate(request);

    let body;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON');
    }
    const { query, matchCount } = parseSearchRequest(body);

    let vector;
    try {
      vector = await embedQuery(query);
    } catch (err) {
      if (err instanceof EmbeddingError) {
        console.error('Query embedding failed:', err.message);
        throw new HttpError(err.status === 429 ? 429 : 503, 'Search is temporarily unavailable. Please try again shortly.');
      }
      throw err;
    }

    const { data, error } = await getUserClient(accessToken).rpc('match_document_chunks', {
      query_embedding: JSON.stringify(vector),
      p_embedding_model: getEmbeddingModel(),
      match_count: matchCount,
      min_similarity: getMinSimilarity(),
    });
    if (error) {
      console.error('match_document_chunks failed:', error.code ?? '', error.message);
      throw new HttpError(500, 'Search failed');
    }

    return { query, results: formatSearchResults(data) };
  },
});