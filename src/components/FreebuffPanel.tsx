import {
  AlertCircle,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileText,
  Folder,
  GitCommit,
  Loader2,
  MessageSquare,
  Rocket,
  Send,
  Sparkles,
  SquareTerminal,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { sanitizeSiteUI, type SiteUI } from '../../shared/site';

type SubTab = 'chat' | 'code' | 'terminal' | 'files';

interface AgentAction {
  tool: string;
  label: string;
  ok: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
  edits?: string[];
  uiChanged?: boolean;
  error?: boolean;
}

interface ProjectFile {
  path: string;
  size: number;
}

interface TerminalLine {
  id: string;
  kind: 'cmd' | 'out' | 'err';
  text: string;
}

interface Props {
  user: { id: string; name: string; email?: string } | null;
  authLoading: boolean;
  aiEnabled: boolean | null;
  githubEnabled: boolean | null;
  initialPrompt: string;
  ui: SiteUI;
  onUiChange: (ui: SiteUI) => void;
  openAuth: (reason: string) => void;
}

const CHAT_PROMPTS = [
  'Make it a dark luxury theme with gold accents',
  'Where is the order total calculated?',
  'List the files in src/pages',
  'Make all pizzas 20% cheaper',
  'Add a comment at the top of src/lib/format.ts',
];

let idCounter = 0;
function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  return `${(size / 1024).toFixed(1)} KB`;
}

const GREETING =
  'Hi, I am Freebuff. I can chat with you, read the site files, run safe terminal commands, change the design in the preview, and stage code edits. Ask me anything about the site.';

export default function FreebuffPanel({
  user,
  authLoading,
  aiEnabled,
  githubEnabled,
  initialPrompt,
  ui,
  onUiChange,
  openAuth,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'greeting', role: 'assistant', content: GREETING },
  ]);
  const [chatInput, setChatInput] = useState(initialPrompt || '');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [fileQuery, setFileQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileCache = useRef<Record<string, string>>({});
  const copiedTimer = useRef<number | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [editorLoading, setEditorLoading] = useState(false);
  const [staged, setStaged] = useState<Record<string, string>>({});
  const [commitMessage, setCommitMessage] = useState('');
  const [committing, setCommitting] = useState(false);
  const [commitNote, setCommitNote] = useState<{ text: string; error?: boolean; url?: string } | null>(null);

  const [termLines, setTermLines] = useState<TerminalLine[]>([
    { id: 'banner-1', kind: 'out', text: 'Freebuff terminal · project root · type help for commands' },
  ]);
  const [termInput, setTermInput] = useState('');
  const [termCwd, setTermCwd] = useState('');
  const [termBusy, setTermBusy] = useState(false);
  const [termHistory, setTermHistory] = useState<string[]>([]);
  const [termHistoryIndex, setTermHistoryIndex] = useState(-1);
  const termEndRef = useRef<HTMLDivElement>(null);
  const termInputRef = useRef<HTMLInputElement>(null);

  const stagedPaths = useMemo(() => Object.keys(staged).sort(), [staged]);
  const stagedCount = stagedPaths.length;

  const loadFiles = useCallback(async () => {
    if (filesLoading) return;
    setFilesLoading(true);
    setFilesError(null);
    try {
      const res = await api.get<{ files: ProjectFile[] }>('/api/studio/files');
      setFiles(res.files || []);
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : 'Could not load the project files.');
    } finally {
      setFilesLoading(false);
    }
  }, [filesLoading]);

  useEffect(() => {
    if (!user) return;
    if ((subTab === 'code' || subTab === 'terminal' || subTab === 'files') && files.length === 0 && !filesLoading) {
      void loadFiles();
    }
  }, [subTab, user, files.length, filesLoading, loadFiles]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, chatBusy]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [termLines, termBusy]);

  useEffect(() => {
    if (!initialPrompt) return;
    setChatInput(initialPrompt);
  }, [initialPrompt]);

  const requireSignIn = (reason: string) => {
    if (user) return true;
    openAuth(reason);
    return false;
  };

  /* --------------------------------- Chat --------------------------------- */

  const sendChat = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || chatBusy) return;
    if (!requireSignIn('Sign in to use Freebuff and publish changes.')) return;
    setChatError(null);
    const userMsg: ChatMessage = { id: newId('u'), role: 'user', content: text };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setChatInput('');
    setChatBusy(true);
    try {
      const history = nextMessages
        .filter((message) => !message.error)
        .slice(-12)
        .map((message) => ({ role: message.role, content: message.content }));
      const res = await api.post<{
        reply: string;
        ui: SiteUI | null;
        edits: Array<{ path: string; content: string }>;
        actions: AgentAction[];
      }>('/api/studio/agent', { messages: history, ui });
      const edits = res.edits || [];
      if (edits.length > 0) {
        setStaged((prev) => {
          const next = { ...prev };
          for (const edit of edits) next[edit.path] = edit.content;
          return next;
        });
      }
      let nextUi: SiteUI | null = null;
      if (res.ui) {
        nextUi = sanitizeSiteUI(res.ui);
        onUiChange(nextUi);
      }
      const assistant: ChatMessage = {
        id: newId('a'),
        role: 'assistant',
        content: res.reply || 'Done.',
        actions: res.actions || [],
        edits: edits.map((edit) => edit.path),
        uiChanged: Boolean(nextUi),
      };
      setMessages((prev) => [...prev, assistant]);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Freebuff failed. Please try again.');
    } finally {
      setChatBusy(false);
    }
  };

  /* ------------------------------ Files & Code ----------------------------- */

  const openFile = async (rel: string, target: 'files' | 'code') => {
    setSelectedFile(rel);
    setFileError(null);
    if (target === 'code') {
      setEditorPath(rel);
      setEditorLoading(true);
      try {
        let content = staged[rel] ?? fileCache.current[rel];
        if (content === undefined) {
          const res = await api.get<{ content: string }>(`/api/studio/file?path=${encodeURIComponent(rel)}`);
          content = res.content;
          fileCache.current[rel] = content;
        }
        setEditorText(content);
        setFileContent(content);
      } catch (error) {
        setEditorText('');
        setFileError(error instanceof Error ? error.message : 'Could not open the file.');
      } finally {
        setEditorLoading(false);
      }
      return;
    }
    setFileLoading(true);
    try {
      let content = fileCache.current[rel];
      if (content === undefined) {
        const res = await api.get<{ content: string }>(`/api/studio/file?path=${encodeURIComponent(rel)}`);
        content = res.content;
        fileCache.current[rel] = content;
      }
      setFileContent(content);
    } catch (error) {
      setFileContent('');
      setFileError(error instanceof Error ? error.message : 'Could not open the file.');
    } finally {
      setFileLoading(false);
    }
  };

  const stageEditor = () => {
    if (!editorPath) return;
    const original = fileCache.current[editorPath] ?? '';
    setStaged((prev) => {
      const next = { ...prev };
      if (editorText === original) delete next[editorPath];
      else next[editorPath] = editorText;
      return next;
    });
    setCommitNote(null);
  };

  const removeStaged = (rel: string) => {
    setStaged((prev) => {
      const next = { ...prev };
      delete next[rel];
      return next;
    });
    if (editorPath === rel) {
      setEditorText(fileCache.current[rel] ?? '');
    }
    setCommitNote(null);
  };

  const openStaged = async (rel: string) => {
    setSubTab('code');
    await openFile(rel, 'code');
  };

  const commitEdits = async () => {
    if (stagedCount === 0 || committing) return;
    if (!requireSignIn('Sign in to commit code changes.')) return;
    setCommitting(true);
    setCommitNote(null);
    try {
      const edits = stagedPaths.map((rel) => ({ path: rel, content: staged[rel] }));
      const res = await api.post<{ message: string; url?: string }>('/api/studio/commit', {
        edits,
        message: commitMessage,
      });
      for (const rel of stagedPaths) {
        fileCache.current[rel] = staged[rel];
        delete fileCache.current[rel];
      }
      setStaged({});
      setCommitMessage('');
      setCommitNote({ text: res.message || 'Committed. Vercel is deploying now.', url: res.url });
      setMessages((prev) => [
        ...prev,
        {
          id: newId('a'),
          role: 'assistant',
          content: `Committed ${stagedPaths.length} file${stagedPaths.length === 1 ? '' : 's'} to main. Vercel is deploying the new code now.`,
        },
      ]);
    } catch (error) {
      setCommitNote({
        text: error instanceof Error ? error.message : 'Could not commit the changes.',
        error: true,
      });
    } finally {
      setCommitting(false);
    }
  };

  const copyFile = async (rel: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedPath(rel);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedPath(null), 1400);
    } catch {
      // Clipboard may be blocked. Ignore.
    }
  };

  /* ------------------------------- Terminal ------------------------------- */

  const runCommand = async (raw?: string) => {
    const command = (raw ?? termInput).trim();
    if (!command || termBusy) return;
    if (command === 'clear' || command === 'cls') {
      setTermLines([]);
      setTermInput('');
      return;
    }
    if (!requireSignIn('Sign in to use the Freebuff terminal.')) return;
    setTermInput('');
    setTermHistory((prev) => [command, ...prev].slice(0, 40));
    setTermHistoryIndex(-1);
    setTermLines((prev) => [...prev, { id: newId('c'), kind: 'cmd', text: command }]);
    setTermBusy(true);
    try {
      const res = await api.post<{ output: string; cwd: string; error?: boolean }>('/api/studio/terminal', {
        command,
        cwd: termCwd,
      });
      setTermCwd(res.cwd || '');
      const lines = (res.output || '').split('\n');
      setTermLines((prev) => [
        ...prev,
        ...(res.output
          ? lines.map((line) => ({ id: newId('l'), kind: res.error ? ('err' as const) : ('out' as const), text: line }))
          : []),
      ]);
    } catch (error) {
      setTermLines((prev) => [
        ...prev,
        { id: newId('e'), kind: 'err', text: error instanceof Error ? error.message : 'Command failed.' },
      ]);
    } finally {
      setTermBusy(false);
      termInputRef.current?.focus();
    }
  };

  const onTerminalKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void runCommand();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (termHistory.length === 0) return;
      const next = Math.min(termHistory.length - 1, termHistoryIndex + 1);
      setTermHistoryIndex(next);
      setTermInput(termHistory[next] ?? '');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = termHistoryIndex - 1;
      if (next < 0) {
        setTermHistoryIndex(-1);
        setTermInput('');
      } else {
        setTermHistoryIndex(next);
        setTermInput(termHistory[next] ?? '');
      }
    }
  };

  /* --------------------------------- Render -------------------------------- */

  const filteredFiles = useMemo(() => {
    const query = fileQuery.trim().toLowerCase();
    if (!query) return files;
    return files.filter((file) => file.path.toLowerCase().includes(query));
  }, [files, fileQuery]);

  const editorDirty = editorPath ? editorText !== (fileCache.current[editorPath] ?? '') : false;
  const selectedPreview = selectedFile ? fileCache.current[selectedFile] ?? fileContent : '';
  const promptDisabled = !user || authLoading;

  const renderSignInWall = (text: string) => (
    <div className="fb-wall">
      <div className="fb-wall-icon">
        <Sparkles size={20} />
      </div>
      <strong>Sign in to use Freebuff</strong>
      <span>{text}</span>
      <button
        type="button"
        className="studio-btn studio-btn--primary"
        onClick={() => openAuth('Sign in to use Freebuff and publish changes.')}
      >
        Sign in
      </button>
    </div>
  );

  return (
    <div className="fb-root">
      <div className="fb-tabs" role="tablist" aria-label="Freebuff tools">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'chat'}
          className={`fb-tab ${subTab === 'chat' ? 'is-on' : ''}`}
          onClick={() => setSubTab('chat')}
        >
          <MessageSquare size={13} />
          Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'code'}
          className={`fb-tab ${subTab === 'code' ? 'is-on' : ''}`}
          onClick={() => setSubTab('code')}
        >
          <Code2 size={13} />
          Code
          {stagedCount > 0 ? <span className="fb-badge">{stagedCount}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'terminal'}
          className={`fb-tab ${subTab === 'terminal' ? 'is-on' : ''}`}
          onClick={() => setSubTab('terminal')}
        >
          <SquareTerminal size={13} />
          Terminal
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'files'}
          className={`fb-tab ${subTab === 'files' ? 'is-on' : ''}`}
          onClick={() => setSubTab('files')}
        >
          <FileText size={13} />
          Files
        </button>
        <span className="fb-status" title={githubEnabled ? 'Code deploy is set up' : 'Add GITHUB_TOKEN on Vercel to commit code'}>
          <span className={`studio-dot ${githubEnabled ? '' : 'fb-dot--off'}`} />
          Freebuff
        </span>
      </div>

      {aiEnabled === false ? (
        <div className="studio-ai-error fb-gap">
          Freebuff is not set up on this server yet. Add GEMINI_API_KEY in Vercel → Settings → Environment Variables,
          then redeploy.
        </div>
      ) : null}

      {/* Chat */}
      {subTab === 'chat' ? (
        <div className="fb-pane fb-chat-pane">
          <div className="fb-chat">
            {messages.map((message) => (
              <div key={message.id} className={`fb-msg fb-msg--${message.role} ${message.error ? 'is-error' : ''}`}>
                {message.role === 'assistant' ? (
                  <span className="fb-msg-avatar">
                    <Sparkles size={12} />
                  </span>
                ) : null}
                <div className="fb-msg-body">
                  <div className="fb-msg-text">{message.content}</div>
                  {message.actions && message.actions.length > 0 ? (
                    <div className="fb-actions">
                      {message.actions.map((action, index) => (
                        <span
                          key={`${message.id}-a-${index}`}
                          className={`fb-action ${action.ok ? 'is-ok' : 'is-fail'}`}
                        >
                          {action.ok ? <Check size={11} /> : <AlertCircle size={11} />}
                          {action.label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {message.edits && message.edits.length > 0 ? (
                    <div className="fb-edits">
                      {message.edits.map((rel) => (
                        <button key={rel} type="button" className="fb-edit-chip" onClick={() => void openStaged(rel)}>
                          <Code2 size={11} />
                          {rel}
                          <span>Open</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {message.uiChanged ? (
                    <div className="fb-note-line">
                      <Sparkles size={11} />
                      Preview updated. Press Publish to put the design on the live site.
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
            {chatBusy ? (
              <div className="fb-msg fb-msg--assistant fb-msg--typing">
                <span className="fb-msg-avatar">
                  <Sparkles size={12} />
                </span>
                <div className="fb-msg-body">
                  <div className="fb-typing" aria-label="Freebuff is working">
                    <span />
                    <span />
                    <span />
                    <em>Freebuff is working…</em>
                  </div>
                </div>
              </div>
            ) : null}
            <div ref={chatEndRef} />
          </div>

          {chatError ? <div className="studio-ai-error fb-gap">{chatError}</div> : null}

          {!user && !authLoading ? (
            <div className="studio-signin-box fb-gap">
              <span>Sign in to use Freebuff and publish changes to the live site.</span>
              <button
                type="button"
                className="studio-btn studio-btn--ghost"
                onClick={() => openAuth('Sign in to use Freebuff and publish changes.')}
              >
                Sign in
              </button>
            </div>
          ) : null}

          <div className="fb-prompts">
            {CHAT_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="studio-prompt"
                onClick={() => {
                  setChatInput(prompt);
                }}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="fb-composer">
            <textarea
              className="studio-input fb-chat-input"
              value={chatInput}
              rows={2}
              maxLength={1200}
              placeholder="Ask Freebuff to change the design, edit code, or explain the site…"
              onChange={(event) => setChatInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void sendChat();
                }
              }}
            />
            <button
              type="button"
              className="studio-btn studio-btn--primary fb-send"
              onClick={() => void sendChat()}
              disabled={chatBusy || promptDisabled || !chatInput.trim()}
              aria-label="Send message"
            >
              {chatBusy ? <Loader2 size={15} className="fb-spin" /> : <Send size={15} />}
            </button>
          </div>
        </div>
      ) : null}

      {/* Code */}
      {subTab === 'code' ? (
        <div className="fb-pane fb-code-pane">
          {!user && !authLoading ? (
            renderSignInWall('Code view and edits are for signed-in editors.')
          ) : (
            <>
              <div className="fb-toolbar">
                <div className="fb-file-pick">
                  <Folder size={13} />
                  <select
                    className="studio-select fb-select"
                    value={editorPath ?? ''}
                    onChange={(event) => {
                      if (event.target.value) void openFile(event.target.value, 'code');
                    }}
                  >
                    <option value="">Choose a file…</option>
                    {files.map((file) => (
                      <option key={file.path} value={file.path}>
                        {file.path}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="fb-select-caret" />
                </div>
                {editorPath ? (
                  <span className="fb-file-meta">{formatBytes(editorText.length)}</span>
                ) : null}
              </div>

              {filesLoading ? <div className="fb-loading"><Loader2 size={15} className="fb-spin" /> Loading files…</div> : null}
              {filesError ? <div className="studio-ai-error fb-gap">{filesError}</div> : null}
              {fileError ? <div className="studio-ai-error fb-gap">{fileError}</div> : null}

              {editorPath ? (
                <>
                  <div className="fb-editor-head">
                    <code>{editorPath}</code>
                    <div className="fb-editor-actions">
                      <button
                        type="button"
                        className="studio-btn studio-btn--ghost fb-mini"
                        onClick={() => void openFile(editorPath, 'code')}
                        disabled={editorLoading || !editorDirty}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="studio-btn studio-btn--primary fb-mini"
                        onClick={stageEditor}
                        disabled={editorLoading || !editorDirty}
                      >
                        Stage edit
                      </button>
                    </div>
                  </div>
                  {editorLoading ? (
                    <div className="fb-loading"><Loader2 size={15} className="fb-spin" /> Opening file…</div>
                  ) : (
                    <textarea
                      className="fb-editor fb-scroll"
                      spellCheck={false}
                      wrap="off"
                      value={editorText}
                      onChange={(event) => setEditorText(event.target.value)}
                      aria-label={`Code editor for ${editorPath}`}
                    />
                  )}
                </>
              ) : (
                <div className="fb-empty">
                  <Code2 size={22} />
                  <strong>View and edit the site code</strong>
                  <span>Pick a file above. Ask Freebuff in Chat to stage code changes too.</span>
                </div>
              )}

              <div className="fb-commit-box">
                <div className="fb-commit-head">
                  <span>
                    <GitCommit size={13} /> Staged changes
                  </span>
                  <em>{stagedCount}</em>
                </div>
                {stagedCount === 0 ? (
                  <p className="fb-hint">No staged edits yet. Stage an edit above, or ask Freebuff to change code.</p>
                ) : (
                  <>
                    <div className="fb-staged-list">
                      {stagedPaths.map((rel) => (
                        <div key={rel} className="fb-staged-row">
                          <button type="button" className="fb-staged-name" onClick={() => void openStaged(rel)}>
                            <Code2 size={12} />
                            {rel}
                          </button>
                          <button
                            type="button"
                            className="fb-icon-btn"
                            aria-label={`Remove staged edit for ${rel}`}
                            onClick={() => removeStaged(rel)}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="fb-commit-row">
                      <input
                        className="studio-input fb-commit-msg"
                        value={commitMessage}
                        maxLength={80}
                        placeholder="Commit note (optional)"
                        onChange={(event) => setCommitMessage(event.target.value)}
                      />
                      <button
                        type="button"
                        className="studio-btn studio-btn--primary fb-mini"
                        onClick={() => void commitEdits()}
                        disabled={committing || promptDisabled}
                      >
                        {committing ? <Loader2 size={13} className="fb-spin" /> : <Rocket size={13} />}
                        {committing ? 'Deploying…' : 'Commit & deploy'}
                      </button>
                    </div>
                    {githubEnabled === false ? (
                      <p className="fb-hint fb-hint--warn">
                        Code deploy is not set up. Add GITHUB_TOKEN in Vercel → Settings → Environment Variables, then
                        redeploy. Design changes still publish with Publish.
                      </p>
                    ) : (
                      <p className="fb-hint">
                        This commits the staged files to main on GitHub. Vercel then builds and deploys the live site.
                      </p>
                    )}
                  </>
                )}
                {commitNote ? (
                  <div className={`fb-commit-note ${commitNote.error ? 'is-error' : ''}`}>
                    {commitNote.text}
                    {commitNote.url ? (
                      <a href={commitNote.url} target="_blank" rel="noreferrer">
                        View commit
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* Terminal */}
      {subTab === 'terminal' ? (
        <div className="fb-pane fb-term-pane">
          {!user && !authLoading ? (
            renderSignInWall('The Freebuff terminal is for signed-in editors.')
          ) : (
            <>
              <div className="fb-term-head">
                <span className="fb-term-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span>freebuff terminal</span>
                <button
                  type="button"
                  className="fb-icon-btn"
                  aria-label="Clear terminal"
                  onClick={() => setTermLines([])}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div
                className="fb-term fb-scroll"
                onClick={() => termInputRef.current?.focus()}
                role="log"
                aria-label="Terminal output"
              >
                {termLines.map((line) => (
                  <div key={line.id} className={`fb-line fb-line--${line.kind}`}>
                    {line.kind === 'cmd' ? (
                      <>
                        <span className="fb-prompt">freebuff ~/{termCwd}</span>
                        <span className="fb-dollar">$</span>
                        <span>{line.text}</span>
                      </>
                    ) : (
                      line.text || '\u00a0'
                    )}
                  </div>
                ))}
                {termBusy ? (
                  <div className="fb-line fb-line--out fb-term-busy">
                    <Loader2 size={12} className="fb-spin" /> working…
                  </div>
                ) : null}
                <div className="fb-term-input-row">
                  <span className="fb-prompt">freebuff ~/{termCwd}</span>
                  <span className="fb-dollar">$</span>
                  <input
                    ref={termInputRef}
                    className="fb-term-input"
                    value={termInput}
                    spellCheck={false}
                    autoComplete="off"
                    aria-label="Terminal command"
                    placeholder="type help"
                    onChange={(event) => setTermInput(event.target.value)}
                    onKeyDown={onTerminalKey}
                    disabled={termBusy}
                  />
                </div>
                <div ref={termEndRef} />
              </div>
              <p className="fb-hint fb-term-hint">
                Safe read-only terminal: ls, cd, cat, grep, find, tree, wc, head, tail. Build commands run on Vercel
                after you deploy code.
              </p>
            </>
          )}
        </div>
      ) : null}

      {/* Files */}
      {subTab === 'files' ? (
        <div className="fb-pane fb-files-pane">
          {!user && !authLoading ? (
            renderSignInWall('The file viewer is for signed-in editors.')
          ) : (
            <>
              <div className="fb-search">
                <input
                  className="studio-input"
                  value={fileQuery}
                  placeholder="Filter files…"
                  onChange={(event) => setFileQuery(event.target.value)}
                />
                <span className="fb-file-meta">{filteredFiles.length} files</span>
              </div>
              {filesLoading ? <div className="fb-loading"><Loader2 size={15} className="fb-spin" /> Loading files…</div> : null}
              {filesError ? <div className="studio-ai-error fb-gap">{filesError}</div> : null}
              <div className="fb-files-split">
                <div className="fb-file-list fb-scroll">
                  {filteredFiles.map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      className={`fb-file-row ${selectedFile === file.path ? 'is-on' : ''}`}
                      onClick={() => void openFile(file.path, 'files')}
                    >
                      <FileText size={12} />
                      <span>{file.path}</span>
                    </button>
                  ))}
                  {!filesLoading && filteredFiles.length === 0 ? (
                    <div className="fb-hint fb-gap">No files match.</div>
                  ) : null}
                </div>
                <div className="fb-file-view">
                  {selectedFile ? (
                    <>
                      <div className="fb-view-head">
                        <code>{selectedFile}</code>
                        <div className="fb-editor-actions">
                          <button
                            type="button"
                            className="fb-icon-btn"
                            aria-label="Copy file content"
                            onClick={() => void copyFile(selectedFile, selectedPreview)}
                          >
                            {copiedPath === selectedFile ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                          <button
                            type="button"
                            className="studio-btn studio-btn--ghost fb-mini"
                            onClick={() => void openFile(selectedFile, 'code')}
                          >
                            <Code2 size={12} />
                            Edit
                          </button>
                        </div>
                      </div>
                      {fileLoading ? (
                        <div className="fb-loading"><Loader2 size={15} className="fb-spin" /> Opening file…</div>
                      ) : (
                        <pre className="fb-file-content fb-scroll">{selectedPreview}</pre>
                      )}
                    </>
                  ) : (
                    <div className="fb-empty">
                      <FileText size={22} />
                      <strong>View project files</strong>
                      <span>Pick a file on the left to read it here.</span>
                    </div>
                  )}
                  {fileError ? <div className="studio-ai-error">{fileError}</div> : null}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
