import type { AdviceChatMessage, AdviceData, OwnerData, Role, StaffData } from './types';

// The Munchly server that can look up links from the Vercel team.
const RESOLVER_URL = (import.meta.env.VITE_MUNCHLY_API || 'https://munchly-delivery.vercel.app').replace(/\/+$/, '');

function timer(ms: number) {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => window.clearTimeout(id) };
}

// Clean the link the user typed and connect it to a Munchly website.
// Any link from the Vercel team works. The server finds the website that has the data.
export async function checkWebsite(input: string): Promise<string> {
  const raw = input.trim();
  if (!raw) throw new Error('Enter your website URL.');
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Enter a valid website URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Enter a valid website URL.');
  }
  const baseUrl = parsed.origin;

  const t = timer(30000);
  let res: Response;
  try {
    res = await fetch(`${RESOLVER_URL}/api/studio/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: baseUrl }),
      cache: 'no-store',
      signal: t.signal,
    });
  } catch {
    throw new Error('Could not reach Munchly. Check your connection and try again.');
  } finally {
    t.clear();
  }

  let data: { ok?: boolean; baseUrl?: string; error?: string } = {};
  try {
    data = (await res.json()) as { ok?: boolean; baseUrl?: string; error?: string };
  } catch {
    data = {};
  }
  if (!res.ok || !data.baseUrl) {
    throw new Error(data.error || 'That website did not answer. Check the URL and try again.');
  }
  return data.baseUrl;
}

export async function loginStudio(baseUrl: string, role: Role, password: string): Promise<void> {
  const t = timer(12000);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/studio/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, password }),
      signal: t.signal,
    });
  } catch {
    throw new Error('Could not reach the website. Check the URL and try again.');
  } finally {
    t.clear();
  }
  if (res.status === 401) throw new Error('Wrong password. Try again.');
  if (!res.ok) throw new Error('Sign-in failed. Please try again.');
}

// Ask the website's AI advisor for improvement ideas. Owner sign-in only.
export async function fetchAdvice(
  baseUrl: string,
  password: string,
  days: number,
  refresh = false,
): Promise<AdviceData> {
  const t = timer(40000);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/studio/advice?days=${days}&role=owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-studio-key': password },
      body: JSON.stringify({ site: baseUrl, refresh }),
      cache: 'no-store',
      signal: t.signal,
    });
  } catch {
    throw new Error('The AI took too long to answer. Check your connection and try again.');
  } finally {
    t.clear();
  }
  if (res.status === 401) throw new Error('Your sign-in is not valid for this website. Sign out and try again.');
  if (res.status === 403) throw new Error('AI advice is only for the owner sign-in.');
  if (!res.ok) {
    let message = '';
    try {
      const body = (await res.json()) as { error?: string };
      message = typeof body.error === 'string' ? body.error : '';
    } catch {
      message = '';
    }
    throw new Error(message || 'The AI could not analyse the data. Try again.');
  }
  try {
    return (await res.json()) as AdviceData;
  } catch {
    throw new Error('The AI sent an invalid reply. Try again.');
  }
}

// Ask a follow-up question about the website data. Owner sign-in only.
export async function sendAdviceChat(
  baseUrl: string,
  password: string,
  days: number,
  messages: AdviceChatMessage[],
): Promise<string> {
  const t = timer(40000);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/studio/advice/chat?days=${days}&role=owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-studio-key': password },
      body: JSON.stringify({ site: baseUrl, messages }),
      cache: 'no-store',
      signal: t.signal,
    });
  } catch {
    throw new Error('The AI took too long to answer. Check your connection and try again.');
  } finally {
    t.clear();
  }
  if (res.status === 401) throw new Error('Your sign-in is not valid for this website. Sign out and try again.');
  if (res.status === 403) throw new Error('AI advice is only for the owner sign-in.');
  if (!res.ok) {
    let message = '';
    try {
      const body = (await res.json()) as { error?: string };
      message = typeof body.error === 'string' ? body.error : '';
    } catch {
      message = '';
    }
    throw new Error(message || 'The AI could not answer. Try again.');
  }
  let data: { reply?: string } = {};
  try {
    data = (await res.json()) as { reply?: string };
  } catch {
    data = {};
  }
  if (typeof data.reply !== 'string' || !data.reply.trim()) {
    throw new Error('The AI sent an invalid reply. Try again.');
  }
  return data.reply;
}

export async function fetchAnalytics(
  baseUrl: string,
  password: string,
  role: Role,
  days: number,
): Promise<OwnerData | StaffData> {
  const t = timer(15000);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/studio/analytics?days=${days}&role=${role}`, {
      headers: { 'x-studio-key': password },
      cache: 'no-store',
      signal: t.signal,
    });
  } catch {
    throw new Error('Could not reach the website. Check your connection and try again.');
  } finally {
    t.clear();
  }
  if (res.status === 401) throw new Error('Your sign-in is not valid for this website. Sign out and try again.');
  if (!res.ok) throw new Error('The website could not load dashboard data. Try again.');
  try {
    return (await res.json()) as OwnerData | StaffData;
  } catch {
    throw new Error('The website sent an invalid reply. Try again.');
  }
}
