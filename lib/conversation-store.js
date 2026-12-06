// Conversations and messages (Milestone 6).
//
// Who writes what:
//   * READS, rename and delete use a client signed in AS THE USER, so row-level
//     security guarantees people only ever touch their own conversations.
//   * Creating a conversation and saving messages use the backend (service role)
//     client, but only after the conversation id was verified as the user's own.
//     Browsers can never write messages, so nobody can forge assistant answers.
//
// Clients are passed in, so this file has no hidden dependencies.

export class ConversationError extends Error {
    constructor(message) {
      super(message);
      this.name = 'ConversationError';
    }
  }
  
  function fail(message, error) {
    console.error(message, error?.code ?? '', error?.message ?? '');
    throw new ConversationError(message);
  }
  
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  export const MAX_MESSAGES_PER_CONVERSATION = 200;
  export const HISTORY_MESSAGES = 6;
  const TITLE_MAX = 60;
  const SHORT_QUESTION_WORDS = 6;
  
  export function isUuid(value) {
    return typeof value === 'string' && UUID.test(value);
  }
  
  // ---- pure helpers ---------------------------------------------------------------------
  export function titleFromQuestion(question) {
    const text = String(question).replace(/\s+/g, ' ').trim();
    return text.length <= TITLE_MAX ? text : `${text.slice(0, TITLE_MAX - 3).trimEnd()}...`;
  }
  
  // A short follow-up such as "and for part-time staff?" has little meaning on its
  // own, so it is searched together with the previous question. Longer questions
  // are searched as written.
  export function buildRetrievalQuery(question, history) {
    const words = question.trim().split(/\s+/).length;
    if (words > SHORT_QUESTION_WORDS) return question;
    const previous = [...history].reverse().find((message) => message.role === 'user');
    if (!previous) return question;
    return `${previous.content.slice(0, 300)} ${question}`.slice(0, 500);
  }
  
  // ---- reads (user client) -------------------------------------------------------------
  export async function listConversations(client) {
    const { data, error } = await client
      .from('conversations')
      .select('id, title, updated_at')
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) fail('Could not load your conversations', error);
    return data.map((row) => ({ id: row.id, title: row.title, updatedAt: row.updated_at }));
  }
  
  // Returns null when the conversation does not exist OR belongs to someone else.
  export async function getOwnedConversation(client, id) {
    const { data, error } = await client
      .from('conversations')
      .select('id, title, updated_at')
      .eq('id', id)
      .maybeSingle();
    if (error) fail('Could not load the conversation', error);
    return data ? { id: data.id, title: data.title, updatedAt: data.updated_at } : null;
  }
  
  export async function countMessages(client, id) {
    const { count, error } = await client
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('conversation_id', id);
    if (error) fail('Could not load the conversation', error);
    return count ?? 0;
  }
  
  // Oldest first, [{ role, content }]
  export async function loadRecentMessages(client, id, limit = HISTORY_MESSAGES) {
    const { data, error } = await client
      .from('messages')
      .select('role, content')
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) fail('Could not load the conversation history', error);
    return data.reverse();
  }
  
  export async function loadMessages(client, id) {
    const { data, error } = await client
      .from('messages')
      .select('id, role, content, sources, ai_provider, model, created_at')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true })
      .limit(MAX_MESSAGES_PER_CONVERSATION);
    if (error) fail('Could not load the messages', error);
    return data.map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      sources: row.sources ?? [],
      provider: row.ai_provider,
      model: row.model,
      createdAt: row.created_at,
    }));
  }
  
  // Both return true if a row was changed, false if it does not exist / is not yours.
  export async function renameConversation(client, id, title) {
    const { data, error } = await client.from('conversations').update({ title }).eq('id', id).select('id');
    if (error) fail('Could not rename the conversation', error);
    return data.length > 0;
  }
  
  export async function deleteConversation(client, id) {
    const { data, error } = await client.from('conversations').delete().eq('id', id).select('id');
    if (error) fail('Could not delete the conversation', error);
    return data.length > 0;
  }
  
  // ---- writes (service-role client) ----------------------------------------------------
  export async function createConversation(admin, userId, title) {
    const { data, error } = await admin
      .from('conversations')
      .insert({ user_id: userId, title })
      .select('id, title')
      .single();
    if (error) fail('Could not create the conversation', error);
    return { id: data.id, title: data.title };
  }
  
  // Saves the question and the answer together. Explicit timestamps keep them in
  // the right order (rows inserted in one statement would otherwise share a time).
  export async function saveExchange(admin, { conversationId, question, questionAt, answer, sources, provider, model }) {
    const answeredAt = new Date(Math.max(Date.now(), questionAt.getTime() + 1));
    const { error } = await admin.from('messages').insert([
      {
        conversation_id: conversationId,
        role: 'user',
        content: question,
        created_at: questionAt.toISOString(),
      },
      {
        conversation_id: conversationId,
        role: 'assistant',
        content: answer,
        sources,
        ai_provider: provider,
        model,
        created_at: answeredAt.toISOString(),
      },
    ]);
    if (error) fail('Could not save the messages', error);
  }