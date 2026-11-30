/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_PUBLIC_BASE_URL: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  /** 배포한 커밋(설정 화면의 버전 표시, 배포 점검에서 새 버전 확인용) */
  readonly VITE_BUILD_SHA?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
