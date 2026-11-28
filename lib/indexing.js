// Embeds one batch of not-yet-embedded chunks. Pure logic (dependencies are
// passed in) so it can be tested without Google or Supabase.
//
// deps:    { store, embed }
// options: { model, batchSize }
// returns: { embedded, remaining }
export async function embedPendingChunks({ store, embed }, { model, batchSize }) {
    const pending = await store.loadChunksNeedingEmbeddings(batchSize);
    if (pending.length === 0) return { embedded: 0, remaining: 0 };
  
    const vectors = await embed(pending.map((chunk) => ({ title: chunk.title, content: chunk.content })));
    if (vectors.length !== pending.length) {
      throw new Error('Embedding count does not match chunk count');
    }
  
    await store.saveEmbeddings(
      model,
      pending.map((chunk, index) => ({ id: chunk.id, embedding: vectors[index] })),
    );
    const remaining = await store.countChunksNeedingEmbeddings();
    return { embedded: pending.length, remaining };
  }