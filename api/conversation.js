// One conversation of the signed-in user (row-level security enforces ownership).
//   GET    /api/conversation?id=UUID                 messages of a conversation
//   PATCH  /api/conversation   { id, title }         rename
//   DELETE /api/conversation?id=UUID                 delete it and its messages
import { route, HttpError } from '../lib/http.js';
import { authenticate } from '../lib/auth-middleware.js';
import { getUserClient } from '../lib/supabase.js';
import {
  ConversationError,
  deleteConversation,
  getOwnedConversation,
  isUuid,
  loadMessages,
  renameConversation,
} from '../lib/conversation-store.js';

async function withStoreErrors(work) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof ConversationError) throw new HttpError(500, err.message);
    throw err;
  }
}

function idFromQuery(request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!isUuid(id)) throw new HttpError(400, 'A valid conversation id is required');
  return id;
}

export default route({
  async GET(request) {
    const { accessToken } = await authenticate(request);
    const id = idFromQuery(request);
    return withStoreErrors(async () => {
      const client = getUserClient(accessToken);
      const conversation = await getOwnedConversation(client, id);
      if (!conversation) throw new HttpError(404, 'Conversation not found');
      return { conversation, messages: await loadMessages(client, id) };
    });
  },

  async PATCH(request) {
    const { accessToken } = await authenticate(request);
    let body;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON');
    }
    if (!isUuid(body?.id)) throw new HttpError(400, 'A valid conversation id is required');
    const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : '';
    if (title.length < 1 || title.length > 100) throw new HttpError(400, 'The title must be 1 to 100 characters');
    return withStoreErrors(async () => {
      const updated = await renameConversation(getUserClient(accessToken), body.id, title);
      if (!updated) throw new HttpError(404, 'Conversation not found');
      return { id: body.id, title };
    });
  },

  async DELETE(request) {
    const { accessToken } = await authenticate(request);
    const id = idFromQuery(request);
    return withStoreErrors(async () => {
      const deleted = await deleteConversation(getUserClient(accessToken), id);
      if (!deleted) throw new HttpError(404, 'Conversation not found');
      return { deleted: true };
    });
  },
});