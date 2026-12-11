import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { validateProductUrlAsync, isAllowedHost } from './validate.ts';

interface MeetingBrowserSession {
  context: BrowserContext;
  page: Page;
  productHost: string;
}

let sharedBrowser: Browser | null = null;
let sharedContext: BrowserContext | null = null;
const sessions = new Map<string, MeetingBrowserSession>();
const openingLocks = new Map<string, Promise<{ ok: boolean; error?: string }>>();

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

export async function scrapeProductUrl(url: string): Promise<{
  ok: boolean;
  text?: string;
  title?: string;
  links?: string[];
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
    const actualUrl = page.url();
    if (!isAllowedHost(actualUrl, check.host)) {
      return { ok: false, error: 'Redirected outside allowed product domain' };
    }

    const title = await page.title();
    const bodyText = await page.locator('body').innerText().catch(() => '');
    const navLinks = await page.locator('a').allInnerTexts().catch(() => []);
    const cleanLinks = navLinks
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length < 80)
      .slice(0, 30);

    // Lightweight zero-setup crawl: visit up to 3 same-domain nav links
    const subPages: string[] = [];
    const anchorLoc = page.locator('a[href]');
    const anchorCount = Math.min(await anchorLoc.count().catch(() => 0), 25);
    const seenUrls = new Set<string>([actualUrl.split('#')[0]]);

    for (let i = 0; i < anchorCount && subPages.length < 3; i++) {
      const href = await anchorLoc.nth(i).getAttribute('href').catch(() => null);
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
      let resolved: string;
      try {
        resolved = new URL(href, actualUrl).toString().split('#')[0];
      } catch {
        continue;
      }
      if (seenUrls.has(resolved) || !isAllowedHost(resolved, check.host)) continue;
      seenUrls.add(resolved);

      const subCheck = await validateProductUrlAsync(resolved);
      if (!subCheck.ok || subCheck.host !== check.host) continue;

      try {
        await page.goto(resolved, { waitUntil: 'domcontentloaded', timeout: 8000 });
        if (!isAllowedHost(page.url(), check.host)) continue;
        const subTitle = await page.title().catch(() => '');
        const subText = await page.locator('body').innerText().catch(() => '');
        if (subText.trim()) {
          subPages.push(`--- Subpage: ${subTitle} (${page.url()}) ---\n${subText.slice(0, 2000)}`);
        }
      } catch {
        // Ignore unreachable subpages
      }
    }

    const combined = [
      `Title: ${title}`,
      `URL: ${actualUrl}`,
      `Links: ${cleanLinks.join(', ')}`,
      '',
      'Content:',
      bodyText.slice(0, 6000),
      ...subPages,
    ].join('\n');
    return { ok: true, text: combined.slice(0, 12000), title, links: cleanLinks };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Failed to scrape URL' };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }
}

export async function ensureMeetingPage(roomId: string, url: string): Promise<{ ok: boolean; error?: string }> {
  if (sessions.has(roomId)) return { ok: true };
  const pending = openingLocks.get(roomId);
  if (pending) return pending;

  const task = (async (): Promise<{ ok: boolean; error?: string }> => {
    const check = await validateProductUrlAsync(url);
    if (!check.ok) return { ok: false, error: check.error };

    try {
      const context = await getSharedContext();
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });

      const actualUrl = page.url();
      if (!isAllowedHost(actualUrl, check.host)) {
        await page.close().catch(() => {});
        return { ok: false, error: 'Redirected outside allowed product domain' };
      }

      sessions.set(roomId, { context, page, productHost: check.host });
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

export async function navigateToPage(roomId: string, url: string, productHost?: string) {
  const check = await validateProductUrlAsync(url);
  if (!check.ok) return { ok: false, error: check.error };

  const existing = sessions.get(roomId);
  const allowedHost = productHost ?? existing?.productHost ?? check.host;
  if (check.host !== allowedHost) {
    return { ok: false, error: 'Domain mismatch: browser must stay on product domain' };
  }

  try {
    if (!existing) {
      const init = await ensureMeetingPage(roomId, url);
      if (!init.ok) return init;
    } else {
      await existing.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const actualUrl = existing.page.url();
      if (!isAllowedHost(actualUrl, allowedHost)) {
        return { ok: false, error: 'Redirect to blocked or external domain' };
      }
    }

    const session = sessions.get(roomId)!;
    const actualUrl = session.page.url();
    const title = await session.page.title().catch(() => '');
    return { ok: true, url: actualUrl, title };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Navigation failed' };
  }
}

export async function clickElement(roomId: string, target: string) {
  const session = sessions.get(roomId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  const { page, productHost } = session;
  const beforeUrl = page.url();

  try {
    const bySelector = page.locator(target).first();
    if ((await bySelector.count().catch(() => 0)) > 0) {
      await bySelector.click({ timeout: 5000 });
    } else {
      const byRoleBtn = page.getByRole('button', { name: target }).first();
      if ((await byRoleBtn.count().catch(() => 0)) > 0) {
        await byRoleBtn.click({ timeout: 5000 });
      } else {
        const byText = page.getByText(target, { exact: false }).first();
        await byText.click({ timeout: 5000 });
      }
    }

    await page.waitForTimeout(400);
    const afterUrl = page.url();
    if (!isAllowedHost(afterUrl, productHost)) {
      await page.goto(beforeUrl, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
      return { ok: false, error: 'Click navigated outside allowed domain' };
    }

    return { ok: true, target, url: afterUrl };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Element not clickable' };
  }
}

export async function scrollPage(roomId: string, direction = 'down', amount = 500) {
  const session = sessions.get(roomId);
  if (!session) return { ok: false, error: 'No active product browser session' };

  try {
    const delta = direction === 'up' ? -Math.abs(amount) : Math.abs(amount);
    await session.page.mouse.wheel(0, delta);
    await session.page.waitForTimeout(250);
    return { ok: true, direction, amount: Math.abs(amount) };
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

export async function getLivePageContext(roomId: string): Promise<{
  url: string;
  title: string;
  clickables: string[];
  headings: string[];
} | null> {
  const session = sessions.get(roomId);
  if (!session) return null;

  try {
    const url = session.page.url();
    const title = await session.page.title().catch(() => '');
    const rawClickables = await session.page.locator('a, button').allInnerTexts().catch(() => []);
    const clickables = Array.from(
      new Set(rawClickables.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0 && s.length <= 60))
    ).slice(0, 25);
    const rawHeadings = await session.page.locator('h1, h2, h3').allInnerTexts().catch(() => []);
    const headings = Array.from(
      new Set(rawHeadings.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0 && s.length <= 100))
    ).slice(0, 10);
    return { url, title, clickables, headings };
  } catch {
    return null;
  }
}

export async function closeMeetingBrowser(roomId: string) {
  const session = sessions.get(roomId);
  if (session) {
    sessions.delete(roomId);
    await session.page.close().catch(() => {});
  }
}
