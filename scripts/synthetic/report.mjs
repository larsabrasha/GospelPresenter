// The reports of a synthetic Sunday (docs/synthetic-sunday.md): one per run, and one over all runs of a call, most
// friction first. They keep what the agents did and said at each step, not their advice.

const yes = (ok) => (ok ? 'ja' : '**nej**');
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const one = (role, name, text, title) => (title ? `tooltip "${title}"` : role && name ? `${role} "${name}"` : `"${text ?? name ?? ''}"`);
const target = (a) =>
  a.where ? `${one(a.from_role, a.from_name, a.from_text, a.from_title)} ${a.where === 'above' ? 'över' : 'under'} ${one(a.to_role, a.to_name, a.to_text, a.to_title)}`
  : a.role || a.name || a.text || a.title ? one(a.role, a.name, a.text, a.title) : a.key ?? a.option ?? a.window ?? '';

/** The numbers of one run, from its log. */
function tally(log) {
  const actions = log.filter((s) => s.kind === 'action');
  return {
    actions: actions.length,
    looks: log.filter((s) => s.kind === 'look').length,
    back: actions.filter((s) => s.back).length,
    surprised: actions.filter((s) => s.surprised).length,
    failed: actions.filter((s) => s.error).length,
    end: log.find((s) => s.kind === 'report'),
  };
}

/** One run's report, in Markdown. */
export function runReport({ person, budget, run, log, check, result, seconds }) {
  const t = tally(log);
  const lines = [
    `# ${person.title}, körning ${run}`,
    '',
    `Agenten sa: ${t.end ? `${t.end.outcome === 'done' ? 'klar' : 'gav upp'}, "${t.end.where}"` : 'inget (slutade utan report)'}.${t.end?.note ? ` "${t.end.note}"` : ''}`,
    '',
    `Kontrollerat i appen${check.presentation ? `, presentationen "${check.presentation}"` : ''}:`,
    '',
    ...check.criteria.map((c) => `- ${c.what}: ${yes(c.ok)}${c.seen ? ` (raden: "${c.seen}")` : ''}`),
    '',
    `Handlingar: ${t.actions} av ${budget} (kortaste vägen ungefär ${person.shortest}); tittat ${t.looks} gånger; tillbaka ${t.back}; överraskad ${t.surprised}; misslyckade ${t.failed}.`,
    `Tid: ${Math.round(seconds / 60)} min. ${result ? `Tokens in ${result.usage?.input_tokens ?? '?'} (+ cache ${result.usage?.cache_read_input_tokens ?? '?'} lästa, ${result.usage?.cache_creation_input_tokens ?? '?'} skrivna), ut ${result.usage?.output_tokens ?? '?'}; kostnad enligt claude ${result.total_cost_usd ?? '?'} USD.` : 'Inget resultat från claude.'}`,
    '',
    '## Där det tog stopp',
    '',
  ];
  const stumbles = log.filter((s) => s.kind === 'action' && (s.surprised || s.error));
  if (stumbles.length === 0) lines.push('Inga överraskningar eller misslyckade steg.', '');
  for (const s of stumbles) {
    const n = log.filter((x) => x.kind === 'action').indexOf(s) + 1;
    lines.push(`### Steg ${n}: ${s.tool} ${target(s.args)} på ${s.path}`, '');
    lines.push(`Letade efter: ${s.args.looking_for}`, '', `Väntade sig: ${s.args.expecting}`, '');
    if (s.error) lines.push(`Gick inte: ${s.error}`, '');
    if (s.surprised) lines.push(`Det som hände i stället: ${s.surprise || '(sa inte)'}`, '', `![](${s.surpriseShot})`, '');
  }
  lines.push('## Alla steg', '', '| # | Sida | Gjorde | Letade efter | Väntade sig | Som väntat |', '| --- | --- | --- | --- | --- | --- |');
  let n = 0;
  for (const s of log.filter((x) => x.kind === 'action')) {
    lines.push(`| ${++n} | ${cell(s.path)} | ${cell(`${s.tool} ${target(s.args)}${s.args.value ? ` = "${s.args.value}"` : ''}`)}${s.error ? ' (gick inte)' : ''}${s.back ? ' (tillbaka)' : ''} | ${cell(s.args.looking_for)} | ${cell(s.args.expecting)} | ${s.surprised ? 'nej' : ''} |`);
  }
  return lines.join('\n') + '\n';
}

/** The report over all runs: each run's outcome, then the places where people stumbled, most runs first. */
export function summary(person, runs) {
  const lines = [`# ${person.title}: ${runs.length} körningar`, '', `Målet: ${person.goal()}`, ''];
  for (const r of runs) {
    const t = tally(r.log);
    const ok = r.check.criteria.filter((c) => c.ok).length;
    lines.push(`- [Körning ${r.run}](run-${r.run}/report.md): ${ok} av ${r.check.criteria.length} delar av målet; ${t.actions} handlingar, ${t.surprised} överraskningar, ${t.back} tillbaka; agenten ${t.end ? (t.end.outcome === 'done' ? 'sa klar' : 'gav upp') : 'sa inget'}.`);
  }
  // A place is the page and what the agent was after there; the same place in several runs is a finding.
  const places = new Map();
  for (const r of runs) {
    for (const s of r.log.filter((x) => x.kind === 'action' && (x.surprised || x.error))) {
      const key = `${s.path} · ${s.tool} ${target(s.args)}`;
      const place = places.get(key) ?? { key, runs: new Set(), notes: [] };
      place.runs.add(r.run);
      place.notes.push(`körning ${r.run}: letade efter "${s.args.looking_for}"; ${s.error ? `gick inte (${s.error})` : `i stället: "${s.surprise}"`}`);
      places.set(key, place);
    }
  }
  const missed = new Map();
  for (const r of runs) for (const c of r.check.criteria.filter((x) => !x.ok)) missed.set(c.what, (missed.get(c.what) ?? 0) + 1);
  lines.push('', '## Delar av målet som inte nåddes', '');
  if (missed.size === 0) lines.push('Inga.');
  for (const [what, n] of missed) lines.push(`- ${what}: ${n} av ${runs.length}`);
  lines.push('', '## Vad agenterna sa till slut', '');
  for (const r of runs) lines.push(`- Körning ${r.run}: ${tally(r.log).end?.note ?? '(inget)'}`);
  lines.push('', '## Där det tog stopp, flest körningar först', '');
  const sorted = [...places.values()].toSorted((a, b) => b.runs.size - a.runs.size);
  if (sorted.length === 0) lines.push('Ingenstans.');
  for (const p of sorted) lines.push(`- **${p.key}** (${p.runs.size} av ${runs.length}): ${p.notes.join('; ')}`);
  return lines.join('\n') + '\n';
}
