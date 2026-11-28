import { apiFetch, requireSession } from './auth.js';

const $ = (id) => document.getElementById(id);

function showNotice(text, kind = 'ok') {
  const el = $('search-notice');
  el.textContent = text;
  el.className = `notice ${kind}`;
  el.hidden = false;
}

function renderResults(results) {
  const container = $('results');
  container.replaceChildren();
  for (const result of results) {
    const parts = [result.documentTitle];
    if (result.section) parts.push(`Section: ${result.section}`);
    if (result.page !== null) parts.push(`Page ${result.page}`);
    parts.push(`Similarity ${result.similarity.toFixed(3)}`);

    const article = document.createElement('article');
    article.className = 'chunk';
    const caption = document.createElement('div');
    caption.className = 'muted';
    caption.textContent = parts.join(' \u00b7 ');
    const text = document.createElement('pre');
    text.textContent = result.content;
    article.append(caption, text);
    container.append(article);
  }
}

async function search(event) {
  event.preventDefault();
  const button = $('search-form').querySelector('button[type="submit"]');
  button.disabled = true;
  $('search-notice').hidden = true;
  $('results').replaceChildren();
  try {
    const res = await apiFetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: $('query').value }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(body.error || `Search failed (${res.status}).`, 'bad');
      return;
    }
    if (body.results.length === 0) {
      showNotice('No matching passages were found in the documents you can read.');
      return;
    }
    renderResults(body.results);
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    button.disabled = false;
  }
}

async function main() {
  const session = await requireSession();
  if (!session) return;
  $('loading').hidden = true;
  $('panel').hidden = false;
  $('search-form').addEventListener('submit', search);
}

main().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Could not load the page. Please reload or sign in again.';
});