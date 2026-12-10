import { GoogleGenerativeAI } from '@google/generative-ai';
import { ActionSchema, type AgentAction } from './validate.ts';

let cachedKey: string | undefined;
let cachedModelName: string | undefined;
let cachedModel: any = null;

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
  if (!apiKey) return null;

  if (!cachedModel || cachedKey !== apiKey || cachedModelName !== modelName) {
    const genAI = new GoogleGenerativeAI(apiKey);
    cachedModel = genAI.getGenerativeModel({ model: modelName });
    cachedKey = apiKey;
    cachedModelName = modelName;
  }
  return cachedModel;
}

export function isGeminiAvailable(): boolean {
  return !!getModel();
}

function stripJsonFences(text: string): string {
  return text.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
}

export async function geminiAction(prompt: string): Promise<AgentAction> {
  const m = getModel();
  if (!m) throw new Error('Gemini not configured');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const suffix = attempt === 0
        ? '\nReturn valid JSON only.'
        : '\nYour previous output was invalid. Return strict JSON matching {"tool":"navigateToPage|clickElement|scrollPage|say|handoff","args":{},"reply":"string"} only.';
      const result = await m.generateContent(prompt + suffix);
      const cleaned = stripJsonFences(result.response.text());
      const parsed = JSON.parse(cleaned);
      return ActionSchema.parse(parsed);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Invalid Gemini response');
}

export async function geminiJson(prompt: string): Promise<any> {
  const m = getModel();
  if (!m) throw new Error('Gemini not configured');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const suffix = attempt === 0 ? '\nReturn valid JSON only.' : '\nReturn strict valid JSON only, no markdown.';
      const result = await m.generateContent(prompt + suffix);
      const cleaned = stripJsonFences(result.response.text());
      return JSON.parse(cleaned);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Invalid Gemini JSON response');
}
