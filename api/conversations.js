// GET /api/conversations - the signed-in user's conversations, newest first.
import { route, HttpError } from '../lib/http.js';
import { authenticate } from '../lib/auth-middleware.js';
import { getUserClient } from '../lib/supabase.js';
import { ConversationError, listConversations } from '../lib/conversation-store.js';

export default route({
  async GET(request) {
    const { accessToken } = await authenticate(request);
    try {
      return { conversations: await listConversations(getUserClient(accessToken)) };
    } catch (err) {
      if (err instanceof ConversationError) throw new HttpError(500, err.message);
      throw err;
    }
  },
});