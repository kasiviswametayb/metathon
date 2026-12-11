import { GoogleGenerativeAI } from '@google/generative-ai';
import { ActionSchema, type AgentAction } from './validate.ts';

let cachedKey: string | undefined;
let cachedModelName: string | undefined;
let cachedModel: any = null;
let modelOverride: string | null = null;

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = modelOverride || process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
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

function suggestedReplacementModel(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/models\/([A-Za-z0-9._-]+)/g);
  if (!match) return null;
  const names = match.map((item) => item.slice('models/'.length));
  const current = modelOverride || process.env.GEMINI_MODEL?.trim() || cachedModelName || '';
  return names.find((name) => name && name !== current) ?? null;
}

function switchModel(modelName: string) {
  modelOverride = modelName;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const genAI = new GoogleGenerativeAI(apiKey);
  cachedModel = genAI.getGenerativeModel({ model: modelName });
  cachedKey = apiKey;
  cachedModelName = modelName;
  return cachedModel;
}

function stripJsonFences(text: string): string {
  return text.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
}

export async function geminiAction(prompt: string): Promise<AgentAction> {
  if (!getModel()) throw new Error('Gemini not configured');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const m = getModel();
      if (!m) throw new Error('Gemini not configured');
      const suffix = attempt === 0
        ? '\nReturn valid JSON only.'
        : '\nYour previous output was invalid. Return strict JSON matching {"tool":"navigateToPage|clickElement|scrollPage|say|handoff","args":{},"reply":"string"} only.';
      const result = await m.generateContent(prompt + suffix);
      const cleaned = stripJsonFences(result.response.text());
      const parsed = JSON.parse(cleaned);
      return ActionSchema.parse(parsed);
    } catch (err) {
      lastError = err;
      const replacement = suggestedReplacementModel(err);
      if (replacement) switchModel(replacement);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Invalid Gemini response');
}

export async function geminiJson(prompt: string): Promise<any> {
  if (!getModel()) throw new Error('Gemini not configured');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const m = getModel();
      if (!m) throw new Error('Gemini not configured');
      const suffix = attempt === 0 ? '\nReturn valid JSON only.' : '\nReturn strict valid JSON only, no markdown.';
      const result = await m.generateContent(prompt + suffix);
      const cleaned = stripJsonFences(result.response.text());
      return JSON.parse(cleaned);
    } catch (err) {
      lastError = err;
      const replacement = suggestedReplacementModel(err);
      if (replacement) switchModel(replacement);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Invalid Gemini JSON response');
}

export function isAzureConfigured(): boolean {
  return !!(
    process.env.AZURE_OPENAI_ENDPOINT?.trim() &&
    process.env.AZURE_OPENAI_DEPLOYMENT?.trim() &&
    process.env.AZURE_OPENAI_API_KEY?.trim()
  );
}

export function isLanguageModelAvailable(): boolean {
  return isGeminiAvailable() || isAzureConfigured();
}

async function azureJson(prompt: string): Promise<any> {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim().replace(/\/$/, '');
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT?.trim();
  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
  if (!endpoint || !deployment || !apiKey) {
    throw new Error('Azure OpenAI not configured');
  }

  const apiVersion = process.env.AZURE_OPENAI_API_VERSION?.trim() || '2024-10-21';
  const url = `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [{ role: 'user', content: `${prompt}\nReturn valid JSON only.` }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Azure OpenAI request failed (${response.status})`);
  }

  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) {
    throw new Error('Azure OpenAI returned an empty response');
  }
  return JSON.parse(stripJsonFences(text));
}

/** Gemini first, unless LLM_PROVIDER=azure. Azure is also the fallback when Gemini throws. */
export async function completeJson(prompt: string): Promise<any> {
  const preferAzure = process.env.LLM_PROVIDER?.trim().toLowerCase() === 'azure';
  if (preferAzure && isAzureConfigured()) {
    try {
      return await azureJson(prompt);
    } catch (err) {
      if (!isGeminiAvailable()) throw err;
    }
  }

  let geminiError: unknown;
  if (isGeminiAvailable()) {
    try {
      return await geminiJson(prompt);
    } catch (err) {
      geminiError = err;
    }
  } else {
    geminiError = new Error('Gemini not configured');
  }

  if (!isAzureConfigured()) {
    throw geminiError instanceof Error ? geminiError : new Error('Language model failed');
  }
  return azureJson(prompt);
}
