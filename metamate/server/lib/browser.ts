import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { validateProductUrlAsync, isAllowedHost } from './validate.ts';

interface MeetingBrowserSession {
  context: BrowserContext;
  page: Page;
  productHost: string;
}

let sharedBrowser: Browser | null = null;
const sessions = new Map<string, MeetingBrowserSession>();

async function getBrowser(): Promise<Browser> {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    sharedBrowser = await chromium.launch({ headless: false });
  }
  return sharedBrowser;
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

    const combined = `Title: ${title}\nURL: ${actualUrl}\nLinks: ${cleanLinks.join(', ')}\n\nContent:\n${bodyText.slice(0, 10000)}`;
    return { ok: true, text: combined, title, links: cleanLinks };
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
  const check = await validateProductUrlAsync(url);
  if (!check.ok) return { ok: false, error: check.error };

  try {
    const browser = await getBrowser();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: false });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });

    const actualUrl = page.url();
    if (!isAllowedHost(actualUrl, check.host)) {
      await context.close().catch(() => {});
      return { ok: false, error: 'Redirected outside allowed product domain' };
    }

    sessions.set(roomId, { context, page, productHost: check.host });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Failed to open product URL' };
  }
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

export async function closeMeetingBrowser(roomId: string) {
  const session = sessions.get(roomId);
  if (session) {
    sessions.delete(roomId);
    await session.context.close().catch(() => {});
  }
}
