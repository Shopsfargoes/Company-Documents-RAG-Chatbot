import { apiFetch, requireSession } from './auth.js';

const $ = (id) => document.getElementById(id);

function showNotice(text, kind = 'ok') {
  const el = $('search-notice');
  el.textContent = text;
  el.className = `notice ${kind}`;
  el.hidden = false;
}

function resetOutput() {
  $('search-notice').hidden = true;
  $('answer-box').hidden = true;
  $('results').replaceChildren();
}

function setBusy(busy) {
  $('ask').disabled = busy;
  $('find').disabled = busy;
}

// ---- Find passages (retrieval only) -----------------------------------------------------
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

async function findPassages() {
  const query = $('query').value.trim();
  if (query.length < 2) return showNotice('Please enter a question.', 'bad');
  resetOutput();
  setBusy(true);
  try {
    const res = await apiFetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return showNotice(body.error || `Search failed (${res.status}).`, 'bad');
    if (body.results.length === 0) {
      return showNotice('No matching passages were found in the documents you can read.');
    }
    renderResults(body.results);
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    setBusy(false);
  }
}

// ---- Ask (retrieval + AI answer) -----------------------------------------------------------
function renderSources(sources) {
  const list = $('sources');
  list.replaceChildren();
  for (const source of sources) {
    const parts = [source.documentTitle];
    if (source.section) parts.push(`Section: ${source.section}`);
    if (source.page !== null) parts.push(`Page ${source.page}`);
    parts.push(`Similarity ${source.similarity.toFixed(3)}`);

    const item = document.createElement('li');
    if (source.cited) item.className = 'cited';
    item.textContent = `[${source.index}] ${parts.join(' \u00b7 ')}${source.cited ? '' : ' (not cited)'}`;
    list.append(item);
  }
}

async function ask(event) {
  event.preventDefault();
  const question = $('query').value.trim();
  if (question.length < 2) return showNotice('Please enter a question.', 'bad');
  resetOutput();
  setBusy(true);
  showNotice('Thinking\u2026');
  try {
    const res = await apiFetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return showNotice(body.error || `The assistant failed (${res.status}).`, 'bad');

    $('search-notice').hidden = true;
    $('answer').textContent = body.answer;
    $('answer-meta').textContent = body.found
      ? `Answered by ${body.provider} (${body.model}) using ${body.retrieved} passage(s).` +
        (body.citationsFound ? '' : ' The model did not mark which sources it used.')
      : 'No answer was generated because the documents do not cover this.';
    renderSources(body.sources);
    $('sources').parentElement.querySelectorAll('h2')[1].hidden = body.sources.length === 0;
    $('answer-box').hidden = false;
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    setBusy(false);
  }
}

async function main() {
  const session = await requireSession();
  if (!session) return;
  $('loading').hidden = true;
  $('panel').hidden = false;
  $('search-form').addEventListener('submit', ask);
  $('find').addEventListener('click', findPassages);
}

main().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Could not load the page. Please reload or sign in again.';
});