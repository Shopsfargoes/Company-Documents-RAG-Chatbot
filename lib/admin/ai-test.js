// GET /api/admin/ai-test              -> lists the providers and which have a key
// GET /api/admin/ai-test?provider=ID  -> sends a tiny test prompt to that provider
// Lets an administrator verify each provider's key and model without switching
// the active provider. The test prompt contains no company data. Administrators only.
import { route, HttpError } from '../http.js';
import { requireAdmin } from '../auth-middleware.js';
import { ProviderError } from '../ai-common.js';
import { getProvider, listProviders, resolveProvider } from '../ai-provider.js';
import { getSetting } from '../settings-store.js';

function describeAll() {
  return listProviders().map((provider) => {
    let model = null;
    try {
      model = provider.model;
    } catch {
      model = null;
    }
    return { id: provider.id, label: provider.label, configured: provider.isConfigured(), model, keyEnv: provider.keyEnv, modelEnv: provider.modelEnv };
  });
}

export default route({
  async GET(request) {
    await requireAdmin(request);
    const requested = new URL(request.url).searchParams.get('provider');
    const providers = describeAll();
    const active = await resolveProvider(getSetting).catch(() => null);
    const activeInfo = { activeProvider: active?.provider.id ?? null, activeSource: active?.source ?? null };
    if (!requested) return { providers, ...activeInfo };

    try {
      const provider = getProvider(requested);
      const started = Date.now();
      const result = await provider.generate({
        system: 'You are a connectivity test. Follow the user instruction exactly.',
        messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
        maxOutputTokens: 1024,
      });
      return {
        providers,
        ...activeInfo,
        ok: true,
        provider: provider.id,
        model: provider.model,
        reply: result.text.slice(0, 100),
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      if (err instanceof ProviderError) throw new HttpError(err.status, err.message);
      throw err;
    }
  },
});