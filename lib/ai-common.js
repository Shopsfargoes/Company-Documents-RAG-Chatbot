// Shared helpers for the AI answer providers. BACKEND ONLY.
//
// ProviderError messages are written to be safe to show to an administrator:
// they never contain API keys, prompts, or the provider's own error text.

export class ProviderError extends Error {
    constructor(message, status = 502) {
      super(message);
      this.name = 'ProviderError';
      this.status = status;
    }
  }
  
  const REQUEST_TIMEOUT_MS = 30_000;
  
  export function envValue(name) {
    const value = process.env[name];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  }
  
  export function requireKey(envName, label) {
    const key = envValue(envName);
    if (!key) throw new ProviderError(`Missing environment variable: ${envName} (needed for ${label})`, 500);
    return key;
  }
  
  export function modelFromEnv(envName, fallback, { allowSlash = false } = {}) {
    const model = envValue(envName) ?? fallback;
    const pattern = allowSlash ? /^[A-Za-z0-9][A-Za-z0-9._:/-]{1,100}$/ : /^[A-Za-z0-9][A-Za-z0-9._:-]{1,100}$/;
    if (!pattern.test(model)) throw new ProviderError(`${envName} is not a valid model name`, 500);
    return model;
  }
  
  function shortCode(data) {
    const error = data?.error;
    const raw = error?.type ?? error?.status ?? error?.code ?? (typeof error === 'string' ? error : '');
    return typeof raw === 'string' || typeof raw === 'number' ? String(raw).slice(0, 60) : '';
  }
  
  export function errorFromResponse(label, status, data, modelEnv, model) {
    const code = shortCode(data);
    const suffix = code ? ` (${code})` : '';
    if (status === 401 || status === 403) {
      return new ProviderError(`${label} rejected the API key or its permissions${suffix}`, 502);
    }
    if (status === 402) {
      return new ProviderError(`${label} reports insufficient credits or missing billing${suffix}`, 502);
    }
    if (status === 404) {
      return new ProviderError(`${label} could not find the model "${model}". Check ${modelEnv}.`, 502);
    }
    if (status === 429) {
      return new ProviderError(`${label} is rate-limiting requests, or the quota is used up${suffix}. Wait a minute and check your plan and billing.`, 429);
    }
    if (status === 400 || status === 422) {
      return new ProviderError(`${label} rejected the request${suffix}. Check ${modelEnv}.`, 502);
    }
    if (status >= 500) {
      return new ProviderError(`${label} is temporarily unavailable (HTTP ${status})`, 503);
    }
    return new ProviderError(`${label} returned HTTP ${status}${suffix}`, 502);
  }
  
  // POSTs JSON and returns the parsed JSON body, or throws a ProviderError.
  export async function postJson({ label, url, headers, body, modelEnv, model }) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new ProviderError(
        timedOut ? `${label} took too long to respond` : `Could not reach ${label} (network error)`,
        timedOut ? 504 : 502,
      );
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw errorFromResponse(label, res.status, data, modelEnv, model);
    if (data === null || typeof data !== 'object') {
      throw new ProviderError(`${label} returned an unreadable response`);
    }
    return data;
  }
  
  export function emptyReplyError(label, reason) {
    const detail = typeof reason === 'string' && reason ? ` (${reason.slice(0, 40)})` : '';
    return new ProviderError(
      `${label} returned no text${detail}. If it stopped because of the length limit, raise CHAT_MAX_OUTPUT_TOKENS.`,
    );
  }