// Input validation and output shaping for /api/search.
import { HttpError } from './http.js';

const MAX_QUERY_CHARS = 500;
const DEFAULT_MATCHES = 5;
const MAX_MATCHES = 10;
const SNIPPET_CHARS = 1500;

export function parseSearchRequest(body) {
  const query = typeof body?.query === 'string' ? body.query.replace(/\s+/g, ' ').trim() : '';
  if (query.length < 2) throw new HttpError(400, 'Please enter a question (at least 2 characters)');
  if (query.length > MAX_QUERY_CHARS) {
    throw new HttpError(400, `The question is too long (maximum ${MAX_QUERY_CHARS} characters)`);
  }
  let matchCount = DEFAULT_MATCHES;
  if (body.matchCount !== undefined) {
    matchCount = Number(body.matchCount);
    if (!Number.isInteger(matchCount) || matchCount < 1 || matchCount > MAX_MATCHES) {
      throw new HttpError(400, `matchCount must be a whole number from 1 to ${MAX_MATCHES}`);
    }
  }
  return { query, matchCount };
}

export function getMinSimilarity() {
  const raw = process.env.RETRIEVAL_MIN_SIMILARITY;
  if (raw === undefined || raw.trim() === '') return 0;
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new HttpError(500, 'RETRIEVAL_MIN_SIMILARITY must be a number from 0 to 1');
  }
  return value;
}

// Never exposes internal ids; only what the page needs to show a result.
export function formatSearchResults(rows) {
  return (rows ?? []).map((row) => ({
    documentTitle: row.document_title,
    chunkIndex: row.chunk_index,
    similarity: Math.round(Number(row.similarity) * 10000) / 10000,
    section: row.metadata?.section ?? null,
    page: row.metadata?.page ?? null,
    content: String(row.content ?? '').slice(0, SNIPPET_CHARS),
  }));
}