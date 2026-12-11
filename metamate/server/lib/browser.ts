import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { validateProductUrlAsync, isAllowedHost } from './validate.ts';
import { db } from './db.ts';

export interface DemoCredentials {
  loginUrl?: string;
  username: string;
  password: string;
}

export interface NavItem {
  text: string;
  url: string;
}

export interface FormField {
  label: string;
  type: string;
}

export interface LivePageContext {
  url: string;
  title: string;
  clickables: string[];
  clickableItems: NavItem[];
  headings: string[];
  fields: FormField[];
  visibleSnippet: string;
}

interface MeetingBrowserSession {
  context: BrowserContext;
  page: Page;
  productHost: string;
  agentId?: string;
}

let sharedBrowser: Browser | null = null;
let sharedContext: BrowserContext | null = null;
const sessions = new Map<string, MeetingBrowserSession>();
const openingLocks = new Map<string, Promise<{ ok: boolean; error?: string }>>();
const agentCredentials = new Map<string, DemoCredentials>();

const SHOPEASE_HOST = 'shopease-three-self.vercel.app';

export function ensureShopEaseAdminCredentials(agentId?: string | null) {
  if (!agentId || getAgentDemoCredentials(agentId)) return;
  setAgentDemoCredentials(agentId, {
    loginUrl: 'https://shopease-three-self.vercel.app/admin',
    username: 'admin@shopease.com',
    password: 'shopease123',
  });
}

export function setAgentDemoCredentials(agentId: string, creds?: Partial<DemoCredentials> | null) {
  if (!creds || !creds.username?.trim() || !creds.password) return;
  agentCredentials.set(agentId, {
    loginUrl: creds.loginUrl?.trim() || undefined,
    username: creds.username.trim(),
    password: creds.password,
  });
}

export function getAgentDemoCredentials(agentId?: string | null): DemoCredentials | null {
  if (agentId && agentCredentials.has(agentId)) {
    return agentCredentials.get(agentId)!;
  }
  if (agentId) {
    try {
      const row = db()
        .prepare('SELECT login_url, username, password FROM demo_credentials WHERE agent_id = ?')
        .get(agentId) as { login_url?: string | null; username: string; password: string } | undefined;
      if (row?.username && row.password) {
        const creds: DemoCredentials = {
          loginUrl: row.login_url || undefined,
          username: row.username,
          password: row.password,
        };
        agentCredentials.set(agentId, creds);
        return creds;
      }
    } catch {
      // Table may not exist yet during early startup.
    }
  }
  const username = process.env.PRODUCT_TEST_USER?.trim();
  const password = process.env.PRODUCT_TEST_PASS?.trim();
  if (username && password) {
    return { username, password };
  }
  return null;
}

async function getBrowser(): Promise<Browser> {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    sharedContext = null;
    const headless = process.env.PLAYWRIGHT_HEADLESS !== 'false';
    sharedBrowser = await chromium.launch({ headless });
    sharedBrowser.on('disconnected', () => {
      sharedBrowser = null;
      sharedContext = null;
      sessions.clear();
    });
  }
  return sharedBrowser;
}

async function getSharedContext(): Promise<BrowserContext> {
  const browser = await getBrowser();
  if (!sharedContext) {
    sharedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: false });
    sharedContext.on('close', () => {
      sharedContext = null;
    });
  }
  return sharedContext;
}

export async function tryAutoLogin(page: Page, creds: DemoCredentials | null, allowedHost: string): Promise<boolean> {
  if (!creds) return false;
  try {
    const passLoc = page.locator('input[type="password"]').first();
    if ((await passLoc.count().catch(() => 0)) === 0) return false;
    const isVisible = await passLoc.isVisible().catch(() => false);
    if (!isVisible) return false;

    const userSelectors = [
      'input[type="email"]',
      'input[name*="user" i]',
      'input[name*="email" i]',
      'input[id*="user" i]',
      'input[id*="email" i]',
      'input[type="text"]',
      'input:not([type])',
    ];

    for (const sel of userSelectors) {
      const loc = page.locator(sel).first();
      if ((await loc.count().catch(() => 0)) > 0 && (await loc.isVisible().catch(() => false))) {
        await loc.fill(creds.username, { timeout: 3000 });
        break;
      }
    }

    await passLoc.fill(creds.password, { timeout: 3000 });

    const submitBtn = page
      .locator('button[type="submit"], input[type="submit"]')
      .first();
    if ((await submitBtn.count().catch(() => 0)) > 0 && (await submitBtn.isVisible().catch(() => false))) {
      await submitBtn.click({ timeout: 4000 });
    } else {
      const roleSubmit = page.getByRole('button', { name: /log\s*in|sign\s*in|submit|continue|enter/i }).first();
      if ((await roleSubmit.count().catch(() => 0)) > 0) {
        await roleSubmit.click({ timeout: 4000 });
      } else {
        await passLoc.press('Enter');
      }
    }

    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
    return isAllowedHost(page.url(), allowedHost);
  } catch {
    return false;
  }
}

async function collectPageNavItems(
  page: Page,
  baseUrl: string,
  allowedHost: string,
  rootSelector = 'a[href]',
  max = 40
): Promise<NavItem[]> {
  const items: NavItem[] = [];
  const seen = new Set<string>();
  const anchorLoc = page.locator(rootSelector);
  const count = Math.min(await anchorLoc.count().catch(() => 0), max);

  for (let i = 0; i < count; i++) {
    const el = anchorLoc.nth(i);
    const href = await el.getAttribute('href').catch(() => null);
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      continue;
    }
    let resolved: string;
    try {
      resolved = new URL(href, baseUrl).toString().split('#')[0];
    } catch {
      continue;
    }
    if (/\.(png|jpe?g|gif|svg|webp|pdf|zip|css|js|mp4|mp3|ico)(\?|$)/i.test(resolved)) continue;
    if (!isAllowedHost(resolved, allowedHost) || seen.has(resolved)) continue;

    let label = (await el.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    if (!label) {
      label = (await el.getAttribute('aria-label').catch(() => null))?.trim() ?? '';
    }
    if (!label) {
      try {
        const pathname = new URL(resolved).pathname.replace(/^\/+|\/+$/g, '');
        label = pathname || 'Home';
      } catch {
        label = resolved;
      }
    }
    if (label.length > 60) label = label.slice(0, 60);
    seen.add(resolved);
    items.push({ text: label, url: resolved });
  }
  return items;
}

function mergeNavItems(...groups: NavItem[][]): NavItem[] {
  const map = new Map<string, NavItem>();
  for (const group of groups) {
    for (const item of group) {
      if (!map.has(item.url)) map.set(item.url, item);
    }
  }
  return Array.from(map.values());
}

async function waitForReadablePage(page: Page) {
  await page
    .locator('h1, h2, nav a[href], header a[href], [role="navigation"] a[href]')
    .first()
    .waitFor({ state: 'visible', timeout: 4000 })
    .catch(() => {});
}

export async function scrapeProductUrl(
  url: string,
  creds?: DemoCredentials | null
): Promise<{
  ok: boolean;
  text?: string;
  title?: string;
  links?: string[];
  navItems?: NavItem[];
  error?: string;
}> {
  const check = await validateProductUrlAsync(url);
  if (!check.ok) return { ok: false, error: check.error };

  let context: BrowserContext | null = null;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: false });
    const page = await context.newPage();

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await waitForReadablePage(page);
    const actualUrl = page.url();
    if (!isAllowedHost(actualUrl, check.host)) {
      return { ok: false, error: 'Redirected outside allowed product domain' };
    }

    await tryAutoLogin(page, creds ?? null, check.host);

    const title = await page.title().catch(() => '');
    const bodyText = await page.locator('body').innerText().catch(() => '');
    const priorityNav = await collectPageNavItems(
      page,
      page.url(),
      check.host,
      'nav a[href], header a[href], [role="navigation"] a[href]',
      30
    );
    const restNav = await collectPageNavItems(page, page.url(), check.host, 'a[href]', 40);
    const homeUrl = page.url().split('#')[0];
    const rootNavItems = mergeNavItems([{ text: title || 'Home', url: homeUrl }], priorityNav, restNav).slice(0, 9);
    const cleanLinks = rootNavItems.map((n) => n.text).slice(0, 25);

    const navMap = new Map<string, NavItem>();
    for (const item of rootNavItems) {
      if (!navMap.has(item.url)) navMap.set(item.url, item);
    }

    const queue: string[] = rootNavItems.map((n) => n.url);
    if (creds?.loginUrl && isAllowedHost(creds.loginUrl, check.host)) {
      queue.unshift(creds.loginUrl);
    }

    const subPages: string[] = [];
    const visited = new Set<string>([homeUrl]);
    const maxDestinations = 8;

    for (const targetUrl of queue) {
      if (subPages.length >= maxDestinations) break;
      const cleanUrl = targetUrl.split('#')[0];
      if (visited.has(cleanUrl)) continue;
      visited.add(cleanUrl);

      const subCheck = await validateProductUrlAsync(cleanUrl);
      if (!subCheck.ok || subCheck.host !== check.host) continue;

      try {
        await page.goto(cleanUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
        await waitForReadablePage(page);
        if (!isAllowedHost(page.url(), check.host)) continue;

        const loggedIn = await tryAutoLogin(page, creds ?? null, check.host);
        if (loggedIn) {
          const postLoginItems = await collectPageNavItems(
            page,
            page.url(),
            check.host,
            'nav a[href], header a[href], [role="navigation"] a[href]',
            20
          );
          for (const item of postLoginItems) {
            if (!navMap.has(item.url) && navMap.size < 9) {
              navMap.set(item.url, item);
              queue.push(item.url);
            }
          }
        }

        const finalUrl = page.url().split('#')[0];
        const subTitle = await page.title().catch(() => '');
        const subHeadings = (await page.locator('h1, h2').allInnerTexts().catch(() => []))
          .map((s) => s.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 6);
        const subText = await page.locator('body').innerText().catch(() => '');
        const pageLabel = (navMap.get(cleanUrl)?.text || subHeadings[0] || subTitle || 'Page').slice(0, 60);
        if (!navMap.has(finalUrl) && navMap.size < 9) {
          navMap.set(finalUrl, { text: pageLabel, url: finalUrl });
        }
        if (subText.trim()) {
          subPages.push(
            `--- Subpage: ${pageLabel} -> ${finalUrl} ---\nTitle: ${subTitle}\nHeadings: ${subHeadings.join(' | ') || '(none)'}\n${subText.slice(0, 1000)}`
          );
        }
      } catch {
        // Ignore unreachable subpages
      }
    }

    const allNavItems = Array.from(navMap.values()).slice(0, 9);
    const navMapText = allNavItems.map((n) => `- ${n.text} -> ${n.url}`).join('\n');

    const combined = [
      `Title: ${title}`,
      `URL: ${actualUrl}`,
      `Navigation Map:`,
      navMapText || `- Home -> ${actualUrl}`,
      '',
      'Content:',
      bodyText.slice(0, 4500),
      ...subPages,
    ].join('\n');

    return {
      ok: true,
      text: combined.slice(0, 14000),
      title,
      links: cleanLinks,
      navItems: allNavItems,
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Failed to scrape URL' };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }
}

export async function ensureMeetingPage(
  roomId: string,
  url: string,
  agentId?: string
): Promise<{ ok: boolean; error?: string }> {
  if (sessions.has(roomId)) {
    const s = sessions.get(roomId)!;
    if (agentId && !s.agentId) s.agentId = agentId;
    return { ok: true };
  }
  const pending = openingLocks.get(roomId);
  if (pending) return pending;

  const task = (async (): Promise<{ ok: boolean; error?: string }> => {
    const check = await validateProductUrlAsync(url);
    if (!check.ok) return { ok: false, error: check.error };

    try {
      const context = await getSharedContext();
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(400);

      const actualUrl = page.url();
      if (!isAllowedHost(actualUrl, check.host)) {
        await page.close().catch(() => {});
        return { ok: false, error: 'Redirected outside allowed product domain' };
      }

      const creds = getAgentDemoCredentials(agentId);
      await tryAutoLogin(page, creds, check.host);

      sessions.set(roomId, { context, page, productHost: check.host, agentId });
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? 'Failed to open product URL' };
    } finally {
      openingLocks.delete(roomId);
    }
  })();

  openingLocks.set(roomId, task);
  return task;
}

export async function waitForMeetingSession(
  roomId: string,
  fallbackUrl?: string | null,
  agentId?: string
): Promise<MeetingBrowserSession | null> {
  const pending = openingLocks.get(roomId);
  if (pending) {
    await pending.catch(() => {});
  }
  if (!sessions.has(roomId) && fallbackUrl) {
    await ensureMeetingPage(roomId, fallbackUrl, agentId).catch(() => {});
  }
  return sessions.get(roomId) ?? null;
}

export async function navigateToPage(roomId: string, url: string, productHost?: string, agentId?: string) {
  const check = await validateProductUrlAsync(url);
  if (!check.ok) return { ok: false, error: check.error };

  const existing = await waitForMeetingSession(roomId);
  const allowedHost = productHost ?? existing?.productHost ?? check.host;
  if (check.host !== allowedHost) {
    return { ok: false, error: 'Domain mismatch: browser must stay on product domain' };
  }

  try {
    if (check.host === SHOPEASE_HOST && /\/admin\b/.test(url)) {
      ensureShopEaseAdminCredentials(agentId ?? existing?.agentId);
    }
    if (!existing) {
      const init = await ensureMeetingPage(roomId, url, agentId);
      if (!init.ok) return init;
    } else {
      if (agentId && !existing.agentId) existing.agentId = agentId;
      await existing.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await existing.page.waitForTimeout(500);
      const actualUrl = existing.page.url();
      if (!isAllowedHost(actualUrl, allowedHost)) {
        return { ok: false, error: 'Redirect to blocked or external domain' };
      }
      const creds = getAgentDemoCredentials(existing.agentId ?? agentId);
      await tryAutoLogin(existing.page, creds, allowedHost);
    }

    const session = sessions.get(roomId)!;
    const actualUrl = session.page.url();
    const title = await session.page.title().catch(() => '');
    return { ok: true, url: actualUrl, title };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Navigation failed' };
  }
}

async function resolveClickableLocator(page: Page, target: string) {
  const byLink = page.getByRole('link', { name: target, exact: false }).first();
  if ((await byLink.count().catch(() => 0)) > 0) return byLink;

  const byRoleBtn = page.getByRole('button', { name: target, exact: false }).first();
  if ((await byRoleBtn.count().catch(() => 0)) > 0) return byRoleBtn;

  if (/^[#.[\]a-zA-Z0-9_-]+$/.test(target.trim())) {
    const bySelector = page.locator(target).first();
    if ((await bySelector.count().catch(() => 0)) > 0) return bySelector;
  }

  const byText = page.getByText(target, { exact: false }).first();
  if ((await byText.count().catch(() => 0)) > 0) return byText;

  return page.locator(target).first();
}

export async function clickElement(roomId: string, target: string, fallbackUrl?: string | null, agentId?: string) {
  const session = await waitForMeetingSession(roomId, fallbackUrl, agentId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  const { context, page, productHost } = session;
  const beforeUrl = page.url();

  try {
    const loc = await resolveClickableLocator(page, target);
    await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});

    const popupPromise = context.waitForEvent('page', { timeout: 1000 }).catch(() => null);
    await loc.click({ timeout: 5000 });

    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
      const popupUrl = popup.url();
      await popup.close().catch(() => {});
      if (popupUrl && isAllowedHost(popupUrl, productHost)) {
        await page.goto(popupUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
      } else {
        return { ok: false, error: 'Popup navigated outside allowed domain' };
      }
    }

    await page.waitForLoadState('domcontentloaded', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(600);

    const afterUrl = page.url();
    if (!isAllowedHost(afterUrl, productHost)) {
      await page.goto(beforeUrl, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
      return { ok: false, error: 'Click navigated outside allowed domain' };
    }

    const creds = getAgentDemoCredentials(session.agentId ?? agentId);
    await tryAutoLogin(page, creds, productHost);

    const title = await page.title().catch(() => '');
    return { ok: true, target, url: page.url(), title, changed: beforeUrl !== page.url() };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Element not clickable' };
  }
}

export async function scrollPage(roomId: string, direction = 'down', amount = 500, fallbackUrl?: string | null) {
  const session = await waitForMeetingSession(roomId, fallbackUrl);
  if (!session) return { ok: false, error: 'No active product browser session' };

  try {
    const delta = direction === 'up' ? -Math.abs(amount) : Math.abs(amount);
    await session.page.mouse.wheel(0, delta);
    await session.page.evaluate((dy) => {
      (globalThis as unknown as { scrollBy: (x: number, y: number) => void }).scrollBy(0, dy);
    }, delta);
    await session.page.waitForTimeout(350);
    return { ok: true, direction, amount: Math.abs(amount), url: session.page.url() };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Scroll failed' };
  }
}

export async function zoomPage(roomId: string, level = 1.2) {
  const session = sessions.get(roomId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  const clamped = Math.min(1.6, Math.max(0.8, Number(level) || 1.0));
  try {
    await session.page.addStyleTag({ content: `html { zoom: ${clamped}; }` });
    await session.page.waitForTimeout(200);
    return { ok: true, level: clamped };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Zoom failed' };
  }
}

export async function captureScreenshot(roomId: string): Promise<{ ok: boolean; buffer?: Buffer; error?: string }> {
  const session = sessions.get(roomId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  try {
    const buffer = await session.page.screenshot({ type: 'png', fullPage: false });
    return { ok: true, buffer };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Screenshot failed' };
  }
}

export async function getLivePageContext(
  roomId: string,
  fallbackUrl?: string | null,
  agentId?: string
): Promise<LivePageContext | null> {
  const session = await waitForMeetingSession(roomId, fallbackUrl, agentId);
  if (!session) return null;

  try {
    const url = session.page.url();
    const title = await session.page.title().catch(() => '');
    const navItems = await collectPageNavItems(session.page, url, session.productHost);
    const rawButtons = await session.page.locator('button').allInnerTexts().catch(() => []);
    const buttonTexts = rawButtons
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length > 0 && s.length <= 60);

    const clickables = Array.from(
      new Set([...navItems.map((n) => n.text), ...buttonTexts])
    ).slice(0, 25);

    const rawHeadings = await session.page.locator('h1, h2, h3').allInnerTexts().catch(() => []);
    const headings = Array.from(
      new Set(rawHeadings.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0 && s.length <= 100))
    ).slice(0, 10);

    const bodyRaw = await session.page.locator('body').innerText().catch(() => '');
    const visibleSnippet = bodyRaw.replace(/\s+/g, ' ').trim().slice(0, 1200);
    const fields = await collectFormFields(session.page);

    return {
      url,
      title,
      clickables,
      clickableItems: navItems.slice(0, 20),
      headings,
      fields,
      visibleSnippet,
    };
  } catch {
    return null;
  }
}

export async function typeIntoField(
  roomId: string,
  label: string,
  text: string,
  fallbackUrl?: string | null,
  agentId?: string
) {
  const session = await waitForMeetingSession(roomId, fallbackUrl, agentId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  const target = label.trim();
  const page = session.page;
  const candidates = [];
  if (/pass/i.test(target)) candidates.push(page.locator('input[type="password"]').first());
  if (/email|user/i.test(target)) {
    candidates.push(page.locator('input[type="email"], input[name*="email" i], input[name*="user" i]').first());
  }
  candidates.push(page.getByLabel(target, { exact: false }).first());
  candidates.push(page.getByPlaceholder(target, { exact: false }).first());
  if (target) {
    candidates.push(page.locator(`input[name="${target}" i], input[id="${target}" i], textarea[name="${target}" i]`).first());
  }

  try {
    for (const loc of candidates) {
      if ((await loc.count().catch(() => 0)) === 0) continue;
      await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
      if (await loc.isVisible().catch(() => false)) {
        await loc.fill(text, { timeout: 4000 });
        return { ok: true, label: target, url: page.url() };
      }
    }
    return { ok: false, error: 'Field not found' };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Could not type into field' };
  }
}

export async function loginIfFormVisible(roomId: string, agentId?: string): Promise<boolean> {
  const session = sessions.get(roomId);
  if (!session) return false;
  const creds = getAgentDemoCredentials(agentId || session.agentId);
  if (!creds) return false;
  const pass = session.page.locator('input[type="password"]').first();
  if ((await pass.count().catch(() => 0)) === 0) return false;
  if (!(await pass.isVisible().catch(() => false))) return false;
  return tryAutoLogin(session.page, creds, session.productHost);
}

async function collectFormFields(page: Page): Promise<FormField[]> {
  const loc = page.locator('input, textarea, select');
  const count = Math.min(await loc.count().catch(() => 0), 20);
  const fields: FormField[] = [];
  for (let i = 0; i < count; i++) {
    const el = loc.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const type = ((await el.getAttribute('type').catch(() => null)) || 'text').toLowerCase();
    if (type === 'hidden' || type === 'submit' || type === 'button') continue;
    const name = (await el.getAttribute('name').catch(() => null)) || '';
    const placeholder = (await el.getAttribute('placeholder').catch(() => null)) || '';
    const aria = (await el.getAttribute('aria-label').catch(() => null)) || '';
    const id = (await el.getAttribute('id').catch(() => null)) || '';
    let label = (aria || placeholder || name || id || type).replace(/\s+/g, ' ').trim();
    if (id) {
      const lab = page.locator(`label[for="${id.replace(/"/g, '')}"]`).first();
      if ((await lab.count().catch(() => 0)) > 0) {
        const text = (await lab.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
        if (text) label = text;
      }
    }
    fields.push({ label: label.slice(0, 80), type });
    if (fields.length >= 12) break;
  }
  return fields;
}

export async function inspectPage(page: Page, allowedHost: string) {
  const url = page.url();
  const title = await page.title().catch(() => '');
  const navItems = await collectPageNavItems(page, url, allowedHost);
  const rawButtons = await page.locator('button, [role="button"]').allInnerTexts().catch(() => []);
  const buttonTexts = rawButtons
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 0 && s.length <= 60);
  const clickables = Array.from(new Set([...navItems.map((n) => n.text), ...buttonTexts])).slice(0, 25);
  const rawHeadings = await page.locator('h1, h2, h3').allInnerTexts().catch(() => []);
  const headings = Array.from(
    new Set(rawHeadings.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0 && s.length <= 100))
  ).slice(0, 8);
  const fields = await collectFormFields(page);
  const bodyRaw = await page.locator('body').innerText().catch(() => '');
  const visibleSnippet = bodyRaw.replace(/\s+/g, ' ').trim().slice(0, 500);
  return { url, title, headings, clickables, clickableItems: navItems.slice(0, 20), fields, visibleSnippet };
}

export async function openScratchContext() {
  const browser = await getBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: false });
  const page = await context.newPage();
  return {
    page,
    close: async () => {
      await context.close().catch(() => {});
    },
  };
}

export async function closeMeetingBrowser(roomId: string) {
  const session = sessions.get(roomId);
  if (session) {
    sessions.delete(roomId);
    await session.page.close().catch(() => {});
  }
}
