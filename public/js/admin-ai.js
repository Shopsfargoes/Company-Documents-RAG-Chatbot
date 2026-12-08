// "Answer provider" panel on the admin page: shows which providers have a key,
// tests one with a tiny prompt (no company data), and switches the provider the
// chat uses, without editing Vercel or redeploying.
import { apiFetch } from './auth.js';

const $ = (id) => document.getElementById(id);

function showNotice(text, kind = 'ok') {
  const el = $('ai-notice');
  el.textContent = text;
  el.className = `notice ${kind}`;
  el.hidden = false;
}

async function readJson(res) {
  return res.json().catch(() => ({}));
}

async function loadProviders() {
  const res = await apiFetch('/api/admin/ai-test');
  const body = await readJson(res);
  if (!res.ok) return showNotice(body.error || `Could not load providers (${res.status}).`, 'bad');

  const select = $('ai-provider');
  select.replaceChildren();
  for (const provider of body.providers) {
    const option = document.createElement('option');
    option.value = provider.id;
    const status = provider.configured ? 'key set' : 'no key';
    const active = provider.id === body.activeProvider ? ` \u2014 ACTIVE (${body.activeSource})` : '';
    option.textContent = `${provider.label} (${status}, model: ${provider.model ?? 'invalid'})${active}`;
    select.append(option);
  }
  if (body.activeProvider) select.value = body.activeProvider;
}

async function testProvider() {
  const button = $('ai-test');
  button.disabled = true;
  showNotice('Testing\u2026');
  try {
    const res = await apiFetch(`/api/admin/ai-test?provider=${encodeURIComponent($('ai-provider').value)}`);
    const body = await readJson(res);
    if (!res.ok) return showNotice(body.error || `Test failed (${res.status}).`, 'bad');
    showNotice(`Works: ${body.provider} (${body.model}) replied "${body.reply}" in ${body.latencyMs} ms.`);
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    button.disabled = false;
  }
}

async function useProvider() {
  const button = $('ai-use');
  button.disabled = true;
  try {
    const res = await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answerProvider: $('ai-provider').value }),
    });
    const body = await readJson(res);
    if (!res.ok) return showNotice(body.error || `Could not switch (${res.status}).`, 'bad');
    showNotice(`The chat now uses ${body.answerProvider}. It applies to the next question.`);
    await loadProviders();
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    button.disabled = false;
  }
}

// The button is added here so admin.html does not need to change.
const useButton = document.createElement('button');
useButton.type = 'button';
useButton.id = 'ai-use';
useButton.textContent = 'Use for chat';
$('ai-test').after(useButton);
useButton.addEventListener('click', useProvider);

const intro = $('ai-provider').closest('.row')?.previousElementSibling;
if (intro?.tagName === 'P') {
  intro.textContent =
    'Pick the provider that writes chat answers and click "Use for chat". "Test provider" sends a tiny prompt ' +
    '(no company data) to check that its key and model work. A provider needs its API key in Vercel first ' +
    '(OPENAI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY, or GEMINI_API_KEY).';
}

$('ai-test').addEventListener('click', testProvider);
loadProviders().catch((err) => console.error(err));