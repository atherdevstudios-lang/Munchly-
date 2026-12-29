import {
  Bot,
  ExternalLink,
  Monitor,
  MousePointerClick,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Type,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AuthModal from '../components/AuthModal';
import FreebuffPanel from '../components/FreebuffPanel';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import {
  COLOR_FIELDS,
  DEFAULT_SITE_UI,
  FONT_IDS,
  FONT_STACKS,
  TEXT_SLOTS,
  normalizeHex,
  sanitizeSiteUI,
  type ColorKey,
  type FontId,
  type SiteUI,
  type TextSlot,
} from '../../shared/site';

const LIVE_URL = 'https://munchly-delivery.vercel.app';
const VERCEL_URL = 'https://vercel.com/nexus-00c7/munchly-delivery';
// Keep this in sync with the media query in editor.css.
const NARROW_QUERY = '(max-width: 980px), (max-height: 600px)';

type Tab = 'freebuff' | 'colours' | 'style' | 'text' | 'buttons';
type PreviewPage = '/' | '/restaurants' | '/restaurant/dosa-junction';
type NarrowView = 'edit' | 'preview';

const TABS: Array<{ id: Tab; label: string; icon: typeof Bot }> = [
  { id: 'freebuff', label: 'Freebuff', icon: Bot },
  { id: 'colours', label: 'Colours', icon: Palette },
  { id: 'style', label: 'Style', icon: SlidersHorizontal },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'buttons', label: 'Buttons', icon: MousePointerClick },
];

function cloneUI(ui: SiteUI): SiteUI {
  return JSON.parse(JSON.stringify(ui)) as SiteUI;
}

// Insights can open the editor with a ready prompt: /editor?prompt=...
function readPromptFromLink(): string {
  if (typeof window === 'undefined') return '';
  try {
    const value = new URLSearchParams(window.location.search).get('prompt') || '';
    return value.replace(/\s+/g, ' ').trim().slice(0, 1200);
  } catch {
    return '';
  }
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => {
    setText(value);
  }, [value]);
  return (
    <div className="studio-color-row">
      <span className="studio-color-label">{label}</span>
      <div className="studio-color-controls">
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} />
        <input
          className="studio-input studio-hex"
          value={text}
          maxLength={7}
          spellCheck={false}
          aria-label={`${label} hex code`}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const hex = normalizeHex(next);
            if (hex) onChange(hex);
          }}
          onBlur={() => setText(value)}
        />
      </div>
    </div>
  );
}

function SlotField({
  slot,
  value,
  onChange,
}: {
  slot: TextSlot;
  value: string;
  onChange: (value: string) => void;
}) {
  const long = slot.max > 90;
  const changed = value !== slot.default;
  return (
    <label className="studio-field">
      <span className="studio-field-label">{slot.label}</span>
      {long ? (
        <textarea
          className="studio-input studio-textarea"
          style={{ minHeight: 64 }}
          rows={2}
          value={value}
          maxLength={slot.max}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          className="studio-input"
          value={value}
          maxLength={slot.max}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {changed ? <span className="studio-modified">Changed · default: {slot.default}</span> : null}
    </label>
  );
}

export default function Editor() {
  const { user, authLoading, openAuth } = useApp();
  const [published, setPublished] = useState<SiteUI | null>(null);
  const [draft, setDraft] = useState<SiteUI>(() => cloneUI(DEFAULT_SITE_UI));
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [githubEnabled, setGithubEnabled] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('freebuff');
  const [page, setPage] = useState<PreviewPage>('/');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [reloadKey, setReloadKey] = useState(0);
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(NARROW_QUERY).matches,
  );
  const [narrowView, setNarrowView] = useState<NarrowView>('preview');
  const [initialPrompt] = useState(readPromptFromLink);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get<{ ui: SiteUI; updatedAt: string | null; aiEnabled: boolean; githubEnabled?: boolean }>('/api/ui')
      .then((data) => {
        if (!active) return;
        const ui = sanitizeSiteUI(data.ui);
        setPublished(ui);
        setDraft(ui);
        setUpdatedAt(data.updatedAt);
        setAiEnabled(Boolean(data.aiEnabled));
        setGithubEnabled(Boolean(data.githubEnabled));
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Could not load the editor.');
      });
    return () => {
      active = false;
    };
  }, []);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(published ?? sanitizeSiteUI(DEFAULT_SITE_UI)),
    [draft, published],
  );

  const sendPreview = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'munchly:preview', ui: draft }, window.location.origin);
  }, [draft]);

  useEffect(() => {
    sendPreview();
  }, [sendPreview]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if ((event.data as { type?: string } | null)?.type === 'munchly:preview-ready') sendPreview();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendPreview]);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 5000);
    return () => window.clearTimeout(timer);
  }, [note]);

  const requireSignIn = (message: string) => {
    if (user) return true;
    openAuth(message);
    return false;
  };

  const setColor = (key: ColorKey, hex: string) => {
    setDraft((prev) => ({
      ...prev,
      theme: { ...prev.theme, colors: { ...prev.theme.colors, [key]: hex } },
    }));
  };

  const setTheme = <K extends keyof SiteUI['theme']>(key: K, value: SiteUI['theme'][K]) => {
    setDraft((prev) => ({ ...prev, theme: { ...prev.theme, [key]: value } }));
  };

  const setSlot = (slot: TextSlot, value: string) => {
    const next = value.slice(0, slot.max);
    setDraft((prev) => {
      const bucket = { ...(slot.isButton ? prev.buttons : prev.text) };
      const trimmed = next.trim();
      if (!trimmed || trimmed === slot.default) delete bucket[slot.key];
      else bucket[slot.key] = next;
      return slot.isButton ? { ...prev, buttons: bucket } : { ...prev, text: bucket };
    });
  };

  const slotValue = (slot: TextSlot) =>
    (slot.isButton ? draft.buttons[slot.key] : draft.text[slot.key]) ?? slot.default;

  const discard = () => {
    if (!published) return;
    setDraft(cloneUI(published));
    setNote(null);
  };

  const resetToDefault = () => {
    setDraft(sanitizeSiteUI(DEFAULT_SITE_UI));
    setNote({ text: 'Default design loaded into the preview. Publish to make it live.' });
  };

  const publish = async () => {
    if (!requireSignIn('Sign in to publish changes to the live site.')) return;
    if (publishing || !dirty) return;
    setPublishing(true);
    setNote(null);
    try {
      const res = await api.put<{ ui: SiteUI; updatedAt: string }>('/api/ui', { ui: draft });
      const ui = sanitizeSiteUI(res.ui);
      setPublished(ui);
      setDraft(ui);
      setUpdatedAt(res.updatedAt);
      setReloadKey((key) => key + 1);
      setNote({ text: 'Published. The live site on Vercel is updated.' });
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : 'Could not publish. Please try again.',
        error: true,
      });
    } finally {
      setPublishing(false);
    }
  };

  const textGroups = useMemo(() => {
    const groups: Array<{ name: string; slots: TextSlot[] }> = [];
    for (const slot of TEXT_SLOTS) {
      if (slot.isButton) continue;
      let group = groups.find((item) => item.name === slot.group);
      if (!group) {
        group = { name: slot.group, slots: [] };
        groups.push(group);
      }
      group.slots.push(slot);
    }
    return groups;
  }, []);

  const buttonSlots = useMemo(() => TEXT_SLOTS.filter((slot) => slot.isButton), []);

  const statusText = dirty ? 'Unpublished changes' : published ? 'Live on Vercel' : 'Loading…';

  return (
    <div className={`studio-shell ${tab === 'freebuff' ? 'is-freebuff' : ''} ${narrow ? `is-narrow is-${narrowView}` : ''}`}>
      <header className="studio-top">
        <div className="studio-top-left">
          <span className="studio-brand">
            Munchly <strong>Studio</strong>
          </span>
          <span className="studio-pill">UI editor</span>
          <span className="studio-hint">{statusText}</span>
        </div>
        <div className="studio-top-right">
          <a
            className="studio-link"
            href={`${LIVE_URL}${page}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Open live site"
            title="Open live site"
          >
            <ExternalLink size={14} />
            <span className="studio-link-label">Open live site</span>
          </a>
          <a className="studio-link" href={VERCEL_URL} target="_blank" rel="noreferrer" aria-label="Vercel" title="Vercel">
            <ExternalLink size={14} />
            <span className="studio-link-label">Vercel</span>
          </a>
          {authLoading ? null : user ? (
            <span className="studio-user">
              <span className="studio-dot" />
              <span className="studio-user-name">{user.name}</span>
            </span>
          ) : (
            <button
              type="button"
              className="studio-btn studio-btn--ghost"
              onClick={() => openAuth('Sign in to use the AI designer and publish changes.')}
            >
              Sign in
            </button>
          )}
          <button type="button" className="studio-btn studio-btn--ghost" onClick={discard} disabled={!dirty || publishing}>
            <Undo2 size={14} />
            Discard
          </button>
          <button
            type="button"
            className="studio-btn studio-btn--primary"
            onClick={() => void publish()}
            disabled={publishing || !published || !dirty}
          >
            {publishing ? 'Publishing…' : user ? 'Publish' : 'Sign in to publish'}
          </button>
        </div>
      </header>

      {note ? <div className={`studio-note ${note.error ? 'studio-note--error' : ''}`}>{note.text}</div> : null}

      {narrow ? (
        <div className="studio-mode-bar" role="tablist" aria-label="Editor view">
          <div className="studio-seg studio-seg--wide">
            <button
              type="button"
              role="tab"
              aria-selected={narrowView === 'edit'}
              className={narrowView === 'edit' ? 'is-on' : ''}
              onClick={() => setNarrowView('edit')}
            >
              Edit design
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={narrowView === 'preview'}
              className={narrowView === 'preview' ? 'is-on' : ''}
              onClick={() => setNarrowView('preview')}
            >
              Preview site
            </button>
          </div>
        </div>
      ) : null}

      <div className="studio-body">
        <aside className="studio-panel">
          <div className="studio-tabs" role="tablist" aria-label="Editor sections">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`studio-tab ${tab === item.id ? 'is-on' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={14} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className={`studio-pane ${tab === 'freebuff' ? 'is-freebuff' : ''}`}>
            {loadError ? <div className="studio-ai-error">{loadError}</div> : null}

            {tab === 'freebuff' ? (
              <FreebuffPanel
                user={user}
                authLoading={authLoading}
                aiEnabled={aiEnabled}
                githubEnabled={githubEnabled}
                initialPrompt={initialPrompt}
                ui={draft}
                onUiChange={(next) => setDraft(sanitizeSiteUI(next))}
                openAuth={openAuth}
              />
            ) : (
              <div className="studio-pane-in" key={tab}>
            {tab === 'colours' ? (
              <div className="studio-group">
                {COLOR_FIELDS.map((field) => (
                  <ColorRow
                    key={field.key}
                    label={field.label}
                    value={draft.theme.colors[field.key]}
                    onChange={(hex) => setColor(field.key, hex)}
                  />
                ))}
              </div>
            ) : null}

            {tab === 'style' ? (
              <>
                <label className="studio-field">
                  <span className="studio-field-label">Brand name</span>
                  <input
                    className="studio-input"
                    value={draft.brand.name}
                    maxLength={24}
                    onChange={(event) => setDraft((prev) => ({ ...prev, brand: { name: event.target.value } }))}
                  />
                  <span className="studio-hint">Shown in the logo and footer.</span>
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">Headings font</span>
                  <select
                    className="studio-select"
                    value={draft.theme.fontHeading}
                    onChange={(event) => setTheme('fontHeading', event.target.value as FontId)}
                  >
                    {FONT_IDS.map((id) => (
                      <option key={id} value={id}>
                        {FONT_STACKS[id].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">Body font</span>
                  <select
                    className="studio-select"
                    value={draft.theme.fontBody}
                    onChange={(event) => setTheme('fontBody', event.target.value as FontId)}
                  >
                    {FONT_IDS.map((id) => (
                      <option key={id} value={id}>
                        {FONT_STACKS[id].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">Accent font (italic highlights)</span>
                  <select
                    className="studio-select"
                    value={draft.theme.fontAccent}
                    onChange={(event) => setTheme('fontAccent', event.target.value as FontId)}
                  >
                    {FONT_IDS.map((id) => (
                      <option key={id} value={id}>
                        {FONT_STACKS[id].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">
                    Card roundness <em>{draft.theme.radius}px</em>
                  </span>
                  <input
                    type="range"
                    className="studio-range"
                    min={0}
                    max={40}
                    step={1}
                    value={draft.theme.radius}
                    onChange={(event) => setTheme('radius', Number(event.target.value))}
                  />
                </label>
                <div className="studio-field">
                  <span className="studio-field-label">Button shape</span>
                  <div className="studio-seg studio-seg--wide">
                    {(['pill', 'rounded', 'square'] as const).map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        className={draft.theme.buttonShape === shape ? 'is-on' : ''}
                        onClick={() => setTheme('buttonShape', shape)}
                      >
                        {shape}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="studio-btn studio-btn--ghost" onClick={resetToDefault}>
                  <RotateCcw size={14} />
                  Reset design to default
                </button>
              </>
            ) : null}

            {tab === 'text'
              ? textGroups.map((group) => (
                  <div className="studio-group" key={group.name}>
                    <h3 className="studio-group-title">{group.name}</h3>
                    {group.slots.map((slot) => (
                      <SlotField
                        key={slot.key}
                        slot={slot}
                        value={slotValue(slot)}
                        onChange={(value) => setSlot(slot, value)}
                      />
                    ))}
                  </div>
                ))
              : null}

            {tab === 'buttons' ? (
              <div className="studio-group">
                <h3 className="studio-group-title">Button and link labels</h3>
                {buttonSlots.map((slot) => (
                  <SlotField
                    key={slot.key}
                    slot={slot}
                    value={slotValue(slot)}
                    onChange={(value) => setSlot(slot, value)}
                  />
                ))}
              </div>
            ) : null}
              </div>
            )}
          </div>
        </aside>

        <section className="studio-preview" aria-label="Live preview">
          <div className="studio-preview-bar">
            <div className="studio-seg" role="group" aria-label="Preview page">
              <button type="button" className={page === '/' ? 'is-on' : ''} onClick={() => setPage('/')}>
                Home
              </button>
              <button
                type="button"
                className={page === '/restaurants' ? 'is-on' : ''}
                onClick={() => setPage('/restaurants')}
              >
                Restaurants
              </button>
              <button
                type="button"
                className={page === '/restaurant/dosa-junction' ? 'is-on' : ''}
                onClick={() => setPage('/restaurant/dosa-junction')}
              >
                Menu
              </button>
            </div>
            <div className="studio-seg studio-seg--device" role="group" aria-label="Preview size">
              <button type="button" className={device === 'desktop' ? 'is-on' : ''} onClick={() => setDevice('desktop')}>
                <Monitor size={13} />
                Desktop
              </button>
              <button type="button" className={device === 'mobile' ? 'is-on' : ''} onClick={() => setDevice('mobile')}>
                <Smartphone size={13} />
                Mobile
              </button>
            </div>
            <span className="studio-preview-url">
              {LIVE_URL.replace('https://', '')}
              {page}
            </span>
          </div>
          <div className="studio-preview-stage">
            <div className={`studio-frame-wrap ${device === 'mobile' ? 'is-mobile' : ''}`}>
              <iframe
                key={`${page}-${reloadKey}`}
                ref={iframeRef}
                src={page}
                title="Website preview"
                className="studio-frame"
                onLoad={sendPreview}
              />
            </div>
          </div>
        </section>
      </div>

      <AuthModal />
    </div>
  );
}
