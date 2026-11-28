// Gemini embeddings (REST, no SDK). BACKEND ONLY.
//
// gemini-embedding-2 does not accept a task_type parameter; instead the task is
// written into the text itself:
//   documents:  "title: <title> | text: <content>"
//   queries:    "task: question answering | query: <question>"
// Vectors are requested at 768 dimensions (matches the database column) and the
// API normalises them for us.
//
// Messages in EmbeddingError never contain the API key.

export class EmbeddingError extends Error {
    constructor(message, status = 502) {
      super(message);
      this.name = 'EmbeddingError';
      this.status = status;
    }
  }
  
  export const EMBEDDING_DIMENSIONS = 768;
  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const REQUEST_TIMEOUT_MS = 30_000;
  const MAX_BATCH = 50;
  const RETRY_DELAY_MS = 1000;
  
  export function getEmbeddingModel() {
    const model = (process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2').trim();
    if (!/^[a-z0-9][a-z0-9.-]{2,60}$/.test(model)) {
      throw new EmbeddingError('GEMINI_EMBEDDING_MODEL is not a valid model name', 500);
    }
    return model;
  }
  
  function getApiKey() {
    const key = process.env.GEMINI_API_KEY;
    if (typeof key !== 'string' || key.trim() === '') {
      throw new EmbeddingError('Missing environment variable: GEMINI_API_KEY', 500);
    }
    return key.trim();
  }
  
  export function formatDocumentText(title, content) {
    const cleanTitle = String(title ?? '').replace(/\s+/g, ' ').trim() || 'none';
    return `title: ${cleanTitle} | text: ${content}`;
  }
  
  export function formatQueryText(query) {
    return `task: question answering | query: ${query}`;
  }
  
  async function errorFor(res) {
    const info = await res.json().catch(() => null);
    const status = typeof info?.error?.status === 'string' ? ` (${info.error.status})` : '';
    if (res.status === 429) {
      return new EmbeddingError('Gemini is rate-limiting this API key. Wait a minute and try again.', 429);
    }
    if (res.status === 401 || res.status === 403) {
      return new EmbeddingError(`Gemini rejected the API key or its permissions${status}`, 502);
    }
    if (res.status === 400) {
      return new EmbeddingError(`Gemini rejected the request${status}. Check GEMINI_API_KEY and GEMINI_EMBEDDING_MODEL.`, 502);
    }
    if (res.status === 404) {
      return new EmbeddingError(`The embedding model was not found${status}. Check GEMINI_EMBEDDING_MODEL.`, 502);
    }
    return new EmbeddingError(`Gemini returned HTTP ${res.status}${status}`, 502);
  }
  
  async function post(method, body) {
    const model = getEmbeddingModel();
    const key = getApiKey();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let res;
      try {
        res = await fetch(`${API_BASE}/models/${model}:${method}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        throw new EmbeddingError('Could not reach Gemini (network or timeout)');
      }
      if ((res.status === 500 || res.status === 503) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      if (!res.ok) throw await errorFor(res);
      return res.json();
    }
    throw new EmbeddingError('Gemini is temporarily unavailable');
  }
  
  function checkVector(values) {
    if (
      !Array.isArray(values) ||
      values.length !== EMBEDDING_DIMENSIONS ||
      !values.every((value) => typeof value === 'number' && Number.isFinite(value))
    ) {
      throw new EmbeddingError(
        `Gemini returned an unexpected embedding (expected ${EMBEDDING_DIMENSIONS} numbers)`,
      );
    }
    return values;
  }
  
  // items: [{ title, content }] -> array of 768-number vectors, same order
  export async function embedDocuments(items) {
    if (items.length === 0) return [];
    if (items.length > MAX_BATCH) throw new EmbeddingError(`At most ${MAX_BATCH} texts per request`, 500);
    const model = getEmbeddingModel();
    const data = await post('batchEmbedContents', {
      requests: items.map((item) => ({
        model: `models/${model}`,
        content: { parts: [{ text: formatDocumentText(item.title, item.content) }] },
        output_dimensionality: EMBEDDING_DIMENSIONS,
      })),
    });
    const embeddings = data.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== items.length) {
      throw new EmbeddingError('Gemini returned the wrong number of embeddings');
    }
    return embeddings.map((embedding) => checkVector(embedding?.values));
  }
  
  export async function embedQuery(query) {
    const model = getEmbeddingModel();
    const data = await post('embedContent', {
      model: `models/${model}`,
      content: { parts: [{ text: formatQueryText(query) }] },
      output_dimensionality: EMBEDDING_DIMENSIONS,
    });
    return checkVector(data.embedding?.values);
  }