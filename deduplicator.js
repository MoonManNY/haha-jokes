const Anthropic = require('@anthropic-ai/sdk');

// Calls Claude to review a batch of potential duplicate pairs.
// pairs: array of {id, similarity, a_story, a_punchline, b_story, b_punchline}
// Returns: array of {id, verdict: 'duplicate'|'different'}
async function aiReviewDuplicates(pairs) {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('[Dedup] ANTHROPIC_API_KEY not set — skipping AI review');
    return pairs.map(p => ({ id: p.id, verdict: 'unreviewed' }));
  }

  const client = new Anthropic();

  const prompt = pairs.map(p =>
    `Pair id:${p.id} (${Math.round(p.similarity * 100)}% similar):\n` +
    `A: "${String(p.a_story).substring(0, 160)}" → "${String(p.a_punchline).substring(0, 100)}"\n` +
    `B: "${String(p.b_story).substring(0, 160)}" → "${String(p.b_punchline).substring(0, 100)}"`
  ).join('\n\n');

  const msg = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 800,
    messages: [{
      role: 'user',
      content:
        'You are reviewing joke pairs for a joke website to find duplicates.\n' +
        'For each pair decide: are these the SAME joke (just different wording/minor variation), or genuinely DIFFERENT jokes?\n' +
        'Reply ONLY with a valid JSON array — no other text:\n' +
        '[{"id":<id>,"verdict":"duplicate"},{"id":<id>,"verdict":"different"},...]\n\n' +
        prompt
    }]
  });

  const text = msg.content[0]?.text || '';
  const match = text.match(/\[[\s\S]*?\]/);
  if (!match) {
    console.warn('[Dedup] Could not parse AI response:', text.substring(0, 200));
    return pairs.map(p => ({ id: p.id, verdict: 'unreviewed' }));
  }

  try {
    return JSON.parse(match[0]);
  } catch {
    return pairs.map(p => ({ id: p.id, verdict: 'unreviewed' }));
  }
}

module.exports = { aiReviewDuplicates };
