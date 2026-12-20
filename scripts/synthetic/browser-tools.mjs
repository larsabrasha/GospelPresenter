// The browser an agent of a synthetic Sunday uses (docs/synthetic-sunday.md), served to `claude -p` as an MCP server
// over HTTP on 127.0.0.1. The runner owns the browser, so it can check the app's state after the agent is done.
// Every action asks the agent what it looks for and what it expects, and whether its last action did what it
// expected: the report is built from those answers, not from the agent's opinion.
import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Longest accessibility tree sent back, in characters: the song library alone can be long. */
const TREE_LIMIT = 15_000;
/** Names of controls that undo a step: clicking one counts as going back. */
const BACK = /^(tillbaka|stäng|avbryt|back|close|cancel)\b/i;

const thinking = {
  looking_for: { type: 'string', description: 'What you are trying to find or do now, in your own words, in the language of the person you play.' },
  expecting: { type: 'string', description: 'What you think will happen when you do this, in the language of the person you play.' },
  last_step_as_expected: { type: 'boolean', description: 'Did your previous action do what you expected? Leave out on your first action.' },
  surprise: { type: 'string', description: 'If your previous action did not do what you expected: what happened instead, in the language of the person you play.' },
};
const target = {
  role: { type: 'string', description: 'The element\'s role as the tree shows it: button, link, textbox, menuitem, checkbox, switch, tab, combobox, option…' },
  name: { type: 'string', description: 'The element\'s name as the tree shows it.' },
  text: { type: 'string', description: 'Instead of role and name: the visible text of the element.' },
  title: { type: 'string', description: 'Instead of role and name: the tooltip of an element look lists under "Only a tooltip".' },
  nth: { type: 'number', description: 'When several elements match, which one (0 is the first).' },
};
const act = (props, required) => ({ type: 'object', properties: { ...props, ...thinking }, required: [...required, 'looking_for', 'expecting'] });

const TOOLS = [
  { name: 'look', description: 'Look at the screen: the page as an accessibility tree, a screenshot, and the open windows.', inputSchema: { type: 'object', properties: {} } },
  { name: 'click', description: 'Click an element, found by role and name (or by its visible text).', inputSchema: act(target, []) },
  { name: 'fill', description: 'Type text into a field, replacing what it holds.', inputSchema: act({ ...target, value: { type: 'string' } }, ['value']) },
  { name: 'press', description: 'Press a key or a combination, e.g. Enter, Escape, Tab, ArrowDown, Control+A.', inputSchema: act({ key: { type: 'string' } }, ['key']) },
  { name: 'choose', description: 'Choose an option in a select box (role combobox).', inputSchema: act({ ...target, option: { type: 'string' } }, ['option']) },
  {
    name: 'drag',
    description: 'Press on an element and drag it, as a finger or the mouse does, to just above or below another element; then let go.',
    inputSchema: act(
      {
        from_role: target.role, from_name: target.name, from_text: target.text, from_title: target.title,
        to_role: target.role, to_name: target.name, to_text: target.text, to_title: target.title,
        where: { type: 'string', enum: ['above', 'below'] },
      },
      ['where'],
    ),
  },
  { name: 'switch_window', description: 'Go to another open window, by its number from look.', inputSchema: act({ window: { type: 'number' } }, ['window']) },
  {
    name: 'report',
    description: 'Call once at the end: whether you reached the goal or gave up, and where you are.',
    inputSchema: {
      type: 'object',
      properties: {
        outcome: { type: 'string', enum: ['done', 'gave_up'] },
        where: { type: 'string', description: 'Where you are in the app now, in your words, in the language of the person you play.' },
        note: { type: 'string', description: 'What you would tell a colleague about how it went, in the language of the person you play.' },
      },
      required: ['outcome', 'where'],
    },
  },
];

/**
 * Starts the MCP server over `context`'s pages. `log` collects every step; `budget` is the most actions allowed.
 * `watch`, when given, reads what the person's actions led to (an output window's picture, say) after each action,
 * kept on the step as `seen` for the check. Returns its URL and a close function.
 */
export async function serveBrowser({ context, dir, budget, log, watch }) {
  let current = context.pages()[0];
  let actions = 0;
  let shot = 0;

  const path = () => {
    try {
      return new URL(current.url()).pathname;
    } catch {
      return current.url();
    }
  };

  async function tree() {
    let text = await current.locator('body').ariaSnapshot({ timeout: 5_000 }).catch((e) => `(the tree could not be read: ${e.message})`);
    if (text.length > TREE_LIMIT) text = `${text.slice(0, TREE_LIMIT)}\n… (cut: the page is longer)`;
    // What a sighted person sees and the tree leaves out: an element with no role, named only by its tooltip (the ≡
    // a finger drags a row by is one). Listed apart, so a finding about the tree stays a finding.
    const tips = await current.locator('[title]:visible').evaluateAll((all) =>
      all.filter((e) => !e.getAttribute('role') && !['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'svg'].includes(e.tagName)).map((e) => e.getAttribute('title')),
    ).catch(() => []);
    return tips.length ? `${text}\n\nOnly a tooltip, not in the tree (drawn on the screen; target with title):\n${tips.map((t) => `- "${t}"`).join('\n')}` : text;
  }

  async function screenshot(name) {
    const file = `${String(++shot).padStart(3, '0')}-${name}.jpg`;
    const buffer = await current.screenshot({ type: 'jpeg', quality: 60 });
    await writeFile(join(dir, file), buffer);
    return { file, data: buffer.toString('base64') };
  }

  function windows() {
    return context.pages().map((p, i) => `${i}: ${p === current ? '(this one) ' : ''}${p.url().startsWith('about:') ? 'empty' : new URL(p.url()).pathname}`).join('\n');
  }

  /** The element an action means; throws with a message the agent can act on. */
  async function locate({ role, name, text, title, nth }) {
    let found;
    if (title) {
      found = current.getByTitle(title, { exact: true });
    } else if (role && name) {
      found = current.getByRole(role, { name, exact: true });
      if ((await found.count()) === 0) found = current.getByRole(role, { name });
    } else if (text || name) {
      // A name without its role is taken as the text the element shows.
      found = current.getByText(text ?? name, { exact: true });
      if ((await found.count()) === 0) found = current.getByText(text ?? name);
    } else {
      throw new Error('Give role and name, or text.');
    }
    const count = await found.count();
    if (count === 0) throw new Error(`Nothing on the page is ${title ? `the tooltip "${title}"` : role && name ? `a ${role} named "${name}"` : `the text "${text ?? name}"`}. Look again.`);
    if (count > 1 && nth === undefined) throw new Error(`${count} elements match; say which with nth (0 is the first).`);
    return found.nth(nth ?? 0);
  }

  async function settle() {
    // A page that answers a click by opening, closing or loading: give it a moment, as a person's eye does.
    await current.waitForLoadState('domcontentloaded').catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    const pages = context.pages();
    if (!pages.includes(current)) current = pages[pages.length - 1];
  }

  async function run(name, args) {
    if (name === 'look') {
      const image = await screenshot('look');
      log.push({ kind: 'look', path: path(), at: Date.now(), screenshot: image.file });
      return [{ type: 'text', text: `Windows:\n${windows()}\n\nThis window (${path()}):\n${await tree()}` }, { type: 'image', data: image.data, mimeType: 'image/jpeg' }];
    }
    if (name === 'report') {
      log.push({ kind: 'report', path: path(), at: Date.now(), ...args, screenshot: (await screenshot('end')).file });
      return [{ type: 'text', text: 'Noted. Stop here.' }];
    }
    if (actions >= budget) return [{ type: 'text', text: 'You have used all your actions. Call report now and stop.' }];
    actions++;
    const step = { kind: 'action', tool: name, args, path: path(), at: Date.now(), back: false };
    log.push(step);
    if (args.last_step_as_expected === false) {
      // Mark the step before as the surprise, with a picture of what the agent sees instead.
      const before = log.toReversed().find((s) => s.kind === 'action' && s !== step);
      if (before) Object.assign(before, { surprised: true, surprise: args.surprise ?? '', surpriseShot: (await screenshot('surprise')).file });
    }
    try {
      if (name === 'click') {
        await (await locate(args)).click({ timeout: 5_000 });
        step.back = BACK.test(args.name ?? args.text ?? '');
      } else if (name === 'fill') {
        await (await locate(args)).fill(args.value, { timeout: 5_000 });
      } else if (name === 'press') {
        await current.keyboard.press(args.key);
        step.back = args.key === 'Escape';
      } else if (name === 'choose') {
        await (await locate({ role: 'combobox', ...args })).selectOption({ label: args.option }, { timeout: 5_000 });
      } else if (name === 'drag') {
        // As the e2e tests drag (apps/desktop/e2e/flows.ts, dragTo): down, a dozen small moves, up.
        const from = await locate({ role: args.from_role, name: args.from_name, text: args.from_text, title: args.from_title });
        const to = await locate({ role: args.to_role, name: args.to_name, text: args.to_text, title: args.to_title });
        await from.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        const a = await from.boundingBox();
        const b = await to.boundingBox();
        if (!a || !b) throw new Error('One of the two is not on the screen.');
        const x = a.x + a.width / 2;
        await current.mouse.move(x, a.y + a.height / 2);
        await current.mouse.down();
        await current.mouse.move(x, args.where === 'above' ? b.y + 2 : b.y + b.height - 2, { steps: 12 });
        await current.mouse.up();
      } else if (name === 'switch_window') {
        const page = context.pages()[args.window];
        if (!page) throw new Error(`There is no window ${args.window}.`);
        current = page;
        await current.bringToFront();
      }
    } catch (e) {
      step.error = e.message.split('\n')[0];
      return [{ type: 'text', text: `That did not work: ${step.error}` }];
    }
    await settle();
    if (watch) step.seen = await watch(context).catch((e) => ({ error: e.message.split('\n')[0] }));
    return [{ type: 'text', text: `Done. Windows:\n${windows()}\n\nThis window (${path()}):\n${await tree()}` }];
  }

  /** One JSON-RPC message; null for a notification. */
  async function answer(message) {
    const { id, method, params } = message;
    if (id === undefined) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    if (method === 'initialize') return ok({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'gp-synthetic', version: '1' } });
    if (method === 'tools/list') return ok({ tools: TOOLS });
    if (method === 'ping') return ok({});
    if (method === 'tools/call') {
      try {
        return ok({ content: await run(params.name, params.arguments ?? {}) });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
      }
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `No method ${method}` } };
  }

  const server = createServer((req, res) => {
    if (req.method !== 'POST') return void res.writeHead(405).end();
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', async () => {
      const message = JSON.parse(body);
      const answers = (await Promise.all((Array.isArray(message) ? message : [message]).map(answer))).filter(Boolean);
      if (answers.length === 0) return void res.writeHead(202).end();
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Array.isArray(message) ? answers : answers[0]));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/mcp`, close: () => new Promise((resolve) => server.close(resolve)), actions: () => actions };
}
