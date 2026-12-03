// "Answer provider" test panel on the admin page. Shows which providers have a
// key, and sends a tiny test prompt (no company data) to the one you pick.
import { apiFetch } from './auth.js';

const $ = (id) => document.getElementById(id);

function showNotice(text, kind = 'ok') {
  const el = $('ai-notice');
  el.textContent = text;
  el.className = `notice ${kind}`;
  el.hidden = false;
}

async function loadProviders() {
  const res = await apiFetch('/api/admin/ai-test');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return showNotice(body.error || `Could not load providers (${res.status}).`, 'bad');

  const select = $('ai-provider');
  select.replaceChildren();
  for (const provider of body.providers) {
    const option = document.createElement('option');
    option.value = provider.id;
    const status = provider.configured ? 'key set' : 'no key';
    const active = provider.id === body.activeProvider ? ' \u2014 ACTIVE' : '';
    option.textContent = `${provider.label} (${status}, model: ${provider.model ?? 'invalid'})${active}`;
    select.append(option);
  }
  select.value = body.activeProvider;
}

async function testProvider() {
  const button = $('ai-test');
  button.disabled = true;
  showNotice('Testing\u2026');
  try {
    const res = await apiFetch(`/api/admin/ai-test?provider=${encodeURIComponent($('ai-provider').value)}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return showNotice(body.error || `Test failed (${res.status}).`, 'bad');
    showNotice(`Works: ${body.provider} (${body.model}) replied "${body.reply}" in ${body.latencyMs} ms.`);
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    button.disabled = false;
  }
}

$('ai-test').addEventListener('click', testProvider);
loadProviders().catch((err) => console.error(err));