// POST /api/admin/embed - create embeddings for the next batch of chunks.
// The admin page calls it repeatedly until nothing remains. A document becomes
// 'indexed' (searchable) when all of its chunks have embeddings.
// Chunk text is sent to Google's Gemini API. Administrators only.
import { route, HttpError } from '../http.js';
import { requireAdmin } from '../auth-middleware.js';
import { EmbeddingError, embedDocuments, getEmbeddingModel } from '../embeddings.js';
import { embedPendingChunks } from '../indexing.js';
import { StoreError } from '../document-store.js';
import * as store from '../document-store.js';

const BATCH_SIZE = 16;

export default route({
  async POST(request) {
    await requireAdmin(request);
    try {
      const model = getEmbeddingModel();
      const result = await embedPendingChunks(
        { store, embed: embedDocuments },
        { model, batchSize: BATCH_SIZE },
      );
      return { ...result, model };
    } catch (err) {
      if (err instanceof EmbeddingError) throw new HttpError(err.status, err.message);
      if (err instanceof StoreError) throw new HttpError(500, err.message);
      console.error('Unexpected embedding error:', err?.message ?? err);
      throw new HttpError(500, `Unexpected error: ${String(err?.message ?? err).slice(0, 200)}`);
    }
  },
});
