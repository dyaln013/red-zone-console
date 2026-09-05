/* ============================================================================
 * HOSTED MODEL BACKEND FOR THE EXPLANATION DOCKS
 *
 * The model is given THREE tiers and told to prefer them in order: the panel's
 * own facts, then everything else the console holds (see console-context.ts),
 * then its own knowledge. Only the third is "outside", and it must be declared.
 *
 * The middle tier is the one that matters. A figure on another case's screen is
 * every bit as reproducible as one on this screen, so refusing it protected
 * nobody -- it just made the assistant less useful than the data already in the
 * same page. Worse, it pushed the model toward recall, and recall for these
 * models ends in October 2023, before the Wayanad debris flow this project is
 * built around.
 *
 * Declaring is not the same as being honest about declaring, so the app does
 * not rely on it alone -- an answer citing no panel fact is treated as
 * external whatever the flag says, and `validate()` marks figures the panel
 * does not hold. Prompt for provenance, verify it in code.
 *
 * TRANSPORT
 * ---------
 * Two paths, chosen by configuration:
 *
 *   VITE_EXPLAIN_PROXY  POST to your own endpoint, which holds the key. The
 *                       browser never sees it. Use this for anything deployed.
 *   VITE_OPENAI_API_KEY Browser calls OpenAI directly with the key compiled
 *                       into the bundle. Local development and laptop demos
 *                       only -- see .env.example.
 *
 * With neither set, `configured()` is false and the dock stays on the offline
 * matcher. That is also the fallback whenever a call fails, which matters more
 * than it sounds: this thing has to survive a hall with bad wifi.
 * ==========================================================================*/

import type { FactBundle } from './explain';
import { consoleContext } from './console-context';

const KEY = import.meta.env.VITE_OPENAI_API_KEY as string | undefined;
const PROXY = import.meta.env.VITE_EXPLAIN_PROXY as string | undefined;
const MODEL = (import.meta.env.VITE_OPENAI_MODEL as string | undefined) || 'gpt-4o-mini';

export const configured = () => Boolean(PROXY || KEY);
export const backendLabel = () => (PROXY ? 'proxy' : KEY ? MODEL : 'offline');

/* --------------------------------------------------------------- prompt --- */

const SYSTEM = [
  'You are a disaster-management assistant advising a State Disaster Management Authority officer.',
  '',
  'RULES, IN ORDER OF IMPORTANCE:',
  'You are given THREE tiers of information. Prefer them in this order and be',
  'explicit about which you used.',
  '',
  'RULES, IN ORDER OF IMPORTANCE:',
  '1. Answer from PANEL FACTS when they cover the question. Quote figures',
  '   exactly as written, including units. Cite each one in usedFacts.',
  '2. Otherwise answer from CONSOLE FACTS -- other cases, other habitations,',
  '   layer provenance. This is real data from the same system, just on a',
  '   different screen, so USE IT rather than refusing. Cite what you used in',
  '   usedConsoleFacts.',
  '3. Only if neither covers it, answer from your own knowledge and record that',
  '   in the external field. Your training data ends well before several of the',
  '   events this console covers, so prefer CONSOLE FACTS over recall whenever',
  '   both could apply, and never contradict a console figure from memory.',
  '',
  'The answer field is prose for an officer to read. It must never contain',
  'field names, flags or JSON -- the interface labels provenance from the',
  'structured fields, so just answer the question.',
  '4. Never refuse for lack of PANEL FACTS alone. Check CONSOLE FACTS first.',
  '5. Be brief and concrete. No preamble, no hedging, no restating the question.',
  /* A literal backslash-n was collapsing the whole prompt onto one line. */
].join('\n');

/** Structured output, so parsing is not a guessing game. */
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'usedFacts', 'usedConsoleFacts', 'answerable', 'external'],
  properties: {
    answer: { type: 'string' },
    usedFacts: { type: 'array', items: { type: 'string' } },
    usedConsoleFacts: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Records used from CONSOLE FACTS -- data held by this system but not '
        + 'displayed on the current panel.',
    },
    answerable: {
      type: 'boolean',
      description: 'False ONLY if the question is complete nonsense or entirely unrelated to disaster management.',
    },
    external: {
      type: 'boolean',
      description:
        'True if any part of the answer uses knowledge not present in FACTS.',
    },
  },
} as const;

function userMessage(bundle: FactBundle, question: string) {
  const facts = bundle.facts.map((f) => `- ${f.label}: ${f.value}`).join('\n');
  return [
    `PANEL: ${bundle.subject}`,
    '',
    'PANEL FACTS (currently on screen):',
    facts,
    '',
    'CONSOLE FACTS (held by this system, NOT on the current panel — an officer',
    'can navigate to any of these and read the same figure):',
    consoleContext(),
    '',
    `QUESTION: ${question}`,
  ].join('\n');
}

/* ------------------------------------------------------------------ call --- */

export interface ModelReply {
  answer: string;
  usedFacts: string[];
  /** Records drawn from elsewhere in the console. Traceable, so cited rather
   *  than treated as outside knowledge. */
  usedConsoleFacts: string[];
  answerable: boolean;
  /** The model's own declaration that it reached outside the console entirely. */
  external: boolean;
}

export async function askModel(
  bundle: FactBundle,
  question: string,
  signal?: AbortSignal,
): Promise<ModelReply> {
  const body = {
    model: MODEL,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: userMessage(bundle, question) },
    ],
    /* Low but not zero. The task is reporting, not composing. */
    temperature: 0.2,
    max_tokens: 400,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'explanation', strict: true, schema: SCHEMA },
    },
  };

  const url = PROXY || 'https://api.openai.com/v1/chat/completions';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  /* The key is attached ONLY on the direct path. When a proxy is configured
   * the browser must not hold a key at all. */
  if (!PROXY && KEY) headers.authorization = `Bearer ${KEY}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`explain backend ${res.status}: ${detail.slice(0, 200)}`);
  }

  const json = await res.json();
  const raw = json?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string') throw new Error('explain backend returned no content');

  const parsed = JSON.parse(raw) as ModelReply;
  if (typeof parsed.answer !== 'string') throw new Error('explain backend returned no answer');
  return {
    answer: parsed.answer,
    usedFacts: Array.isArray(parsed.usedFacts) ? parsed.usedFacts : [],
    usedConsoleFacts: Array.isArray(parsed.usedConsoleFacts)
      ? parsed.usedConsoleFacts
      : [],
    answerable: parsed.answerable !== false,
    /* Defaults TRUE when absent. An older backend, or a reply that dropped the
     * field, should read as "provenance unknown" and be captioned, not pass
     * silently as grounded. */
    external: parsed.external !== false,
  };
}
