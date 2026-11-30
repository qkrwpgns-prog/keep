// 화면 테마: 기기 설정 따르기(기본) · 밝게 · 어둡게. index.html의 인라인 스크립트가 첫 화면 깜빡임 없이 먼저 적용한다
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'keep.theme';

export function getTheme(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
}

export function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') delete root.dataset.theme; else root.dataset.theme = pref;
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#14121a' : '#f5f1ea');
}

export function setTheme(pref: ThemePref) {
  try { if (pref === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref); } catch { /* 무시 */ }
  applyTheme(pref);
}
