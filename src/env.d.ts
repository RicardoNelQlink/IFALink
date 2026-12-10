declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent
  export default component
}

/** Build-time sign-in settings (src/auth/config.ts); `/config.json` at run time takes precedence. */
interface ImportMetaEnv {
  readonly VITE_AUTH_AUTHORITY?: string
  readonly VITE_AUTH_KNOWN_AUTHORITIES?: string
  readonly VITE_AUTH_CLIENT_ID?: string
  readonly VITE_AUTH_API_SCOPE?: string
  readonly VITE_AUTH_REDIRECT_URI?: string
  readonly VITE_AUTH_POST_LOGOUT_REDIRECT_URI?: string
  readonly VITE_API_BASE_URL?: string
}
