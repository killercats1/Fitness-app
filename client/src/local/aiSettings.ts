import { Capacitor } from "@capacitor/core";
import { NativeBiometric } from "@capgo/capacitor-native-biometric";

/**
 * The AI coach's settings on this phone: the Anthropic API key (entered once by a
 * parent) and which model to use.
 *
 * On Android the key is stored encrypted with a key from the Android Keystore. In a
 * browser (development only) it falls back to localStorage.
 */

const KEY_SERVER = "fitforge.anthropic";
const HINT_KEY = "fitforge.aiKeyHint";
const MODEL_KEY = "fitforge.aiModel";
const native = Capacitor.isNativePlatform();

export type AiModelChoice = "best" | "budget";

export const AI_MODELS: Record<AiModelChoice, { id: string; label: string; detail: string }> = {
  best: {
    id: "claude-opus-5-5",
    label: "Best answers",
    detail: "Claude Opus 5.5. Roughly 1–3¢ per chat message and 5–15¢ per plan or recommendation.",
  },
  budget: {
    id: "claude-haiku-5-5",
    label: "Cheapest",
    detail: "Claude Haiku 5.5. 40× cheaper: under half a cent even for a full plan. Answers are simpler.",
  },
};

let cachedKey: string | null | undefined;

export async function getApiKey(): Promise<string | null> {
  if (cachedKey !== undefined) return cachedKey;
  try {
    cachedKey = native
      ? (await NativeBiometric.getCredentials({ server: KEY_SERVER })).password || null
      : localStorage.getItem(KEY_SERVER);
  } catch {
    cachedKey = null; // Nothing saved yet.
  }
  return cachedKey;
}

export async function saveApiKey(key: string): Promise<void> {
  if (native) await NativeBiometric.setCredentials({ server: KEY_SERVER, username: "anthropic", password: key });
  else localStorage.setItem(KEY_SERVER, key);
  cachedKey = key;
  localStorage.setItem(HINT_KEY, key.slice(-4));
}

export async function deleteApiKey(): Promise<void> {
  if (native) await NativeBiometric.deleteCredentials({ server: KEY_SERVER }).catch(() => undefined);
  else localStorage.removeItem(KEY_SERVER);
  cachedKey = null;
  localStorage.removeItem(HINT_KEY);
}

/** The last 4 characters of the saved key (not secret), or null if none is saved. */
export function apiKeyHint(): string | null {
  return localStorage.getItem(HINT_KEY);
}

export function getModelChoice(): AiModelChoice {
  return localStorage.getItem(MODEL_KEY) === "budget" ? "budget" : "best";
}

export function setModelChoice(choice: AiModelChoice): void {
  localStorage.setItem(MODEL_KEY, choice);
}
