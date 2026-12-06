import { apiFetch, requireSession, signOut, redirectToLogin } from './auth.js';

const $ = (id) => document.getElementById(id);

let conversationId = null;
let busy = false;

// ---- small helpers ---------------------------------------------------------------------
function showNotice(text, kind = 'ok') {
  const el = $('chat-notice');
  el.textContent = text;
  el.className = `notice chat-notice ${kind}`;
  el.hidden = false;
}

function clearNotice() {
  $('chat-notice').hidden = true;
}

async function readJson(res) {
  return res.json().catch(() => ({}));
}

function scrollToBottom() {
  const box = $('messages');
  box.scrollTop = box.scrollHeight;
}

function setUrl(id) {
  window.history.replaceState(null, '', id ? `/?c=${encodeURIComponent(id)}` : '/');
}

function closeSidebar() {
  $('sidebar').classList.remove('open');
}

// ---- messages -------------------------------------------------------------------------
function sourcesElement(sources) {
  if (!sources || sources.length === 0) return null;
  const cited = sources.filter((source) => source.cited);
  const shown = cited.length > 0 ? cited : sources;

  const wrapper = document.createElement('div');
  wrapper.className = 'message-sources';
  const label = document.createElement('div');
  label.className = 'muted';
  label.textContent = cited.length > 0 ? 'Sources' : 'Related passages (the answer did not mark which it used)';
  const list = document.createElement('ul');
  for (const source of shown) {
    const parts = [source.documentTitle];
    if (source.section) parts.push(source.section);
    if (source.page !== null && source.page !== undefined) parts.push(`page ${source.page}`);
    const item = document.createElement('li');
    item.textContent = `[${source.index}] ${parts.join(' \u00b7 ')}`;
    list.append(item);
  }
  wrapper.append(label, list);
  return wrapper;
}

function addMessage({ role, content, sources, provider, model }) {
  const bubble = document.createElement('div');
  bubble.className = `message ${role}`;
  const text = document.createElement('div');
  text.textContent = content;
  bubble.append(text);

  if (role === 'assistant') {
    const sourcesBox = sourcesElement(sources);
    if (sourcesBox) bubble.append(sourcesBox);
    if (provider) {
      const meta = document.createElement('div');
      meta.className = 'message-meta muted';
      meta.textContent = model ? `${provider} \u00b7 ${model}` : provider;
      bubble.append(meta);
    }
  }
  $('messages').append(bubble);
  scrollToBottom();
  return bubble;
}

function renderEmptyState() {
  const box = $('messages');
  box.replaceChildren();
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.textContent = 'Ask a question about your company documents. Answers use only the documents you are allowed to read, and show their sources.';
  box.append(empty);
}

function renderMessages(messages) {
  const box = $('messages');
  box.replaceChildren();
  if (messages.length === 0) return renderEmptyState();
  for (const message of messages) addMessage(message);
}

// ---- conversations ----------------------------------------------------------------------
function renderConversationList(conversations) {
  const list = $('conversation-list');
  list.replaceChildren();
  for (const conversation of conversations) {
    const item = document.createElement('li');
    if (conversation.id === conversationId) item.className = 'active';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'open';
    open.textContent = conversation.title;
    open.title = conversation.title;
    open.addEventListener('click', () => openConversation(conversation.id));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete';
    remove.textContent = '\u00d7';
    remove.setAttribute('aria-label', `Delete conversation: ${conversation.title}`);
    remove.addEventListener('click', () => deleteConversation(conversation));

    item.append(open, remove);
    list.append(item);
  }
}

async function loadConversations() {
  const res = await apiFetch('/api/conversations');
  const body = await readJson(res);
  if (!res.ok) return showNotice(body.error || 'Could not load your conversations.', 'bad');
  renderConversationList(body.conversations);
}

async function openConversation(id) {
  if (busy) return;
  clearNotice();
  closeSidebar();
  const res = await apiFetch(`/api/conversation?id=${encodeURIComponent(id)}`);
  const body = await readJson(res);
  if (!res.ok) {
    newChat();
    return showNotice(body.error || 'Could not open that conversation.', 'bad');
  }
  conversationId = id;
  $('chat-title').textContent = body.conversation.title;
  setUrl(id);
  renderMessages(body.messages);
  await loadConversations();
}

function newChat() {
  if (busy) return;
  conversationId = null;
  $('chat-title').textContent = 'New chat';
  setUrl(null);
  clearNotice();
  closeSidebar();
  renderEmptyState();
  loadConversations().catch(() => {});
  $('question').focus();
}

async function deleteConversation(conversation) {
  if (busy) return;
  if (!window.confirm(`Delete "${conversation.title}" and all its messages?`)) return;
  const res = await apiFetch(`/api/conversation?id=${encodeURIComponent(conversation.id)}`, { method: 'DELETE' });
  if (!res.ok) {
    const body = await readJson(res);
    return showNotice(body.error || 'Could not delete the conversation.', 'bad');
  }
  if (conversation.id === conversationId) newChat();
  else await loadConversations();
}

// ---- sending ----------------------------------------------------------------------------
async function send(question) {
  busy = true;
  $('send').disabled = true;
  clearNotice();
  const empty = document.querySelector('#messages .empty-state');
  if (empty) empty.remove();

  const userBubble = addMessage({ role: 'user', content: question });
  const pending = document.createElement('div');
  pending.className = 'message assistant pending';
  pending.textContent = 'Thinking\u2026';
  $('messages').append(pending);
  scrollToBottom();

  try {
    const res = await apiFetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, conversationId }),
    });
    const body = await readJson(res);
    pending.remove();

    if (!res.ok) {
      userBubble.remove();
      $('question').value = question; // give the text back so nothing is lost
      showNotice(body.error || `The assistant failed (${res.status}).`, 'bad');
      return;
    }

    addMessage({
      role: 'assistant',
      content: body.answer,
      sources: body.sources,
      provider: body.found ? body.provider : null,
      model: body.found ? body.model : null,
    });
    if (!body.saved) {
      showNotice('This answer could not be saved to your history.', 'bad');
    } else if (body.conversationId && body.conversationId !== conversationId) {
      conversationId = body.conversationId;
      setUrl(conversationId);
      if (body.title) $('chat-title').textContent = body.title;
    }
    await loadConversations();
  } catch (err) {
    console.error(err);
    pending.remove();
    userBubble.remove();
    $('question').value = question;
    showNotice('Something went wrong. Please try again.', 'bad');
  } finally {
    busy = false;
    $('send').disabled = false;
    $('question').focus();
  }
}

function onSubmit(event) {
  event.preventDefault();
  if (busy) return;
  const question = $('question').value.trim();
  if (question.length < 2) return showNotice('Please enter a question.', 'bad');
  $('question').value = '';
  send(question);
}

// ---- start --------------------------------------------------------------------------------
async function main() {
  const session = await requireSession();
  if (!session) return;

  const meRes = await apiFetch('/api/auth/me');
  const me = await readJson(meRes);
  if (!meRes.ok) throw new Error(`/api/auth/me returned ${meRes.status}`);
  $('whoami').textContent = `${me.fullName || me.email} (${me.role})`;
  if (me.role === 'admin') $('admin-link').hidden = false;

  $('loading').hidden = true;
  $('app').hidden = false;

  $('chat-form').addEventListener('submit', onSubmit);
  $('question').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) onSubmit(event);
  });
  $('new-chat').addEventListener('click', newChat);
  $('toggle-sidebar').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('logout').addEventListener('click', async () => {
    await signOut().catch(() => {});
    redirectToLogin();
  });

  const wanted = new URLSearchParams(window.location.search).get('c');
  if (wanted) await openConversation(wanted);
  else newChat();
  $('question').focus();
}

main().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Could not load the page. Please reload or sign in again.';
});