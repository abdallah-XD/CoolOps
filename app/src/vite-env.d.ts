/// <reference types="vite/client" />

/**
 * Compile-time boolean injected by vite.config.ts.
 * TRUE  → the Vite proxy has FORTYGUARD_API_KEY configured server-side.
 * FALSE → no key; app runs in demo mode.
 *
 * SECURITY: This is ONLY a boolean flag — the key itself is NEVER
 * exposed to the browser bundle. Never add VITE_FORTYGUARD_API_KEY.
 */
declare const __VITE_HAS_API_KEY__: boolean;

interface ImportMetaEnv {
  /** 'auto' | 'live' | 'mock' — data mode selector. */
  readonly VITE_DATA_MODE: string;
  /** Whether the LLM Copilot layer is enabled. */
  readonly VITE_LLM_ENABLED: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
