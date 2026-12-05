// Drafts snippet templates with Claude. Runs in the desktop main process and the extension service worker,
// so the API key never touches web pages. Uses the user's own key (Settings), stored only on their device.
import Anthropic from '@anthropic-ai/sdk';

// Drafting a snippet is a short, simple task, so the quickest model, which uses the least, is the default.
export const DEFAULT_MODEL = 'claude-haiku-5-5';

export async function draftWithClaude({ apiKey, model, system, prompt }) {
  if (!apiKey) throw new Error('Add your Anthropic API key in Settings to use AI drafting.');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  let response;
  try {
    response = await client.beta.messages.create({
      model: model || DEFAULT_MODEL,
      max_tokens: 4000, // plenty for a snippet, and a cap on what one draft can use
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError)
      throw new Error('Your Anthropic API key was not accepted. Check it in Settings.', { cause: error });
    if (error instanceof Anthropic.RateLimitError) throw new Error('Too many requests right now. Try again in a minute.', { cause: error });
    if (error instanceof Anthropic.BadRequestError) throw new Error(`The request was rejected: ${error.message}`, { cause: error });
    if (error instanceof Anthropic.APIConnectionError)
      throw new Error('Could not reach the Anthropic API. Check your connection.', { cause: error });
    if (error instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${error.status}: ${error.message}`, { cause: error });
    throw error;
  }
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to draft this template. Try describing it differently.');
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('No draft came back. Try again.');
  return text;
}
