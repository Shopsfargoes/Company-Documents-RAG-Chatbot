// "Create embeddings" button on the admin page. Calls /api/admin/embed
// repeatedly (16 chunks per call) until no chunks are waiting.
import { apiFetch } from './auth.js';

const $ = (id) => document.getElementById(id);

function showNotice(text, kind = 'ok') {
  const el = $('embed-notice');
  el.textContent = text;
  el.className = `notice ${kind}`;
  el.hidden = false;
}

async function runEmbed() {
  const button = $('embed');
  button.disabled = true;
  let total = 0;
  try {
    for (let round = 0; round < 500; round += 1) {
      showNotice(round === 0 ? 'Creating embeddings\u2026' : `Creating embeddings\u2026 ${total} done`);
      const res = await apiFetch('/api/admin/embed', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(body.error || `Embedding failed (${res.status}).`, 'bad');
        return;
      }
      total += body.embedded;
      if (body.remaining === 0 || body.embedded === 0) break;
    }
    showNotice(
      total === 0
        ? 'Nothing to embed: every chunk is already done.'
        : `Done. ${total} chunk(s) embedded. Documents with all chunks embedded are now searchable.`,
    );
  } catch (err) {
    console.error(err);
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    button.disabled = false;
    window.dispatchEvent(new Event('documents-changed'));
  }
}

$('embed').addEventListener('click', runEmbed);