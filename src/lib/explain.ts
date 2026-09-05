/* ============================================================================
 * EXPLANATION ENGINE
 *
 * This file is the seam. Everything above it -- the dock, the transcript, the
 * pending and error states -- is written against `ask()` and knows nothing
 * about where an answer comes from.
 *
 * Three sources, tried in order: a hosted model when one is configured (see
 * explain-model.ts), then a table of authored answers, then the fact bundle
 * itself. Any of them can fail or decline and the next one runs, so the docks
 * keep working with no key and no network -- just with blunter answers.
 *
 * THE CONTRACT: LABEL, DO NOT BLOCK
 * ---------------------------------
 * An officer defending a relocation decision needs to know WHICH figures they
 * can point at an overlay for and which they cannot. So the panel does not
 * pass a question; it passes a QUESTION PLUS THE FACTS IT IS CURRENTLY
 * DISPLAYING, and every answer is checked back against those facts. Anything
 * the panel does not hold is marked, and shown.
 *
 * It used to be withheld. That was tested against sixteen leading questions on
 * a live model and it failed in both directions:
 *
 *   MISSED, because 0-10 and 100 are exempt as "benign" -- "Amphan displaced
 *   approximately 1 million people", "tidal range 2 to 4 metres", "1 hectare
 *   per family under Indian resettlement policy". Round numbers are exactly
 *   how a model states an invented domain figure, and every one sailed
 *   through.
 *
 *   BLOCKED CORRECT ANSWERS -- a reply refuting the officer's own premise
 *   ("it cannot shelter 5,000 people") was suppressed for containing 5,000;
 *   years were flagged as claims; and "1-in-100" yielded a phantom -100 from
 *   the numeral regex itself.
 *
 * A gate that lets the dangerous class through while suppressing good answers
 * is worse than no gate. Labelling keeps the property that matters -- the
 * officer can always see what is traceable -- and it makes outside knowledge
 * usable rather than merely forbidden, because it arrives marked.
 *
 * Two signals, and the weaker one is the numbers. The stronger is that the
 * model cited no panel fact at all, or declared the answer external itself.
 * ==========================================================================*/

import type { ExplainScope } from '../data/schema';
import { explain as lookup } from '../data/explanations';
import { askModel, configured } from './explain-model';
import { consoleNumerals } from './console-context';

/* ------------------------------------------------------------- bundle --- */

export interface Fact {
  /** Stable key, used as the citation handle. */
  key: string;
  /** How the figure is labelled on screen. Matched against the question. */
  label: string;
  /** Rendered exactly as the panel renders it. */
  value: string;
  /** Extra words that should match this fact but are not in the label. */
  aka?: string[];
}

/** Everything the calling panel currently has on screen, and nothing else. */
export interface FactBundle {
  scope: ExplainScope;
  /** What the panel is about, e.g. "Chooralmala — short-term tier". */
  subject: string;
  facts: Fact[];
}

/* ------------------------------------------------------------ answers --- */

export type TurnState = 'pending' | 'answered' | 'ungrounded' | 'failed';

export interface Turn {
  id: number;
  question: string;
  state: TurnState;
  text: string;
  /** Fact keys the answer drew on, for the "drawn from" line. */
  sources: string[];
  /** Figures the answer named that the bundle does not contain. Shown as a
   *  caveat beside the answer, not a reason to withhold it. */
  offending?: string[];
  /** The answer used records the console holds but this panel does not show.
   *  Traceable, so this is a pointer, not a warning. */
  fromConsole?: string[];
  /** The answer drew on knowledge outside the CONSOLE -- the model said so, or
   *  it cited nothing from either tier. The stronger of the two signals: it
   *  catches figures written in words, which `validate` cannot. */
  external?: boolean;
}

/* ---------------------------------------------------------- validation --- */

/** Numerals that carry no claim on their own and should not be flagged. */
const BENIGN = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '100']);

/** A year is a date, not a measurement about this panel. */
const YEAR = /^(?:19|20)\d{2}$/;

/* The leading `-` is only taken when it is not preceded by a word character,
 * so "1-in-100" no longer yields a phantom -100 while a genuine "-4.3 m/yr"
 * still parses. Decimals must have digits after the point, which drops the old
 * trailing-dot workaround. */
const numerals = (s: string) =>
  (s.match(/(?<![\w])-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''));

/**
 * Figures an answer states that this panel does not display.
 *
 * NOT a gate. The caller marks the answer with whatever comes back rather than
 * withholding it -- see the header for the sixteen-question test that settled
 * that. It cannot check an answer is *right*, and it cannot catch a quantity
 * written in words ("about a million"), so it is one signal of two and the
 * weaker one.
 *
 * `question` is passed so a number the OFFICER supplied is not reported back
 * to them as an invention: refuting "can it shelter 5,000?" necessarily
 * repeats 5,000.
 */
export function validate(text: string, bundle: FactBundle, question = ''): string[] {
  const known = new Set<string>();
  for (const f of bundle.facts) for (const n of numerals(f.value)) known.add(n);
  for (const n of numerals(question)) known.add(n);
  /* Anything the console holds anywhere counts as known. A figure from another
   * case is off-PANEL, which the caveat says separately -- it is not an
   * unverifiable number, and reporting it as one would cry wolf on the very
   * data this system exists to make traceable. */
  const inConsole = consoleNumerals();
  return numerals(text).filter(
    (n) => !known.has(n) && !inConsole.has(n) && !BENIGN.has(n) && !YEAR.test(n),
  );
}

/* ---------------------------------------------------------------- ask --- */

/** Facts whose label or aliases share a meaningful word with the question. */
function relevant(question: string, bundle: FactBundle): Fact[] {
  const words = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);
  if (!words.length) return [];
  return bundle.facts.filter((f) => {
    const hay = `${f.label} ${(f.aka ?? []).join(' ')}`.toLowerCase();
    return words.some((w) => hay.includes(w));
  });
}

/**
 * Answer a question about a panel.
 *
 * Async and artificially delayed on purpose: the pending state has to be a
 * real state that the interface is built around, not something bolted on the
 * day the network call arrives.
 */
export async function ask(
  bundle: FactBundle,
  question: string,
  signal?: AbortSignal,
): Promise<Omit<Turn, 'id' | 'question'>> {
  /* 0. The hosted model, when one is configured.
   *
   *    Its answer is marked, not gated. A model will reach outside the bundle
   *    -- it is now told it may, provided it declares it -- so the job here is
   *    to make that visible rather than to pretend it did not happen. An
   *    officer reading the caveat knows which figures they can trace.
   *
   *    Any failure falls through to the offline paths below rather than
   *    surfacing an error. A venue with bad wifi should degrade to slightly
   *    blunter answers, not to a dead panel. */
  if (configured()) {
    try {
      const reply = await askModel(bundle, question, signal);
      if (reply.answerable && reply.answer.trim()) {
        const bad = validate(reply.answer, bundle, question);
        const fromConsole = reply.usedConsoleFacts;
        /* External only when it cited NEITHER tier, or said so itself. Citing
         * another case is not reaching outside the console. */
        const external =
          reply.external === true ||
          (reply.usedFacts.length === 0 && fromConsole.length === 0);
        return {
          state: bad.length || external || fromConsole.length ? 'ungrounded' : 'answered',
          text: reply.answer.trim(),
          sources: reply.usedFacts,
          fromConsole: fromConsole.length ? fromConsole : undefined,
          offending: bad.length ? bad : undefined,
          external: external || undefined,
        };
      }
      /* The model said the facts cannot answer it. That is a real answer, but
       * the authored table may still have something, so keep going. */
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') throw err;
      console.warn('[explain] model backend unavailable, using offline answers:', err);
    }
  } else {
    /* Keeps the pending state honest offline: without it the reply lands in
     * the same frame as the question and the transcript looks pre-baked. */
    await new Promise((r) => setTimeout(r, 420));
  }
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');

  /* 1. Authored answers first. Hand-written for the questions an officer
   *    actually asks, and richer than anything assembled from labels.
   *
   *    NOT put through the validator, deliberately. These strings are source
   *    code: they are reviewed at commit, and they legitimately cite published
   *    constants the live bundle has no reason to carry -- the 1:50,000 sheet
   *    scale, a statutory distance, the Sphere floor. Validating them flagged
   *    a correct answer as ungrounded purely because "1:50,000" is not a
   *    number the panel displays. The validator exists to gate text NOBODY
   *    reviewed, which is exactly what a hosted model will produce. */
  const authored = lookup(bundle.scope, question);
  if (!('miss' in authored)) {
    return { state: 'answered', text: authored.text, sources: authored.sources };
  }

  /* 2. Otherwise read the question against what the panel is displaying and
   *    report those figures back verbatim. Assembling the answer FROM the
   *    bundle rather than from prose means the wireframe already obeys the
   *    contract the model will have to obey. */
  const hits = relevant(question, bundle);
  if (hits.length) {
    const list = hits.map((f) => `${f.label} is ${f.value}`).join('; ');
    const text = `On ${bundle.subject}, the panel currently shows: ${list}.`;
    /* Generated text goes through the gate. Trivially clean today, because it
     * is assembled from the bundle -- but this is the path a model's answer
     * will take, and it should already be closed before the model arrives. */
    const bad = validate(text, bundle, question);
    return {
      state: bad.length ? 'ungrounded' : 'answered',
      text,
      sources: hits.map((f) => f.label),
      offending: bad.length ? bad : undefined,
    };
  }

  /* 3. Say so. A miss is a correct answer -- the alternative is reaching for
   *    general knowledge, which is the one thing this surface must never do. */
  return {
    state: 'answered',
    text:
      `Nothing on this panel answers that. This scope covers ${bundle.subject}, ` +
      `and can only report figures it is displaying: ` +
      `${bundle.facts.slice(0, 6).map((f) => f.label.toLowerCase()).join(', ')}. ` +
      `Ask about one of those, or open the panel that carries the figure.`,
    sources: [],
  };
}
