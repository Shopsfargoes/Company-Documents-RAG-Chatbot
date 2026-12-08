// GET/PATCH /api/admin/settings - admin-editable behaviour. Administrators only.
//   defaultDocumentVisibility  'company' | 'restricted'  (new documents start this way)
//   answerProvider             gemini | openai | anthropic | openrouter  (who writes chat answers)
import { route, HttpError } from '../http.js';
import { requireAdmin } from '../auth-middleware.js';
import { getAdminClient } from '../supabase.js';
import { getSetting, setSetting } from '../settings-store.js';
import { PROVIDER_SETTING_KEY, getProvider, isProviderId, resolveProvider } from '../ai-provider.js';

const VISIBILITY_KEY = 'default_document_visibility';
const VISIBILITIES = new Set(['company', 'restricted']);

export default route({
  async GET(request) {
    await requireAdmin(request);
    const { data, error } = await getAdminClient()
      .from('app_settings')
      .select('value, updated_at')
      .eq('key', VISIBILITY_KEY)
      .maybeSingle();
    if (error) {
      console.error('Reading settings failed:', error.message);
      throw new HttpError(500, 'Could not load settings');
    }
    const { provider, source } = await resolveProvider(getSetting);
    return {
      defaultDocumentVisibility: data?.value ?? 'restricted',
      updatedAt: data?.updated_at ?? null,
      answerProvider: provider.id,
      answerProviderSource: source,
    };
  },

  async PATCH(request) {
    const { profile } = await requireAdmin(request);

    let body;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON');
    }
    const result = {};

    if (body?.defaultDocumentVisibility !== undefined) {
      if (!VISIBILITIES.has(body.defaultDocumentVisibility)) {
        throw new HttpError(400, "defaultDocumentVisibility must be 'company' or 'restricted'");
      }
      try {
        await setSetting(VISIBILITY_KEY, body.defaultDocumentVisibility, profile.id);
      } catch {
        throw new HttpError(500, 'Could not save settings');
      }
      result.defaultDocumentVisibility = body.defaultDocumentVisibility;
    }

    if (body?.answerProvider !== undefined) {
      if (!isProviderId(body.answerProvider)) {
        throw new HttpError(400, 'answerProvider must be gemini, openai, anthropic or openrouter');
      }
      const provider = getProvider(body.answerProvider);
      if (!provider.isConfigured()) {
        throw new HttpError(400, `${provider.label} has no API key yet. Add ${provider.keyEnv} in Vercel and redeploy first.`);
      }
      try {
        await setSetting(PROVIDER_SETTING_KEY, provider.id, profile.id);
      } catch {
        throw new HttpError(500, 'Could not save settings');
      }
      result.answerProvider = provider.id;
    }

    if (Object.keys(result).length === 0) throw new HttpError(400, 'Nothing to change');
    return result;
  },
});