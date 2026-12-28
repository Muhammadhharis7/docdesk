/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base path of the API. Defaults to "/api" (same-origin proxy). */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
