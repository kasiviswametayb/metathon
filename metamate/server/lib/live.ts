import { captureScreenshot, closeMeetingBrowser, ensureMeetingPage } from './browser.ts';

interface LiveState {
  latestPng: Buffer | null;
  timer: NodeJS.Timeout | null;
  capturing: boolean;
}

const liveRooms = new Map<string, LiveState>();

export async function startLiveRoom(roomId: string, productUrl?: string | null, agentId?: string) {
  let state = liveRooms.get(roomId);
  if (!state) {
    state = { latestPng: null, timer: null, capturing: false };
    liveRooms.set(roomId, state);
  }

  if (productUrl) {
    const openRes = await ensureMeetingPage(roomId, productUrl, agentId);
    if (openRes.ok) {
      const first = await captureScreenshot(roomId);
      if (first.ok && first.buffer) {
        state.latestPng = first.buffer;
      }
    }
  }

  if (!state.timer) {
    state.timer = setInterval(async () => {
      const current = liveRooms.get(roomId);
      if (!current || current.capturing) return;
      current.capturing = true;
      try {
        const res = await captureScreenshot(roomId);
        if (res.ok && res.buffer) {
          current.latestPng = res.buffer;
        }
      } finally {
        current.capturing = false;
      }
    }, 1000);
  }
}

export async function refreshScreenshotNow(roomId: string) {
  const res = await captureScreenshot(roomId);
  if (res.ok && res.buffer) {
    const state = liveRooms.get(roomId) ?? { latestPng: null, timer: null, capturing: false };
    state.latestPng = res.buffer;
    liveRooms.set(roomId, state);
  }
}

export function getLatestScreenshot(roomId: string): Buffer | null {
  return liveRooms.get(roomId)?.latestPng ?? null;
}

export async function stopLiveRoom(roomId: string) {
  const state = liveRooms.get(roomId);
  if (state?.timer) {
    clearInterval(state.timer);
  }
  liveRooms.delete(roomId);
  await closeMeetingBrowser(roomId);
}
