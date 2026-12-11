import crypto from 'crypto';
import type { Page } from 'playwright';
import { db } from './db.ts';
import {
  getAgentDemoCredentials,
  inspectPage,
  openScratchContext,
  setAgentDemoCredentials,
  tryAutoLogin,
  type DemoCredentials,
} from './browser.ts';
import { completeJson, isLanguageModelAvailable } from './gemini.ts';
import { isAllowedHost, validateProductUrlAsync } from './validate.ts';

export type ScrapeLevel = 'quick' | 'standard' | 'deep';

const PAYMENT = /checkout|payment|\bpay\b|credit card|card number|billing|\bcvv\b/i;
const ADD_TO_CART = /add to (cart|bag|basket)/i;
const ADD_NAMED = /^add\s+\S+\s+\S+/i;
const SKIP_CLICK = /sign out|log out|logout|reset|delete|remove|checkout|payment|\bpay\b/i;
const PREFER_CLICK = /storefront|catalog|inspect|product|shop|hoodie|shoe|earbud|watch|cart|bag/i;

function rankUrl(url: string) {
  if (/[?&]product=/i.test(url)) return 5;
  if (/tab=cart|\/cart|\/bag/i.test(url)) return 4;
  if (/product|hoodie|inspect|item|catalog/i.test(url)) return 3;
  if (/cart|bag/i.test(url)) return 2;
  if (/admin|login|account|checkout|pay/i.test(url)) return 0;
  return 1;
}

const LIMITS: Record<ScrapeLevel, { maxPages: number; maxClicks: number; login: boolean }> = {
  quick: { maxPages: 8, maxClicks: 0, login: false },
  standard: { maxPages: 15, maxClicks: 12, login: true },
  deep: { maxPages: 25, maxClicks: 40, login: true },
};

const running = new Set<string>();

export function saveDemoCredentials(agentId: string, creds?: Partial<DemoCredentials> | null) {
  if (!creds?.username?.trim() || !creds.password) return;
  const loginUrl = creds.loginUrl?.trim() || null;
  const username = creds.username.trim();
  db().prepare('DELETE FROM demo_credentials WHERE agent_id = ?').run(agentId);
  db()
    .prepare('INSERT INTO demo_credentials (agent_id, login_url, username, password) VALUES (?, ?, ?, ?)')
    .run(agentId, loginUrl, username, creds.password);
  setAgentDemoCredentials(agentId, { loginUrl: loginUrl || undefined, username, password: creds.password });
}

function setProgress(agentId: string, note: string) {
  db().prepare("UPDATE agents SET progress = ?, updated_at = datetime('now') WHERE id = ?").run(note, agentId);
}

const CHROME_CONTROL = /^(shopease|catalog view|cart|admin login|sign in|sign out|home|menu|back)$/i;

function purposeFrom(url: string, title: string, headings: string[], controls: string[]) {
  const name = headings[0] || title || 'This page';
  if (/tab=cart|\/cart/i.test(url) || /shopping cart/i.test(name)) {
    return 'The cart lists the items that have been added.';
  }
  if (/[?&]product=/i.test(url)) {
    return `${name} is a product. It can be inspected and added to the cart.`;
  }
  if (/\/admin/i.test(url)) {
    return 'The admin area is where the store owner manages orders and products.';
  }
  const actions = controls.filter((c) => c && !PAYMENT.test(c) && !CHROME_CONTROL.test(c.trim())).slice(0, 2);
  if (actions.length) return `${name}. You can ${actions.join(' or ')} here.`;
  return name;
}

function isPaymentControl(label: string) {
  return PAYMENT.test(label);
}

async function enrichPurposes(
  pages: { url: string; title: string; purpose: string; controls: string[] }[]
) {
  if (!isLanguageModelAvailable() || pages.length === 0) return pages;
  const brief = pages
    .map((p) => `- ${p.url} | ${p.title} | controls: ${p.controls.slice(0, 6).join(', ') || 'none'}`)
    .join('\n');
  try {
    const res = await completeJson(
      `You write product-demo notes. For each page, return JSON {"pages":[{"url":"...","purpose":"one or two sentences about what a customer can do on that page"}]}.\nDo not list the site menu, logo, or buttons such as Cart and Catalog. Do not copy raw screen text.\n\n${brief}`
    );
    const list = Array.isArray(res?.pages) ? res.pages : Array.isArray(res) ? res : [];
    const byUrl = new Map<string, string>();
    for (const item of list) {
      if (item && typeof item.url === 'string' && typeof item.purpose === 'string' && item.purpose.trim()) {
        byUrl.set(item.url.split('#')[0], item.purpose.trim());
      }
    }
    return pages.map((p) => ({ ...p, purpose: byUrl.get(p.url.split('#')[0]) || p.purpose }));
  } catch {
    return pages;
  }
}

export function startProductExploration(
  agentId: string,
  sourceId: string,
  url: string,
  level: ScrapeLevel,
  demoCredentials?: Partial<DemoCredentials> | null
) {
  if (demoCredentials) saveDemoCredentials(agentId, demoCredentials);
  if (running.has(agentId)) return;
  running.add(agentId);
  void exploreProduct(agentId, sourceId, url, level)
    .catch((err) => {
      const message = err?.message ?? 'Explore failed';
      try {
        db().prepare('UPDATE knowledge_sources SET status = ?, text = ? WHERE id = ?').run('failed', message, sourceId);
        db().prepare("UPDATE agents SET status = ?, progress = ?, updated_at = datetime('now') WHERE id = ?").run('failed', message, agentId);
      } catch {
        // ignore
      }
    })
    .finally(() => {
      running.delete(agentId);
    });
}

async function exploreProduct(agentId: string, sourceId: string, url: string, level: ScrapeLevel) {
  const limits = LIMITS[level] ?? LIMITS.quick;
  const check = await validateProductUrlAsync(url);
  if (!check.ok) {
    db().prepare('UPDATE knowledge_sources SET status = ? WHERE id = ?').run('failed', sourceId);
    db().prepare("UPDATE agents SET status = ?, progress = ?, updated_at = datetime('now') WHERE id = ?").run('failed', check.error, agentId);
    return;
  }

  db().prepare('UPDATE knowledge_sources SET status = ? WHERE id = ?').run('scraping', sourceId);
  db().prepare("UPDATE agents SET status = ?, scrape_level = ?, progress = ?, updated_at = datetime('now') WHERE id = ?").run(
    'scraping',
    level,
    'Opening the product',
    agentId
  );
  db().prepare('DELETE FROM kb_pages WHERE agent_id = ?').run(agentId);
  db().prepare('DELETE FROM kb_workflows WHERE agent_id = ?').run(agentId);
  db().prepare('DELETE FROM features WHERE agent_id = ?').run(agentId);

  const creds = limits.login ? getAgentDemoCredentials(agentId) : null;
  const scratch = await openScratchContext();
  const page = scratch.page;
  const saved: { url: string; title: string; purpose: string; controls: string[] }[] = [];
  const visited = new Set<string>();
  const queue: string[] = [];
  let clicks = 0;
  let recordedCart = false;
  let didLogin = false;
  const clickedLabels = new Set<string>();
  let cartWorkflow: { goal: string; tool: string; args: Record<string, string>; pageUrl: string }[] | null = null;

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(400);
    if (!isAllowedHost(page.url(), check.host)) {
      throw new Error('Redirected outside the product domain');
    }

    while (saved.length < limits.maxPages) {
      const here = page.url().split('#')[0];
      if (!visited.has(here) && isAllowedHost(here, check.host)) {
        const snap = await inspectPage(page, check.host);
        const controls = [...snap.clickables, ...snap.fields.map((f) => f.label)].filter((c) => c && !isPaymentControl(c) && !SKIP_CLICK.test(c));
        const purpose = purposeFrom(here, snap.title, snap.headings, controls);
        saved.push({ url: here, title: snap.title || snap.headings[0] || 'Page', purpose, controls });
        db()
          .prepare('INSERT INTO kb_pages (id, agent_id, url, title, purpose, controls_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), agentId, here, snap.title, purpose, JSON.stringify(controls.slice(0, 20)));
        visited.add(here);
        for (const item of snap.clickableItems) {
          if (!visited.has(item.url) && !isPaymentControl(item.text) && !PAYMENT.test(item.url) && !SKIP_CLICK.test(item.text) && !queue.includes(item.url)) {
            queue.push(item.url);
          }
        }
        queue.sort((a, b) => rankUrl(b) - rankUrl(a));
        setProgress(agentId, `Learned ${saved.length} pages`);
      }

      const hereNow = page.url();
      if (!recordedCart && !/[?&]product=/i.test(hereNow) && clicks < limits.maxClicks) {
        const snap = await inspectPage(page, check.host);
        const detail = snap.clickables.find(
          (c) => c && /inspect|hoodie|shoes|earbuds|watch/i.test(c) && !isAddControl(c) && !SKIP_CLICK.test(c) && !clickedLabels.has(c)
        );
        if (detail) {
          clickedLabels.add(detail);
          clicks += 1;
          const moved = await clickByText(page, detail);
          if (moved) continue;
        }
      }

      const addLabel = await visibleAddToCart(page);
      const pendingProduct = queue.find((u) => /[?&]product=/i.test(u) && !visited.has(u.split('#')[0]));
      if (!recordedCart && addLabel && !pendingProduct && clicks < limits.maxClicks && limits.maxClicks > 0) {
        const before = page.url().split('#')[0];
        const clicked = await clickByText(page, addLabel);
        clicks += 1;
        clickedLabels.add(addLabel);
        if (clicked) {
          const steps: { goal: string; tool: string; args: Record<string, string>; pageUrl: string }[] = [
            { goal: 'Open the product', tool: 'navigateToPage', args: { url: before }, pageUrl: before },
            { goal: 'Click Add to cart', tool: 'clickElement', args: { selector: addLabel }, pageUrl: before },
          ];
          const cart = findCartLink(queue, saved);
          if (cart && clicks < limits.maxClicks) {
            await page.goto(cart, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
            clicks += 1;
            if (isAllowedHost(page.url(), check.host)) {
              steps.push({
                goal: 'Open the cart and confirm the item',
                tool: 'navigateToPage',
                args: { url: page.url().split('#')[0] },
                pageUrl: page.url().split('#')[0],
              });
            }
          }
          cartWorkflow = steps;
          setProgress(agentId, `Learned add-to-cart (${saved.length} pages)`);
        }
        recordedCart = true;
        continue;
      }

      const next = queue.find((u) => !visited.has(u.split('#')[0]));
      if (next) {
        queue.splice(queue.indexOf(next), 1);
        try {
          await page.goto(next, { waitUntil: 'domcontentloaded', timeout: 12000 });
          await page.waitForTimeout(250);
          if (!isAllowedHost(page.url(), check.host)) continue;
        } catch {
          continue;
        }
        continue;
      }

      if (clicks < limits.maxClicks) {
        const snap = await inspectPage(page, check.host);
        const choice = snap.clickables.find(
          (c) => c && PREFER_CLICK.test(c) && !SKIP_CLICK.test(c) && !PAYMENT.test(c) && !clickedLabels.has(c)
        );
        if (choice) {
          clickedLabels.add(choice);
          clicks += 1;
          const moved = await clickByText(page, choice);
          if (moved) continue;
        }
      }

      if (creds && limits.login && !didLogin) {
        didLogin = true;
        if (creds.loginUrl && isAllowedHost(creds.loginUrl, check.host)) {
          await page.goto(creds.loginUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        }
        await tryAutoLogin(page, creds, check.host);
        setProgress(agentId, 'Signed in. Learning pages');
        continue;
      }

      break;
    }

    const polished = await enrichPurposes(saved);
    for (const p of polished) {
      db().prepare('UPDATE kb_pages SET purpose = ? WHERE agent_id = ? AND url = ?').run(p.purpose, agentId, p.url);
    }

    if (cartWorkflow && cartWorkflow.length > 0) {
      db()
        .prepare('INSERT INTO kb_workflows (id, agent_id, name, steps_json) VALUES (?, ?, ?, ?)')
        .run(crypto.randomUUID(), agentId, 'Add a product to the cart', JSON.stringify(cartWorkflow));
    }
    await saveGeminiWorkflows(agentId, polished);

    const workflows = db().prepare('SELECT name FROM kb_workflows WHERE agent_id = ?').all(agentId) as { name: string }[];
    const features = [
      ...polished.slice(0, 6).map((p) => ({ title: p.title, description: p.purpose })),
      ...workflows.map((w) => ({ title: w.name, description: 'Saved product task' })),
    ].slice(0, 10);
    const navText = polished.map((p) => `- ${p.title} -> ${p.url}`).join('\n');
    const summary = [`Navigation Map:`, navText || `- Home -> ${url}`, '', ...polished.map((p) => `${p.title}: ${p.purpose}`)].join('\n');
    const progress = `${polished.length} pages, ${workflows.length} workflows`;

    db().transaction(() => {
      for (const f of features) {
        db().prepare('INSERT INTO features (id, agent_id, name, description) VALUES (?, ?, ?, ?)').run(
          crypto.randomUUID(),
          agentId,
          f.title.slice(0, 120),
          f.description
        );
      }
      db().prepare('UPDATE knowledge_sources SET status = ?, text = ? WHERE id = ?').run('ready', summary.slice(0, 14000), sourceId);
      db()
        .prepare("UPDATE agents SET status = ?, progress = ?, updated_at = datetime('now') WHERE id = ?")
        .run('ready', progress, agentId);
    })();
  } finally {
    await scratch.close();
  }
}

function findCartLink(queue: string[], pages: { url: string; title: string; purpose?: string }[]) {
  return (
    queue.find((u) => /tab=cart|\/cart|\/bag/i.test(u)) ||
    pages.find((p) => /tab=cart|\/cart|\/bag/i.test(p.url) || /shopping cart/i.test(p.purpose || ''))?.url ||
    null
  );
}

function isAddControl(text: string) {
  if (!text || PAYMENT.test(text) || /custom product|add product$/i.test(text)) return false;
  return ADD_TO_CART.test(text) || ADD_NAMED.test(text);
}

async function visibleAddToCart(page: Page): Promise<string | null> {
  const buttons = page.locator('button, a, [role="button"]');
  const count = Math.min(await buttons.count().catch(() => 0), 80);
  for (let i = 0; i < count; i++) {
    const el = buttons.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const text = (await el.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    if (text && isAddControl(text)) return text.slice(0, 60);
  }
  return null;
}

async function clickByText(page: Page, text: string) {
  try {
    const loc = page.getByRole('button', { name: text, exact: false }).first();
    if ((await loc.count().catch(() => 0)) > 0) {
      await loc.click({ timeout: 4000 });
      await page.waitForTimeout(400);
      return true;
    }
    const link = page.getByRole('link', { name: text, exact: false }).first();
    if ((await link.count().catch(() => 0)) > 0) {
      await link.click({ timeout: 4000 });
      await page.waitForTimeout(400);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function saveGeminiWorkflows(
  agentId: string,
  pages: { url: string; title: string; purpose: string; controls: string[] }[]
) {
  if (!isLanguageModelAvailable() || pages.length === 0) return;
  const brief = pages
    .map((p) => `- ${p.title} (${p.url}): ${p.purpose}. Controls: ${p.controls.slice(0, 5).join(', ')}`)
    .join('\n');
  try {
    const res = await completeJson(
      `Create product workflows a demo agent can replay. Skip checkout and payment.\nReturn JSON {"workflows":[{"name":"short task","steps":[{"goal":"what this step shows","tool":"navigateToPage","args":{"url":"exact url from the list"},"pageUrl":"same url"}]}]}.\nTools: navigateToPage with a listed URL, or clickElement with {"selector":"exact control text"}.\n\n${brief}`
    );
    const list = Array.isArray(res?.workflows) ? res.workflows : [];
    const known = new Set(pages.map((p) => p.url.split('#')[0]));
    for (const item of list.slice(0, 8)) {
      if (!item || typeof item.name !== 'string' || !Array.isArray(item.steps)) continue;
      if (PAYMENT.test(item.name)) continue;
      const steps = [];
      for (const step of item.steps.slice(0, 5)) {
        if (!step || typeof step.goal !== 'string') continue;
        if (step.tool === 'navigateToPage' && typeof step.args?.url === 'string' && known.has(step.args.url.split('#')[0])) {
          steps.push({ goal: step.goal, tool: 'navigateToPage', args: { url: step.args.url.split('#')[0] }, pageUrl: step.args.url.split('#')[0] });
        } else if (step.tool === 'clickElement' && typeof step.args?.selector === 'string' && !PAYMENT.test(step.args.selector)) {
          steps.push({ goal: step.goal, tool: 'clickElement', args: { selector: step.args.selector }, pageUrl: step.pageUrl || '' });
        }
      }
      if (steps.length === 0) continue;
      const exists = db().prepare('SELECT id FROM kb_workflows WHERE agent_id = ? AND name = ?').get(agentId, item.name.trim());
      if (exists) continue;
      db()
        .prepare('INSERT INTO kb_workflows (id, agent_id, name, steps_json) VALUES (?, ?, ?, ?)')
        .run(crypto.randomUUID(), agentId, item.name.trim().slice(0, 80), JSON.stringify(steps));
    }
  } catch {
    // Deterministic pages and the cart workflow are enough.
  }
}

export function listKbPages(agentId: string): { url: string; title: string; purpose: string }[] {
  return db()
    .prepare('SELECT url, title, purpose FROM kb_pages WHERE agent_id = ? ORDER BY created_at ASC')
    .all(agentId) as { url: string; title: string; purpose: string }[];
}

export function listKbWorkflows(agentId: string): { name: string; steps: { goal: string; tool: string; args: Record<string, string>; pageUrl?: string }[] }[] {
  const rows = db().prepare('SELECT name, steps_json FROM kb_workflows WHERE agent_id = ? ORDER BY created_at ASC').all(agentId) as {
    name: string;
    steps_json: string;
  }[];
  return rows.map((row) => {
    let steps: { goal: string; tool: string; args: Record<string, string>; pageUrl?: string }[] = [];
    try {
      const parsed = JSON.parse(row.steps_json);
      if (Array.isArray(parsed)) steps = parsed;
    } catch {
      steps = [];
    }
    return { name: row.name, steps };
  });
}

export function kbCounts(agentId: string) {
  const pageCount = (db().prepare('SELECT COUNT(*) AS c FROM kb_pages WHERE agent_id = ?').get(agentId) as { c: number }).c;
  const workflowCount = (db().prepare('SELECT COUNT(*) AS c FROM kb_workflows WHERE agent_id = ?').get(agentId) as { c: number }).c;
  const login = db().prepare('SELECT agent_id FROM demo_credentials WHERE agent_id = ?').get(agentId);
  return { pageCount, workflowCount, hasDemoLogin: !!login };
}

export async function scrapeAndExtractForAgent(
  agentId: string,
  sourceId: string,
  url: string,
  demoCredentials?: Partial<DemoCredentials> | null
): Promise<{ ok: boolean; features: any[]; demoMode: boolean; error?: string }> {
  startProductExploration(agentId, sourceId, url, 'standard', demoCredentials);
  return { ok: true, features: [], demoMode: false };
}
