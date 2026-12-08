// Admin-editable settings stored in the app_settings table (backend only).
import { getAdminClient } from './supabase.js';

// Returns the stored value, or null if unset or unreadable (callers then fall
// back to their defaults, so a settings problem never takes the chat down).
export async function getSetting(key) {
  const { data, error } = await getAdminClient()
    .from('app_settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();
  if (error) {
    console.error('Could not read setting', key, error.code ?? '', error.message);
    return null;
  }
  return data?.value ?? null;
}

// Throws an Error with a safe message when the database refuses.
export async function setSetting(key, value, userId) {
  const { error } = await getAdminClient()
    .from('app_settings')
    .upsert(
      { key, value, updated_by: userId, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    );
  if (error) {
    console.error('Could not save setting', key, error.code ?? '', error.message);
    throw new Error('Could not save the setting');
  }
}