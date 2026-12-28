import { randomBytes, randomUUID, sign as cryptoSign } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { db } from './db.js';
import { type AddressRow, type UserRow, mapAddress, mapUser } from './serializers.js';
import { computeBill } from '../shared/pricing.js';
import { recordLogin } from './analytics.js';

export const SESSION_COOKIE = 'munchly_session';
type ProviderName = 'google' | 'microsoft' | 'apple';
type OAuthState = { provider: ProviderName; returnTo: string; createdAt: number };

const DEMO_PROFILES: Record<ProviderName, { name: string; email: string; phone: string }> = {
  google: { name: 'Aarav Sharma', email: 'aarav.sharma@munchly.demo', phone: '9876543210' },
  microsoft: { name: 'Meera Nair', email: 'meera.nair@munchly.demo', phone: '9812345678' },
  apple: { name: 'Kabir Verma', email: 'kabir.verma@munchly.demo', phone: '9900112233' },
};

function isProvider(value: unknown): value is ProviderName {
  return value === 'google' || value === 'microsoft' || value === 'apple';
}

// OAuth state is kept in the database instead of memory, because a serverless
// host can run the sign-in start and the callback on different instances.
async function saveOAuthState(state: string, provider: ProviderName, returnTo: string) {
  const now = Date.now();
  await db
    .prepare('DELETE FROM oauth_states WHERE created_at < ?')
    .run(new Date(now - 10 * 60 * 1000).toISOString());
  await db
    .prepare('INSERT INTO oauth_states (state, provider, return_to, created_at) VALUES (?, ?, ?, ?)')
    .run(state, provider, returnTo, new Date(now).toISOString());
}

async function takeOAuthState(state: string): Promise<OAuthState | null> {
  if (!state) return null;
  const row = (await db.prepare('SELECT * FROM oauth_states WHERE state = ?').get(state)) as
    | { state: string; provider: string; return_to: string; created_at: string }
    | undefined;
  if (!row) return null;
  await db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  return { provider: row.provider as ProviderName, returnTo: row.return_to, createdAt: Date.parse(row.created_at) || 0 };
}

function cleanEnv(name: string) {
  return (process.env[name] || '').trim();
}

export function isProviderConfigured(provider: ProviderName): boolean {
  if (provider === 'google') return Boolean(cleanEnv('GOOGLE_CLIENT_ID') && cleanEnv('GOOGLE_CLIENT_SECRET'));
  if (provider === 'microsoft') return Boolean(cleanEnv('MICROSOFT_CLIENT_ID') && cleanEnv('MICROSOFT_CLIENT_SECRET'));
  return Boolean(
    cleanEnv('APPLE_CLIENT_ID') && cleanEnv('APPLE_TEAM_ID') && cleanEnv('APPLE_KEY_ID') && cleanEnv('APPLE_PRIVATE_KEY'),
  );
}

function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  return value.slice(0, 500);
}

function withQuery(path: string, key: string, value: string) {
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

function getBaseUrl(req: Request) {
  const configured = cleanEnv('APP_BASE_URL');
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

async function getSessionUser(req: Request): Promise<UserRow | null> {
  const sid = req.cookies?.[SESSION_COOKIE] as string | undefined;
  if (!sid) return null;
  const session = (await db.prepare('SELECT * FROM sessions WHERE id = ?').get(sid)) as
    | { id: string; user_id: string; expires_at: string }
    | undefined;
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    return null;
  }
  return ((await db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id)) as UserRow | undefined) ?? null;
}

async function createSession(res: Response, userId: string) {
  const sid = randomBytes(36).toString('hex');
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(sid, userId, expires.toISOString());
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cleanEnv('COOKIE_SECURE') === 'true',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

async function getUserFavorites(userId: string) {
  const rows = (await db
    .prepare('SELECT item_type, ref_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId)) as unknown as { item_type: string; ref_id: string }[];
  return rows.map((f) => ({ itemType: f.item_type, refId: f.ref_id }));
}

async function addDefaultAddress(user: UserRow, phone: string): Promise<AddressRow> {
  const id = `addr_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO addresses (id, user_id, label, name, phone, line1, area, city, pincode, lat, lng, is_default, created_at)
       VALUES (?, ?, 'Home', ?, ?, '42, 12th Main Road', 'Indiranagar', 'Bengaluru', '560038', 12.9789, 77.6352, 1, ?)`,
    )
    .run(id, user.id, user.name, phone, new Date().toISOString());
  return (await db.prepare('SELECT * FROM addresses WHERE id = ?').get(id)) as unknown as AddressRow;
}

async function seedWelcomeOrder(user: UserRow, address: AddressRow) {
  const ids = ['dosa-masala', 'dosa-filter-coffee'];
  const placeholders = ids.map(() => '?').join(',');
  const menuRows = (await db.prepare(`SELECT * FROM menu_items WHERE id IN (${placeholders})`).all(...ids)) as unknown as {
    id: string;
    name: string;
    price: number;
    image: string;
    is_veg: number;
  }[];
  const items = ids
    .map((id) => menuRows.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => ({ id: m.id, name: m.name, price: m.price, image: m.image, isVeg: Boolean(m.is_veg), qty: 1 }));
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const bill = computeBill(subtotal, 'WELCOME50');
  const addressSnapshot = {
    label: address.label,
    name: address.name,
    phone: address.phone,
    line1: address.line1,
    area: address.area,
    city: address.city,
    pincode: address.pincode,
    lat: address.lat,
    lng: address.lng,
  };
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const orderId = `ord_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  await db
    .prepare(
      `INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee, platform_fee, gst, discount, total,
        coupon, address_json, payment_method, payment_status, payment_detail, status, eta_minutes,
        rider_name, rider_phone, rider_token, rider_lat, rider_lng, dest_lat, dest_lng, progress, tracking_mode, is_demo,
        created_at, updated_at
      ) VALUES (?, ?, 'r-dosa', 'Dosa Junction', ?, ?, ?, ?, ?, ?, ?, 'WELCOME50', ?, 'upi', 'paid', ?, 'delivered', 0,
        'Rohit Kulkarni', '+91 98450 11223', ?, ?, ?, ?, ?, 100, 'auto', 0, ?, ?)`,
    )
    .run(
      orderId, user.id, JSON.stringify(items), bill.subtotal, bill.deliveryFee, bill.platformFee, bill.gst, bill.discount, bill.total,
      JSON.stringify(addressSnapshot), `UPI • ${user.name.split(' ')[0].toLowerCase()}@okhdfcbank`, randomBytes(16).toString('hex'),
      address.lat, address.lng, address.lat, address.lng, twoDaysAgo, twoDaysAgo,
    );
}

async function ensureDemoUser(provider: ProviderName): Promise<UserRow> {
  const profile = DEMO_PROFILES[provider];
  let user = (await db.prepare('SELECT * FROM users WHERE email = ?').get(profile.email)) as UserRow | undefined;
  let isNew = false;
  if (!user) {
    const id = `usr_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await db
      .prepare('INSERT INTO users (id, name, email, avatar, provider, phone, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?)')
      .run(id, profile.name, profile.email, provider, profile.phone, new Date().toISOString());
    user = (await db.prepare('SELECT * FROM users WHERE id = ?').get(id)) as unknown as UserRow;
    isNew = true;
  }
  if (isNew) {
    const address = await addDefaultAddress(user, profile.phone);
    await seedWelcomeOrder(user, address);
  }
  return user;
}

async function upsertSocialUser(provider: ProviderName, email: string, name: string | null, avatar: string | null, phone: string | null = null): Promise<UserRow> {
  const cleanEmail = email.trim().toLowerCase();
  const existing = (await db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail)) as UserRow | undefined;
  if (existing) {
    if (avatar && avatar !== existing.avatar) {
      await db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, existing.id);
    }
    return (await db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id)) as unknown as UserRow;
  }
  const id = `usr_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const displayName = (name || cleanEmail.split('@')[0] || 'Foodie').trim();
  await db
    .prepare('INSERT INTO users (id, name, email, avatar, provider, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, displayName, cleanEmail, avatar, provider, phone, new Date().toISOString());
  return (await db.prepare('SELECT * FROM users WHERE id = ?').get(id)) as unknown as UserRow;
}

function base64url(value: string) {
  return Buffer.from(value).toString('base64url');
}

function makeAppleClientSecret() {
  const teamId = cleanEnv('APPLE_TEAM_ID');
  const keyId = cleanEnv('APPLE_KEY_ID');
  const clientId = cleanEnv('APPLE_CLIENT_ID');
  const privateKey = cleanEnv('APPLE_PRIVATE_KEY').replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const payload = base64url(
    JSON.stringify({ iss: teamId, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: clientId }),
  );
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign('sha256', Buffer.from(signingInput), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${signingInput}.${signature.toString('base64url')}`;
}

function buildAuthUrl(provider: ProviderName, state: string, redirectUri: string) {
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: cleanEnv('GOOGLE_CLIENT_ID'),
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
      access_type: 'offline',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }
  if (provider === 'microsoft') {
    const tenant = cleanEnv('MICROSOFT_TENANT') || 'common';
    const params = new URLSearchParams({
      client_id: cleanEnv('MICROSOFT_CLIENT_ID'),
      redirect_uri: redirectUri,
      response_type: 'code',
      response_mode: 'query',
      scope: 'openid profile email User.Read',
      state,
      prompt: 'select_account',
    });
    return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize?${params.toString()}`;
  }
  const params = new URLSearchParams({
    client_id: cleanEnv('APPLE_CLIENT_ID'),
    redirect_uri: redirectUri,
    response_type: 'code',
    response_mode: 'form_post',
    scope: 'name email',
    state,
  });
  return `https://appleid.apple.com/auth/authorize?${params.toString()}`;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length < 2) throw new Error('Invalid ID token');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function exchangeCode(provider: ProviderName, code: string, redirectUri: string, appleUserName?: string) {
  if (provider === 'google') {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cleanEnv('GOOGLE_CLIENT_ID'),
        client_secret: cleanEnv('GOOGLE_CLIENT_SECRET'),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) throw new Error(`Google token exchange failed: ${await tokenRes.text()}`);
    const token = (await tokenRes.json()) as { access_token: string };
    const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (!infoRes.ok) throw new Error(`Google profile fetch failed: ${await infoRes.text()}`);
    const info = (await infoRes.json()) as { email?: string; name?: string; picture?: string; email_verified?: boolean };
    if (!info.email) throw new Error('Google did not return an email');
    return { email: info.email, name: info.name ?? null, avatar: info.picture ?? null };
  }

  if (provider === 'microsoft') {
    const tenant = cleanEnv('MICROSOFT_TENANT') || 'common';
    const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cleanEnv('MICROSOFT_CLIENT_ID'),
        client_secret: cleanEnv('MICROSOFT_CLIENT_SECRET'),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        scope: 'openid profile email User.Read',
      }),
    });
    if (!tokenRes.ok) throw new Error(`Microsoft token exchange failed: ${await tokenRes.text()}`);
    const token = (await tokenRes.json()) as { access_token: string };
    const infoRes = await fetch('https://graph.microsoft.com/oidc/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (!infoRes.ok) throw new Error(`Microsoft profile fetch failed: ${await infoRes.text()}`);
    const info = (await infoRes.json()) as { email?: string; preferred_username?: string; name?: string; picture?: string };
    const email = info.email || info.preferred_username;
    if (!email) throw new Error('Microsoft did not return an email');
    return { email, name: info.name ?? null, avatar: info.picture ?? null };
  }

  const clientSecret = makeAppleClientSecret();
  const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cleanEnv('APPLE_CLIENT_ID'),
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) throw new Error(`Apple token exchange failed: ${await tokenRes.text()}`);
  const token = (await tokenRes.json()) as { id_token?: string };
  if (!token.id_token) throw new Error('Apple did not return an ID token');
  const payload = decodeJwtPayload(token.id_token);
  const email = (payload.email as string | undefined) || '';
  if (!email) throw new Error('Apple did not return an email');
  return { email, name: appleUserName ?? null, avatar: null };
}

export async function handleOAuthCallback(req: Request, res: Response) {
  const providerParam = req.params.provider;
  if (!isProvider(providerParam)) return res.redirect('/?auth_error=Unknown+sign-in+provider');
  const provider = providerParam;
  const source = req.method === 'POST' ? req.body : req.query;
  const state = typeof source.state === 'string' ? source.state : '';
  const saved = await takeOAuthState(state);
  const fallback = '/?auth_error=Sign-in+session+expired.+Please+try+again.';

  if (req.query.error || source.error) {
    return res.redirect(fallback);
  }
  if (!saved || saved.provider !== provider || Date.now() - saved.createdAt > 10 * 60 * 1000) {
    return res.redirect(fallback);
  }
  const code = typeof source.code === 'string' ? source.code : '';
  if (!code) return res.redirect(fallback);

  try {
    let appleUserName: string | undefined;
    if (provider === 'apple' && typeof source.user === 'string') {
      try {
        const appleUser = JSON.parse(source.user) as { name?: { firstName?: string; lastName?: string } };
        appleUserName = [appleUser.name?.firstName, appleUser.name?.lastName].filter(Boolean).join(' ') || undefined;
      } catch {
        appleUserName = undefined;
      }
    }
    const redirectUri = `${getBaseUrl(req)}/api/auth/${provider}/callback`;
    const profile = await exchangeCode(provider, code, redirectUri, appleUserName);
    const user = await upsertSocialUser(provider, profile.email, profile.name, profile.avatar);
    await createSession(res, user.id);
    await recordLogin(req, user.id, provider);
    return res.redirect(withQuery(saved.returnTo, 'signedin', '1'));
  } catch (error) {
    console.error('[auth] OAuth callback failed:', error instanceof Error ? error.message : error);
    return res.redirect('/?auth_error=Could+not+complete+sign-in.+Please+try+again.');
  }
}

export function registerAuthRoutes(app: Express) {
  app.get('/api/config', (_req, res) => {
    res.json({
      auth: {
        google: isProviderConfigured('google'),
        microsoft: isProviderConfigured('microsoft'),
        apple: isProviderConfigured('apple'),
      },
      paymentMode: cleanEnv('PAYMENT_MODE') || 'demo',
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.json({ user: null, favorites: [], addresses: [] });
    const addresses = (await db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
      .all(user.id)) as unknown as AddressRow[];
    return res.json({
      user: mapUser(user),
      favorites: await getUserFavorites(user.id),
      addresses: addresses.map(mapAddress),
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (sid) await db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/auth/:provider', async (req, res) => {
    const providerParam = req.params.provider;
    if (!isProvider(providerParam)) return res.status(404).json({ error: 'Unknown sign-in provider.' });
    const provider = providerParam;
    const returnTo = sanitizeReturnTo(req.query.returnTo);

    if (!isProviderConfigured(provider)) {
      // Working demo sign-in when real provider keys are not configured.
      const user = await ensureDemoUser(provider);
      await createSession(res, user.id);
      await recordLogin(req, user.id, provider);
      return res.redirect(withQuery(returnTo, 'signedin', '1'));
    }

    const state = randomBytes(20).toString('hex');
    await saveOAuthState(state, provider, returnTo);
    const redirectUri = `${getBaseUrl(req)}/api/auth/${provider}/callback`;
    return res.redirect(buildAuthUrl(provider, state, redirectUri));
  });

  app.post('/api/auth/:provider/callback', (req, res) => {
    void handleOAuthCallback(req, res);
  });
  app.get('/api/auth/:provider/callback', (req, res) => {
    void handleOAuthCallback(req, res);
  });
}

export { getSessionUser, sanitizeReturnTo };
