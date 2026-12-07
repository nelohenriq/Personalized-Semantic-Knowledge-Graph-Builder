import type { ApiProvider } from '../types';

export interface AiSettings {
  apiProvider: ApiProvider;
  zaiApiKey: string;
  zaiModel: string;
  geminiApiKey: string;
  ollamaModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
}

export const API_PROVIDERS: readonly ApiProvider[] = ['zai', 'google-gemini', 'openrouter', 'ollama'];

export const DEFAULT_SETTINGS: AiSettings = {
  apiProvider: 'zai',
  zaiApiKey: '',
  zaiModel: 'glm-4.6',
  geminiApiKey: '',
  ollamaModel: 'llama3',
  openrouterApiKey: '',
  openrouterModel: 'google/gemma-2-9b-it:free',
};

const safeGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const isApiProvider = (v: unknown): v is ApiProvider =>
  typeof v === 'string' && (API_PROVIDERS as readonly string[]).includes(v);

export const loadSettings = (): AiSettings => {
  const s: AiSettings = { ...DEFAULT_SETTINGS };
  const provider = safeGet('apiProvider');
  if (isApiProvider(provider)) s.apiProvider = provider;
  (Object.keys(DEFAULT_SETTINGS) as (keyof AiSettings)[]).forEach((k) => {
    if (k === 'apiProvider') return;
    const v = safeGet(k);
    if (v !== null) (s as unknown as Record<string, string>)[k] = v;
  });
  return s;
};

export const saveSettings = (s: AiSettings): void => {
  try {
    (Object.keys(s) as (keyof AiSettings)[]).forEach((k) => localStorage.setItem(k, s[k]));
  } catch {
    /* storage unavailable */
  }
};
