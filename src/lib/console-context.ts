/* ============================================================================
 * WHAT THE CONSOLE KNOWS THAT THIS PANEL IS NOT SHOWING
 *
 * The explanation docks used to pass one panel's figures and nothing else, so
 * "what is going on in Wayanad?" asked from a Sundarbans panel got a refusal --
 * or worse, an answer from the model's own training data, which is where
 * inventions come from and which in any case ends in October 2023, before the
 * Wayanad debris flow this project is built around.
 *
 * But the console HOLDS that answer. Every case, every habitation in the set,
 * every ingested layer and its provenance are static records in this bundle.
 * They are simply on a different screen.
 *
 * THREE TIERS, NOT TWO
 * --------------------
 *   THIS PANEL      the figures currently rendered. Cited with no caveat.
 *   THIS CONSOLE    anything above -- a different case, a habitation the
 *                   officer has not opened, a layer's stated resolution. Fully
 *                   traceable: an officer can navigate to it and see the same
 *                   number. Usable, and labelled so they know where to look.
 *   OUTSIDE         the model's own knowledge. Still allowed, still declared,
 *                   but it is the only tier that cannot be checked against
 *                   anything in the repository.
 *
 * The distinction that matters is not "on screen versus not". It is
 * "reproducible versus not". Tier two is reproducible, so refusing it was
 * never protecting anybody -- it just made the assistant less useful than the
 * data already sitting in the same page.
 * ==========================================================================*/

import { CASES } from '../data/cases';
import { HABITATIONS } from '../data/habitations';
import { OVERLAYS, isIngested } from '../data/layers';
import { ts } from './format';

/** First sentence only. The `meaning` strings run to paragraphs. */
const gist = (s: string) => {
  const cut = s.replace(/\s+/g, ' ').trim();
  const stop = cut.search(/\.\s/);
  return (stop > 0 ? cut.slice(0, stop + 1) : cut).slice(0, 200);
};

function caseLines(): string[] {
  return CASES.map((c) => {
    const when = c.clock ? ts(c.clock) : 'live, no fixed event time';
    const stack = c.stack ? 'evacuation workspace available' : 'no terrain stack';
    return `${c.label} — ${c.region} · ${c.hazard.toLowerCase().replace('_', ' ')} · ${when} · ${c.event} · ${stack}`;
  });
}

function habitationLines(): string[] {
  /* All of them, terse. The whole point is that the set is the answer to
   * "is there anything in <district>" -- filtering it here would recreate the
   * blindness this file exists to remove. */
  return HABITATIONS.map(
    (h) =>
      `${h.name} (${h.district}, ${h.state}) · ${h.hazards.join('/')} · ` +
      `susceptibility ${h.susceptibility.score} ${h.susceptibility.band.replace('_', ' ').toLowerCase()} · ` +
      `alert ${h.current.alert} · pop ${h.population}`,
  );
}

function layerLines(): string[] {
  return OVERLAYS.map((l) => {
    const state = isIngested(l) ? l.provenance.status : 'NOT INGESTED';
    const res = l.provenance.resolution ? ` · ${l.provenance.resolution}` : '';
    return `${l.label} [${state}${res}] — ${gist(l.meaning)} Source: ${l.provenance.source}.`;
  });
}

/** Built once. It is derived from module constants and cannot change at run
 *  time, so rebuilding it per question would only cost tokens of latency. */
let cached: string | null = null;

export function consoleContext(): string {
  if (cached) return cached;
  cached = [
    'CASES THIS CONSOLE CARRIES:',
    ...caseLines().map((l) => `- ${l}`),
    '',
    'HABITATIONS IN THE ASSESSED SET:',
    ...habitationLines().map((l) => `- ${l}`),
    '',
    'DATA LAYERS AND THEIR PROVENANCE:',
    ...layerLines().map((l) => `- ${l}`),
  ].join('\n');
  return cached;
}

/** Every numeral the console context contains, so `validate` can tell a figure
 *  that is merely off-panel from one that is nowhere in the system at all. */
let cachedNumerals: Set<string> | null = null;

export function consoleNumerals(): Set<string> {
  if (cachedNumerals) return cachedNumerals;
  const out = new Set<string>();
  for (const n of consoleContext().match(/(?<![\w])-?\d[\d,]*(?:\.\d+)?/g) ?? []) {
    out.add(n.replace(/,/g, ''));
  }
  cachedNumerals = out;
  return out;
}
