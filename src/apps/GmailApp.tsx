import React, { useState, useEffect, useCallback } from 'react';
import {
  Mail,
  Send,
  Inbox,
  FileText,
  Trash2,
  Star,
  Archive,
  RefreshCw,
  Search,
  Plus,
  ArrowLeft,
  Reply,
  ReplyAll,
  Forward,
  Paperclip,
  Download,
  AlertCircle,
  ExternalLink,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  UserPlus,
  LogOut,
  MailOpen,
  Tag,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import {
  googleApiFetch,
  loginAppAccount,
  registerAppAccount,
  getAppUserToken,
  clearAppUserToken,
} from '../core/authManager';
import { monitoredFetch } from '../core/logger';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

type MailMode = 'gmail' | 'app_mail';
type GmailFolder = 'INBOX' | 'SENT' | 'DRAFT' | 'SPAM' | 'TRASH' | 'ALL' | 'STARRED';

interface GmailMessageParsed {
  id: string;
  threadId: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
  labelIds: string[];
  unread: boolean;
  starred: boolean;
  attachments: Array<{ filename: string; mimeType: string; attachmentId: string; size: number }>;
}

interface GmailLabelItem {
  id: string;
  name: string;
  type: string;
}

function decodeBase64Url(input: string): string {
  if (!input) return '';
  try {
    const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function extractBodyAndAttachments(payload: any): {
  body: string;
  attachments: GmailMessageParsed['attachments'];
} {
  let plainBody = '';
  let htmlFallback = '';
  const attachments: GmailMessageParsed['attachments'] = [];

  const walk = (part: any) => {
    if (!part) return;
    if (part.filename && part.body?.attachmentId) {
      attachments.push({
        filename: part.filename,
        mimeType: part.mimeType || 'application/octet-stream',
        attachmentId: part.body.attachmentId,
        size: Number(part.body.size || 0),
      });
    }
    if (part.mimeType === 'text/plain' && part.body?.data && !plainBody) {
      plainBody = decodeBase64Url(part.body.data);
    } else if (part.mimeType === 'text/html' && part.body?.data && !htmlFallback) {
      htmlFallback = decodeBase64Url(part.body.data)
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    if (Array.isArray(part.parts)) {
      part.parts.forEach(walk);
    }
  };
  walk(payload);
  return { body: plainBody || htmlFallback, attachments };
}

function parseGmailMessage(msg: any): GmailMessageParsed {
  const headers: Array<{ name: string; value: string }> = msg.payload?.headers || [];
  const getH = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
  const { body, attachments } = extractBodyAndAttachments(msg.payload);
  const labelIds: string[] = msg.labelIds || [];

  return {
    id: msg.id,
    threadId: msg.threadId,
    from: getH('From'),
    to: getH('To'),
    cc: getH('Cc'),
    subject: getH('Subject') || '(No Subject)',
    date: getH('Date'),
    snippet: msg.snippet || '',
    body: body || msg.snippet || '',
    labelIds,
    unread: labelIds.includes('UNREAD'),
    starred: labelIds.includes('STARRED'),
    attachments,
  };
}

export const GmailApp: React.FC = () => {
  const {
    googleUser,
    googleToken,
    isTokenExpired,
    authLoading,
    authError,
    connectGoogle,
    disconnectGoogle,
    appUser,
    setAppUser,
    setBadgeCount,
    showToast,
  } = useDevice();

  const [mode, setMode] = useState<MailMode>('gmail');
  const [folder, setFolder] = useState<GmailFolder>('INBOX');
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [labels, setLabels] = useState<GmailLabelItem[]>([]);
  const [messages, setMessages] = useState<GmailMessageParsed[]>([]);
  const [threadMessages, setThreadMessages] = useState<GmailMessageParsed[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Compose State
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [composeAttachment, setComposeAttachment] = useState<{ name: string; type: string; base64: string } | null>(null);

  // Explicit Confirmation Modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    destructive: boolean;
    action: () => Promise<void>;
  } | null>(null);

  // App-Managed Local Mail State
  const [appDomain, setAppDomain] = useState('usavirtual.local');
  const [appMailMode, setAppMailMode] = useState<'login' | 'register'>('login');
  const [appFormUser, setAppFormUser] = useState('');
  const [appFormDisplay, setAppFormDisplay] = useState('');
  const [appFormPass, setAppFormPass] = useState('');
  const [appMessages, setAppMessages] = useState<any[]>([]);
  const [appFolder, setAppFolder] = useState<'inbox' | 'sent'>('inbox');
  const [appComposeOpen, setAppComposeOpen] = useState(false);

  useEffect(() => {
    fetch('/api/app-auth/config')
      .then((r) => r.json())
      .then((d) => {
        if (d.domain) setAppDomain(d.domain);
      })
      .catch(() => {});
  }, []);

  const fetchGmailMessages = useCallback(async () => {
    if (!googleToken) return;
    setLoading(true);
    setError(null);
    try {
      const labelFilter = selectedLabelId
        ? `labelIds=${encodeURIComponent(selectedLabelId)}`
        : folder === 'ALL'
        ? ''
        : `labelIds=${folder}`;
      const qParam = searchQuery.trim() ? `&q=${encodeURIComponent(searchQuery.trim())}` : '';
      const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20${
        labelFilter ? `&${labelFilter}` : ''
      }${qParam}`;

      const [listRes, labelsRes] = await Promise.all([
        googleApiFetch(listUrl),
        googleApiFetch('https://gmail.googleapis.com/gmail/v1/users/me/labels'),
      ]);

      const listData = await listRes.json();
      if (!listRes.ok) {
        throw new Error(listData.error?.message || `Gmail API error ${listRes.status}`);
      }

      if (labelsRes.ok) {
        const lblData = await labelsRes.json();
        setLabels((lblData.labels || []).filter((l: any) => l.type === 'user'));
      }

      const ids: Array<{ id: string }> = listData.messages || [];
      if (ids.length === 0) {
        setMessages([]);
        if (folder === 'INBOX') setBadgeCount('gmail', 0);
        return;
      }

      const details = await Promise.all(
        ids.slice(0, 15).map(async (m) => {
          const r = await googleApiFetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=full`
          );
          if (!r.ok) return null;
          const json = await r.json();
          return parseGmailMessage(json);
        })
      );

      const parsed = details.filter(Boolean) as GmailMessageParsed[];
      setMessages(parsed);
      if (folder === 'INBOX' && !searchQuery.trim() && !selectedLabelId) {
        setBadgeCount('gmail', parsed.filter((p) => p.unread).length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Gmail inbox');
    } finally {
      setLoading(false);
    }
  }, [googleToken, folder, selectedLabelId, searchQuery, setBadgeCount]);

  useEffect(() => {
    if (mode === 'gmail' && googleToken) {
      fetchGmailMessages();
    }
  }, [mode, googleToken, folder, selectedLabelId, fetchGmailMessages]);

  const openThread = async (msg: GmailMessageParsed) => {
    setSelectedThreadId(msg.threadId);
    setLoading(true);
    try {
      const res = await googleApiFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${msg.threadId}?format=full`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to load thread');
      const items = (data.messages || []).map(parseGmailMessage);
      setThreadMessages(items);

      // Mark unread messages as read
      for (const item of items) {
        if (item.unread) {
          await googleApiFetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}/modify`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
            }
          );
        }
      }
      setMessages((prev) =>
        prev.map((m) => (m.threadId === msg.threadId ? { ...m, unread: false } : m))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load thread');
    } finally {
      setLoading(false);
    }
  };

  const modifyLabels = async (
    messageId: string,
    addLabelIds: string[],
    removeLabelIds: string[]
  ) => {
    try {
      const res = await googleApiFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ addLabelIds, removeLabelIds }),
        }
      );
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error?.message || 'Failed to update labels');
      }
      await fetchGmailMessages();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gmail update failed');
    }
  };

  const buildRawMime = () => {
    const boundary = `----USAVirtualBoundary_${Date.now()}`;
    const headers = [
      `To: ${composeTo}`,
      composeCc ? `Cc: ${composeCc}` : '',
      `Subject: ${composeSubject || '(No Subject)'}`,
      'MIME-Version: 1.0',
    ].filter(Boolean);

    if (!composeAttachment) {
      return [...headers, 'Content-Type: text/plain; charset="UTF-8"', '', composeBody].join('\r\n');
    }

    return [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      composeBody,
      `--${boundary}`,
      `Content-Type: ${composeAttachment.type || 'application/octet-stream'}; name="${composeAttachment.name}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${composeAttachment.name}"`,
      '',
      composeAttachment.base64,
      `--${boundary}--`,
    ].join('\r\n');
  };

  const executeSendGmail = async () => {
    const raw = encodeBase64Url(buildRawMime());
    const payload: Record<string, string> = { raw };
    if (composeThreadId) payload.threadId = composeThreadId;

    const res = await googleApiFetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || 'Failed to send email');
    }
    setComposeOpen(false);
    setComposeTo('');
    setComposeCc('');
    setComposeSubject('');
    setComposeBody('');
    setComposeThreadId(undefined);
    setComposeAttachment(null);
    showToast('Email sent via Gmail');
    fetchGmailMessages();
  };

  const executeSaveDraft = async () => {
    const raw = encodeBase64Url(buildRawMime());
    const res = await googleApiFetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { raw, threadId: composeThreadId } }),
      }
    );
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error?.message || 'Failed to save draft');
    }
    setComposeOpen(false);
    showToast('Saved to Gmail Drafts');
    fetchGmailMessages();
  };

  const downloadAttachment = async (
    msgId: string,
    att: { filename: string; mimeType: string; attachmentId: string }
  ) => {
    try {
      const res = await googleApiFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgId}/attachments/${att.attachmentId}`
      );
      const data = await res.json();
      if (!res.ok || !data.data) throw new Error('Failed to fetch attachment');
      const b64 = data.data.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64);
      const arr = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const blob = new Blob([arr], { type: att.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Attachment download failed');
    }
  };

  const loadAppMessages = useCallback(async () => {
    const tok = getAppUserToken();
    if (!tok) return;
    const res = await monitoredFetch('/api/local-mail/messages', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const d = await res.json();
      setAppMessages(d.messages || []);
    }
  }, []);

  useEffect(() => {
    if (mode === 'app_mail' && appUser) {
      loadAppMessages();
    }
  }, [mode, appUser, loadAppMessages]);

  return (
    <div className="relative flex flex-col h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mode Switch Header */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900">
        <div className="flex items-center gap-1 bg-slate-200 dark:bg-slate-800 p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('gmail')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
              mode === 'gmail' ? 'bg-white dark:bg-slate-950 text-rose-500 shadow-sm' : 'text-slate-500'
            }`}
          >
            Gmail (OAuth)
          </button>
          <button
            type="button"
            onClick={() => setMode('app_mail')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
              mode === 'app_mail' ? 'bg-white dark:bg-slate-950 text-sky-500 shadow-sm' : 'text-slate-500'
            }`}
          >
            App Mail
          </button>
        </div>

        {mode === 'gmail' && googleUser && googleToken && (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] text-slate-400 truncate max-w-[130px]">{googleUser.email}</span>
            <button
              type="button"
              onClick={fetchGmailMessages}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              title="Refresh Inbox"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* GMAIL MODE */}
      {mode === 'gmail' && (
        <>
          {!googleUser || !googleToken || isTokenExpired ? (
            <div className="flex-1 overflow-y-auto android-scroll p-5 space-y-5">
              <div className="text-center space-y-2 pt-2">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
                  <Mail className="w-6 h-6" />
                </div>
                <h3 className="text-base font-display font-bold">
                  {isTokenExpired ? 'Gmail Session Expired' : 'Connect Your Gmail Account'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                  {isTokenExpired
                    ? `Your OAuth access token for ${googleUser?.email || 'Google'} expired. Reconnect to continue reading and sending email.`
                    : 'Sign in with official Google OAuth 2.0 to access Inbox, Sent, Drafts, Labels, Search, and Compose.'}
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="flex flex-col items-center gap-2.5">
                <GoogleSignInButton
                  onClick={() => connectGoogle(true).catch(() => {})}
                  loading={authLoading}
                  label={isTokenExpired ? 'Reconnect Google Account' : 'Sign in with Google'}
                />
                {googleUser && (
                  <button
                    type="button"
                    onClick={disconnectGoogle}
                    className="text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    Disconnect {googleUser.email}
                  </button>
                )}
              </div>

              {/* Official Google Account Creation Section */}
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2">
                <h4 className="text-xs font-semibold flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-sky-500" />
                  Need a New Google Account?
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Opens Google&apos;s official registration flow. Note: Google may require phone verification depending on region and security checks—this simulator never bypasses Google verification.
                </p>
                <a
                  href="https://accounts.google.com/signup"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-500 hover:underline"
                >
                  Open Official Google Registration <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-1.5">
                <p className="text-xs font-semibold">Or Create an App-Managed Account</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Use the &quot;App Mail&quot; tab above to register a local @{appDomain} mailbox (separate from Gmail).
                </p>
              </div>
            </div>
          ) : selectedThreadId ? (
            /* Conversation Thread Detail View */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedThreadId(null);
                    setThreadMessages([]);
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1">
                  {threadMessages[0] && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          modifyLabels(
                            threadMessages[0].id,
                            threadMessages[0].starred ? [] : ['STARRED'],
                            threadMessages[0].starred ? ['STARRED'] : []
                          )
                        }
                        className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
                        title="Star"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            threadMessages[0].starred ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          modifyLabels(threadMessages[0].id, [], ['INBOX']).then(() =>
                            setSelectedThreadId(null)
                          )
                        }
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                        title="Archive"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Move email to Trash?',
                            description: `Move "${threadMessages[0].subject}" to Gmail Trash?`,
                            confirmLabel: 'Move to Trash',
                            destructive: true,
                            action: async () => {
                              await modifyLabels(threadMessages[0].id, ['TRASH'], ['INBOX']);
                              setSelectedThreadId(null);
                            },
                          })
                        }
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-rose-400 cursor-pointer"
                        title="Trash"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto android-scroll p-3.5 space-y-4">
                {threadMessages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 bg-slate-50/70 dark:bg-slate-900/70"
                  >
                    <div>
                      <h4 className="text-sm font-semibold">{m.subject}</h4>
                      <div className="text-[11px] text-slate-500 mt-0.5 space-y-0.5">
                        <div className="truncate">From: {m.from}</div>
                        <div className="truncate">To: {m.to}</div>
                        <div>{m.date}</div>
                      </div>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                      {m.body}
                    </pre>
                    {m.attachments.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                        <p className="text-[10px] font-semibold text-slate-500">Attachments</p>
                        {m.attachments.map((att) => (
                          <button
                            key={att.attachmentId}
                            type="button"
                            onClick={() => downloadAttachment(m.id, att)}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-xs hover:bg-sky-500/20 cursor-pointer"
                          >
                            <span className="truncate">{att.filename}</span>
                            <Download className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setComposeTo(m.from);
                          setComposeCc('');
                          setComposeSubject(m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}`);
                          setComposeBody(`\n\n--- On ${m.date}, ${m.from} wrote ---\n${m.body}`);
                          setComposeThreadId(m.threadId);
                          setComposeOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Reply className="w-3 h-3" /> Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setComposeTo(m.from);
                          setComposeCc(m.cc);
                          setComposeSubject(m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}`);
                          setComposeBody(`\n\n--- On ${m.date}, ${m.from} wrote ---\n${m.body}`);
                          setComposeThreadId(m.threadId);
                          setComposeOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ReplyAll className="w-3 h-3" /> Reply All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setComposeTo('');
                          setComposeCc('');
                          setComposeSubject(`Fwd: ${m.subject}`);
                          setComposeBody(`\n\n--- Forwarded message ---\nFrom: ${m.from}\n${m.body}`);
                          setComposeThreadId(undefined);
                          setComposeOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Forward className="w-3 h-3" /> Forward
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Inbox & Folder List View */
            <div className="flex-1 flex flex-col overflow-hidden relative">
              {/* Search & Folder Bar */}
              <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    fetchGmailMessages();
                  }}
                  className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5"
                >
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search in mail..."
                    className="flex-1 bg-transparent text-xs focus:outline-none"
                  />
                </form>

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'INBOX', label: 'Inbox', icon: Inbox },
                      { id: 'STARRED', label: 'Starred', icon: Star },
                      { id: 'SENT', label: 'Sent', icon: Send },
                      { id: 'DRAFT', label: 'Drafts', icon: FileText },
                      { id: 'SPAM', label: 'Spam', icon: ShieldAlert },
                      { id: 'TRASH', label: 'Trash', icon: Trash2 },
                      { id: 'ALL', label: 'All Mail', icon: Mail },
                    ] as const
                  ).map((f) => {
                    const Icon = f.icon;
                    const active = folder === f.id && !selectedLabelId;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setSelectedLabelId(null);
                          setFolder(f.id);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-900 text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {f.label}
                      </button>
                    );
                  })}
                  {labels.map((lbl) => (
                    <button
                      key={lbl.id}
                      type="button"
                      onClick={() => setSelectedLabelId(lbl.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedLabelId === lbl.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-900 text-slate-500'
                      }`}
                    >
                      <Tag className="w-3 h-3" />
                      {lbl.name}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div className="m-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <div className="flex-1 overflow-y-auto android-scroll divide-y divide-slate-100 dark:divide-slate-800/80">
                {loading && messages.length === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
                    <span className="text-xs">Syncing Gmail...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No messages in {selectedLabelId || folder}.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`px-3.5 py-3 flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors ${
                        m.unread ? 'bg-sky-500/5' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openThread(m)}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              m.unread ? 'font-bold text-slate-900 dark:text-white' : 'font-medium text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {m.from.replace(/<[^>]+>/g, '').trim() || m.from}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {m.date ? new Date(m.date).toLocaleDateString() : ''}
                          </span>
                        </div>
                        <div
                          className={`text-xs truncate mt-0.5 ${
                            m.unread ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.subject}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">{m.snippet}</div>
                      </button>

                      <div className="flex flex-col items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            modifyLabels(
                              m.id,
                              m.starred ? [] : ['STARRED'],
                              m.starred ? ['STARRED'] : []
                            )
                          }
                          className="p-1 cursor-pointer"
                          title="Star"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              m.starred ? 'fill-amber-400 text-amber-400' : 'text-slate-500'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            modifyLabels(
                              m.id,
                              m.unread ? [] : ['UNREAD'],
                              m.unread ? ['UNREAD'] : []
                            )
                          }
                          className="p-1 text-slate-500 hover:text-sky-400 cursor-pointer"
                          title={m.unread ? 'Mark as read' : 'Mark as unread'}
                        >
                          <MailOpen className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Floating Compose Button */}
              <button
                type="button"
                onClick={() => {
                  setComposeTo('');
                  setComposeCc('');
                  setComposeSubject('');
                  setComposeBody('');
                  setComposeThreadId(undefined);
                  setComposeAttachment(null);
                  setComposeOpen(true);
                }}
                className="absolute right-4 bottom-4 px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Compose
              </button>
            </div>
          )}

          {/* Compose Modal */}
          {composeOpen && (
            <div className="absolute inset-0 z-40 bg-slate-950 flex flex-col p-3.5 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <h4 className="text-sm font-semibold">Compose Email</h4>
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <input
                type="email"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="To (recipient@example.com)"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
              />
              <input
                type="text"
                value={composeCc}
                onChange={(e) => setComposeCc(e.target.value)}
                placeholder="Cc (optional)"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
              />
              <input
                type="text"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
              />
              <textarea
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Write your message..."
                className="flex-1 p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs resize-none focus:outline-none"
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  {composeAttachment ? composeAttachment.name.slice(0, 16) : 'Attach'}
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const res = String(reader.result || '');
                        const base64 = res.split(',')[1] || '';
                        setComposeAttachment({ name: file.name, type: file.type, base64 });
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => executeSaveDraft().catch((e) => showToast(e.message))}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        open: true,
                        title: 'Send Email via Gmail?',
                        description: `Send "${composeSubject || '(No Subject)'}" to ${composeTo || 'recipient'} using ${googleUser?.email}?`,
                        confirmLabel: 'Send Email',
                        destructive: false,
                        action: executeSendGmail,
                      })
                    }
                    disabled={!composeTo.trim()}
                    className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* INDEPENDENT APP-MANAGED MAIL MODE */}
      {mode === 'app_mail' && (
        <div className="flex-1 flex flex-col overflow-hidden p-3.5 space-y-3">
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-600 dark:text-sky-300">
            <strong>App-Managed Local Mail (@{appDomain})</strong> — Independent local email infrastructure, separate from Google/Gmail.
          </div>

          {!appUser ? (
            <div className="space-y-3 pt-2">
              <div className="flex gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAppMailMode('login')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    appMailMode === 'login' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAppMailMode('register')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    appMailMode === 'register' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Create @{appDomain}
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const user =
                      appMailMode === 'register'
                        ? await registerAppAccount(appFormUser, appFormDisplay, appFormPass)
                        : await loginAppAccount(appFormUser, appFormPass);
                    setAppUser(user);
                    showToast(`Signed in to ${user.email}`);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Auth failed');
                  }
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  value={appFormUser}
                  onChange={(e) => setAppFormUser(e.target.value)}
                  placeholder={appMailMode === 'register' ? `Username (e.g. alex)` : `Email or username`}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none"
                />
                {appMailMode === 'register' && (
                  <input
                    type="text"
                    value={appFormDisplay}
                    onChange={(e) => setAppFormDisplay(e.target.value)}
                    placeholder="Display Name"
                    className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none"
                  />
                )}
                <input
                  type="password"
                  value={appFormPass}
                  onChange={(e) => setAppFormPass(e.target.value)}
                  placeholder="Password (min 8 chars)"
                  required
                  minLength={8}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {appMailMode === 'register' ? `Create @${appDomain} Account` : 'Sign In'}
                </button>
              </form>
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  {appUser.email}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAppComposeOpen(!appComposeOpen)}
                    className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-medium cursor-pointer"
                  >
                    Compose
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearAppUserToken();
                      setAppUser(null);
                      setAppMessages([]);
                    }}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                    title="Sign Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {appComposeOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const tok = getAppUserToken();
                    if (!tok) return;
                    const res = await monitoredFetch('/api/local-mail/send', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
                      body: JSON.stringify({ to: composeTo, subject: composeSubject, body: composeBody }),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      showToast(d.error || 'Failed to send');
                      return;
                    }
                    setAppComposeOpen(false);
                    setComposeTo('');
                    setComposeSubject('');
                    setComposeBody('');
                    loadAppMessages();
                    showToast('Local message delivered');
                  }}
                  className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2"
                >
                  <input
                    type="text"
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder={`To (user@${appDomain})`}
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Subject"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 text-xs focus:outline-none"
                  />
                  <textarea
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Message..."
                    rows={3}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 text-xs focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-medium cursor-pointer"
                  >
                    Send Local Mail
                  </button>
                </form>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAppFolder('inbox')}
                  className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                    appFolder === 'inbox' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  Inbox
                </button>
                <button
                  type="button"
                  onClick={() => setAppFolder('sent')}
                  className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                    appFolder === 'sent' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  Sent
                </button>
              </div>

              <div className="flex-1 overflow-y-auto android-scroll space-y-2">
                {appMessages
                  .filter((m) => m.folder === appFolder)
                  .map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>{appFolder === 'inbox' ? m.from : `To: ${m.to}`}</span>
                        <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                      </div>
                      <div className="text-xs font-semibold">{m.subject}</div>
                      <p className="text-[11px] text-slate-400 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {confirmState && (
        <ConfirmActionModal
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          destructive={confirmState.destructive}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            const fn = confirmState.action;
            setConfirmState(null);
            fn().catch((err) => showToast(err instanceof Error ? err.message : 'Action failed'));
          }}
        />
      )}
    </div>
  );
};
