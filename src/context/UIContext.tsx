import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SITE_UI,
  FONT_STACKS,
  TEXT_SLOT_BY_KEY,
  sanitizeSiteUI,
  type SiteUI,
} from '../../shared/site';

interface UIContextValue {
  ui: SiteUI;
  t: (key: string) => string;
}

const UIContext = createContext<UIContextValue>({
  ui: DEFAULT_SITE_UI,
  t: (key: string) => TEXT_SLOT_BY_KEY[key]?.default ?? key,
});

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [0, 2, 4].map((index) => parseInt(clean.slice(index, index + 2), 16)) as [number, number, number];
}

function lighten(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `#${[r, g, b]
    .map((channel) => Math.round(channel + (255 - channel) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

// Put the theme on the :root CSS variables that base.css and home.css use.
export function applySiteUI(ui: SiteUI) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { colors } = ui.theme;
  const vars: Record<string, string> = {
    '--primary': colors.primary,
    '--primary-dark': colors.primaryDark,
    '--primary-soft': colors.primarySoft,
    '--primary-light': lighten(colors.primary, 0.16),
    '--ink': colors.ink,
    '--ink-soft': colors.inkSoft,
    '--muted': colors.muted,
    '--bg': colors.bg,
    '--surface': colors.surface,
    '--cream': colors.cream,
    '--line': colors.line,
    '--green': colors.green,
    '--green-soft': colors.greenSoft,
    '--font-heading': (FONT_STACKS[ui.theme.fontHeading] ?? FONT_STACKS.jakarta).stack,
    '--font-body': (FONT_STACKS[ui.theme.fontBody] ?? FONT_STACKS.jakarta).stack,
    '--font-display': (FONT_STACKS[ui.theme.fontAccent] ?? FONT_STACKS.fraunces).stack,
    '--card-radius': `${ui.theme.radius}px`,
    '--btn-radius':
      ui.theme.buttonShape === 'pill' ? '999px' : ui.theme.buttonShape === 'rounded' ? '12px' : '5px',
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [ui, setUi] = useState<SiteUI>(() => sanitizeSiteUI(DEFAULT_SITE_UI));
  const previewActive = useRef(false);
  const isEditorWindow =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/editor');

  // Load the published design from the server.
  useEffect(() => {
    let active = true;
    fetch('/api/ui', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ui?: unknown } | null) => {
        if (active && !previewActive.current && data?.ui) setUi(sanitizeSiteUI(data.ui));
      })
      .catch(() => {
        // Keep the default design if the request fails.
      });
    return () => {
      active = false;
    };
  }, []);

  // When the site runs inside the editor's preview frame, accept live draft updates.
  useEffect(() => {
    if (typeof window === 'undefined' || window.parent === window) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; ui?: unknown } | null;
      if (data && data.type === 'munchly:preview' && data.ui) {
        previewActive.current = true;
        setUi(sanitizeSiteUI(data.ui));
      }
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'munchly:preview-ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // The editor page itself keeps its own neutral look. The preview frame gets the theme.
  useEffect(() => {
    if (!isEditorWindow) applySiteUI(ui);
  }, [ui, isEditorWindow]);

  const t = useCallback(
    (key: string) => {
      const override = ui.text[key] ?? ui.buttons[key];
      if (typeof override === 'string' && override.trim()) return override;
      return TEXT_SLOT_BY_KEY[key]?.default ?? key;
    },
    [ui],
  );

  const value = useMemo(() => ({ ui, t }), [ui, t]);
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI() {
  return useContext(UIContext);
}
