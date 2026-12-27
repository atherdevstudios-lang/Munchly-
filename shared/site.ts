// Shared description of everything the visual editor and AI may change.
// It covers only the look and visible copy of the site, never backend logic or data.

export type ButtonShape = 'pill' | 'rounded' | 'square';

export const FONT_STACKS = {
  jakarta: {
    label: 'Plus Jakarta Sans (modern sans)',
    stack: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  fraunces: {
    label: 'Fraunces (soft serif)',
    stack: "'Fraunces Variable', 'Fraunces', Georgia, 'Times New Roman', serif",
  },
  system: {
    label: 'System sans',
    stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  georgia: {
    label: 'Georgia (classic serif)',
    stack: "Georgia, 'Times New Roman', serif",
  },
  garamond: {
    label: 'Garamond (elegant serif)',
    stack: "Garamond, 'Palatino Linotype', Georgia, serif",
  },
  trebuchet: {
    label: 'Trebuchet (rounded sans)',
    stack: "'Trebuchet MS', 'Segoe UI', sans-serif",
  },
  palatino: {
    label: 'Palatino (book serif)',
    stack: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
  },
  verdana: {
    label: 'Verdana (wide sans)',
    stack: 'Verdana, Geneva, Tahoma, sans-serif',
  },
  mono: {
    label: 'Monospace',
    stack: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  },
} as const;

export type FontId = keyof typeof FONT_STACKS;
export const FONT_IDS = Object.keys(FONT_STACKS) as FontId[];

export const COLOR_FIELDS = [
  { key: 'primary', label: 'Brand colour', default: '#ff532e' },
  { key: 'primaryDark', label: 'Dark brand colour', default: '#e4411d' },
  { key: 'primarySoft', label: 'Soft brand background', default: '#fff0e9' },
  { key: 'ink', label: 'Main text', default: '#1f1b16' },
  { key: 'inkSoft', label: 'Secondary text', default: '#4d453c' },
  { key: 'muted', label: 'Muted text', default: '#7a6f64' },
  { key: 'bg', label: 'Page background', default: '#fffdfb' },
  { key: 'surface', label: 'Cards and panels', default: '#ffffff' },
  { key: 'cream', label: 'Cream tint', default: '#fff9f4' },
  { key: 'line', label: 'Border lines', default: '#efe5db' },
  { key: 'green', label: 'Green accent', default: '#1b7a56' },
  { key: 'greenSoft', label: 'Soft green', default: '#e8f6ef' },
] as const;

export type ColorKey = (typeof COLOR_FIELDS)[number]['key'];
export type ThemeColors = Record<ColorKey, string>;

export interface SiteTheme {
  colors: ThemeColors;
  fontHeading: FontId;
  fontBody: FontId;
  fontAccent: FontId;
  radius: number;
  buttonShape: ButtonShape;
}

// Display-only overrides for restaurant and menu details. They change what visitors
// see on the site. They never change the catalog tables, orders or the backend.
export interface RestaurantPatch {
  name?: string;
  tagline?: string;
  area?: string;
  offer?: string;
  image?: string;
  priceForTwo?: number;
  deliveryTime?: number;
}

export interface DishPatch {
  name?: string;
  description?: string;
  price?: number;
  image?: string;
}

export interface SiteContent {
  restaurants: Record<string, RestaurantPatch>;
  dishes: Record<string, DishPatch>;
  images: Record<string, string>;
}

// Ids that really exist in the catalog. The server fills this in before saving.
export interface ContentCatalog {
  restaurantIds: string[];
  dishIds: string[];
}

export interface SiteUI {
  theme: SiteTheme;
  brand: { name: string };
  text: Record<string, string>;
  buttons: Record<string, string>;
  content: SiteContent;
}

export interface TextSlot {
  key: string;
  label: string;
  group: string;
  isButton?: boolean;
  max: number;
  default: string;
}

export const TEXT_SLOTS: TextSlot[] = [
  // Top banner
  { key: 'banner.text', label: 'Offer banner line', group: 'Top banner', max: 160, default: 'Get 50% OFF up to ₹100 on your feast with code WELCOME50' },
  { key: 'banner.extra', label: 'Banner second line', group: 'Top banner', max: 80, default: 'Free delivery above ₹499' },

  // Navigation
  { key: 'nav.deliveringTo', label: 'Location small label', group: 'Navigation', max: 40, default: 'Delivering to' },
  { key: 'nav.location', label: 'Delivery city and area', group: 'Navigation', max: 60, default: 'Indiranagar, Bengaluru' },
  { key: 'nav.home', label: 'Home link', group: 'Navigation', max: 24, default: 'Home' },
  { key: 'nav.restaurants', label: 'Restaurants link', group: 'Navigation', max: 24, default: 'Restaurants' },
  { key: 'nav.favourites', label: 'Favourites link', group: 'Navigation', max: 24, default: 'Favourites' },
  { key: 'nav.orders', label: 'Orders link', group: 'Navigation', max: 24, default: 'Orders' },
  { key: 'nav.cartLabel', label: 'Cart small label', group: 'Navigation', max: 24, default: 'Your cart' },

  // Home page
  { key: 'home.badge', label: 'Hero badge', group: 'Home page', max: 80, default: 'Now delivering across Bengaluru' },
  { key: 'home.hero.title1', label: 'Hero headline line 1', group: 'Home page', max: 60, default: 'Craving something' },
  { key: 'home.hero.em', label: 'Hero highlighted word', group: 'Home page', max: 40, default: 'delicious?' },
  { key: 'home.hero.title2', label: 'Hero headline line 2', group: 'Home page', max: 80, default: "It's at your door in minutes." },
  { key: 'home.hero.lead', label: 'Hero paragraph', group: 'Home page', max: 260, default: 'From crispy dosas to midnight brownies, order from the best kitchens near you. Then watch your rider arrive live.' },
  { key: 'home.searchPlaceholder', label: 'Search placeholder', group: 'Home page', max: 60, default: 'Search dishes or kitchens…' },
  { key: 'home.popular', label: 'Popular label', group: 'Home page', max: 20, default: 'Popular:' },
  { key: 'home.proofTitle', label: 'Social proof title', group: 'Home page', max: 60, default: '10k+ happy foodies' },
  { key: 'home.proofSub', label: 'Social proof subtitle', group: 'Home page', max: 80, default: 'Rated 4.8 on average this month' },
  { key: 'home.floatRatingTitle', label: 'Rating card title', group: 'Home page', max: 20, default: '4.8 / 5' },
  { key: 'home.floatRatingSub', label: 'Rating card subtitle', group: 'Home page', max: 40, default: '10k+ food lovers' },
  { key: 'home.floatDeliveryTitle', label: 'Delivery card title', group: 'Home page', max: 30, default: '24 min average' },
  { key: 'home.floatDeliverySub', label: 'Delivery card subtitle', group: 'Home page', max: 50, default: 'Hot food, tracked live' },
  { key: 'home.offerNum', label: 'Offer badge number', group: 'Home page', max: 10, default: '50%' },
  { key: 'home.offerText', label: 'Offer badge text', group: 'Home page', max: 30, default: 'OFF your feast' },
  { key: 'home.floatPill', label: 'Areas pill', group: 'Home page', max: 60, default: 'Indiranagar · Koramangala · HSR' },
  { key: 'home.offersEyebrow', label: 'Offers eyebrow', group: 'Home page', max: 40, default: 'Offers for you' },
  { key: 'home.offersTitle', label: 'Offers heading', group: 'Home page', max: 80, default: 'Good food. Better deals.' },
  { key: 'home.offersSub', label: 'Offers helper text', group: 'Home page', max: 120, default: 'Tap a card to copy the code, then apply it in your cart.' },
  { key: 'home.suggestionsEyebrow', label: 'Suggestions eyebrow', group: 'Home page', max: 40, default: 'Smart picks' },
  { key: 'home.suggestionsFallbackSub', label: 'Suggestions subtitle fallback', group: 'Home page', max: 100, default: 'Handpicked by food lovers in Bengaluru' },
  { key: 'home.personalizedPill', label: 'Personalised pill', group: 'Home page', max: 60, default: 'Based on your past orders' },
  { key: 'home.restaurantsEyebrow', label: 'Restaurants eyebrow', group: 'Home page', max: 40, default: 'Popular near you' },
  { key: 'home.restaurantsTitle', label: 'Restaurants heading', group: 'Home page', max: 80, default: 'Kitchens worth craving' },
  { key: 'home.favouritesEyebrow', label: 'Favourites CTA eyebrow', group: 'Home page', max: 40, default: 'Save it for later' },
  { key: 'home.favouritesTitle', label: 'Favourites CTA heading', group: 'Home page', max: 100, default: 'Found something you love? Tap the heart.' },
  { key: 'home.favouritesText', label: 'Favourites CTA paragraph', group: 'Home page', max: 180, default: 'Your favourite kitchens and dishes stay in one place, ready for your next craving.' },

  // Restaurants page
  { key: 'restaurants.eyebrow', label: 'Page eyebrow', group: 'Restaurants page', max: 50, default: 'Explore Bengaluru' },
  { key: 'restaurants.title', label: 'Page heading', group: 'Restaurants page', max: 80, default: 'Find your next favourite meal.' },
  { key: 'restaurants.subtitle', label: 'Page paragraph', group: 'Restaurants page', max: 200, default: 'Eight great kitchens, hundreds of cravings. Filter by cuisine, rating or delivery time.' },
  { key: 'restaurants.searchPlaceholder', label: 'Search placeholder', group: 'Restaurants page', max: 60, default: 'Search restaurants, cuisines or areas…' },

  // Footer
  { key: 'footer.tagline', label: 'Footer tagline', group: 'Footer', max: 160, default: 'Great food from the kitchens you love, tracked live to your door.' },
  { key: 'footer.city', label: 'Footer city pill', group: 'Footer', max: 60, default: 'Now serving Bengaluru' },
  { key: 'footer.copyright', label: 'Copyright line', group: 'Footer', max: 80, default: 'Made with care in Bengaluru.' },

  // Buttons
  { key: 'btn.findFood', label: 'Hero search button', group: 'Buttons', isButton: true, max: 30, default: 'Find food' },
  { key: 'btn.signIn', label: 'Sign in button', group: 'Buttons', isButton: true, max: 24, default: 'Sign in' },
  { key: 'btn.add', label: 'Add to cart button', group: 'Buttons', isButton: true, max: 16, default: 'Add' },
  { key: 'btn.exploreAll', label: 'Explore all kitchens link', group: 'Buttons', isButton: true, max: 40, default: 'Explore all kitchens' },
  { key: 'btn.seeAllRestaurants', label: 'See all restaurants link', group: 'Buttons', isButton: true, max: 40, default: 'See all restaurants' },
  { key: 'btn.seeFavourites', label: 'See your favourites button', group: 'Buttons', isButton: true, max: 40, default: 'See your favourites' },
  { key: 'btn.browseRestaurants', label: 'Browse restaurants button', group: 'Buttons', isButton: true, max: 40, default: 'Browse restaurants' },
  { key: 'btn.checkout', label: 'Checkout button', group: 'Buttons', isButton: true, max: 40, default: 'Proceed to checkout' },
  { key: 'btn.placeOrder', label: 'Place order button (cash)', group: 'Buttons', isButton: true, max: 30, default: 'Place order' },
  { key: 'btn.pay', label: 'Pay button (online)', group: 'Buttons', isButton: true, max: 20, default: 'Pay' },
  { key: 'btn.tryAgain', label: 'Try again button', group: 'Buttons', isButton: true, max: 30, default: 'Try again' },
];

export const TEXT_SLOT_BY_KEY: Record<string, TextSlot> = Object.fromEntries(
  TEXT_SLOTS.map((slot) => [slot.key, slot]),
);

export const DEFAULT_TEXT: Record<string, string> = Object.fromEntries(
  TEXT_SLOTS.map((slot) => [slot.key, slot.default]),
);

export const IMAGE_SLOTS = [{ key: 'hero', label: 'Home hero picture', default: '/images/hero.jpg' }] as const;

// Pictures that ship with the site. The AI may pick any of these for any picture slot.
export const IMAGE_GALLERY = [
  '/images/hero.jpg',
  '/images/biryani.jpg',
  '/images/brownie.jpg',
  '/images/burger.jpg',
  '/images/cake.jpg',
  '/images/cheesecake.jpg',
  '/images/chicken.jpg',
  '/images/coffee.jpg',
  '/images/coldcoffee.jpg',
  '/images/curry.jpg',
  '/images/dosa.png',
  '/images/fries.jpg',
  '/images/momos.jpg',
  '/images/naan.png',
  '/images/noodles.jpg',
  '/images/paneer.jpg',
  '/images/pasta.jpg',
  '/images/pizza.jpg',
  '/images/rolls.jpg',
  '/images/waffle.jpg',
];

export const DEFAULT_SITE_UI: SiteUI = {
  theme: {
    colors: Object.fromEntries(COLOR_FIELDS.map((field) => [field.key, field.default])) as ThemeColors,
    fontHeading: 'jakarta',
    fontBody: 'jakarta',
    fontAccent: 'fraunces',
    radius: 22,
    buttonShape: 'pill',
  },
  brand: { name: 'munchly' },
  text: {},
  buttons: {},
  content: { restaurants: {}, dishes: {}, images: {} },
};

export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let hex = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}

function isFontId(value: unknown): value is FontId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FONT_STACKS, value);
}

export function normalizeImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 500) return null;
  if (/^\/images\/[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp|gif|svg)$/i.test(raw)) return raw;
  if (/^https:\/\/[^\s"'<>()]+$/i.test(raw)) return raw;
  return null;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_RESTAURANT_PATCHES = 40;
const MAX_DISH_PATCHES = 120;

interface PatchField {
  key: string;
  kind: 'text' | 'number' | 'image';
  max?: number;
  min?: number;
}

const RESTAURANT_PATCH_FIELDS: PatchField[] = [
  { key: 'name', kind: 'text', max: 60 },
  { key: 'tagline', kind: 'text', max: 160 },
  { key: 'area', kind: 'text', max: 40 },
  { key: 'offer', kind: 'text', max: 80 },
  { key: 'image', kind: 'image' },
  { key: 'priceForTwo', kind: 'number', min: 0, max: 100000 },
  { key: 'deliveryTime', kind: 'number', min: 1, max: 180 },
];

const DISH_PATCH_FIELDS: PatchField[] = [
  { key: 'name', kind: 'text', max: 60 },
  { key: 'description', kind: 'text', max: 220 },
  { key: 'price', kind: 'number', min: 0, max: 100000 },
  { key: 'image', kind: 'image' },
];

function cleanPatchText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ').slice(0, max);
  return text || null;
}

function cleanPatchNumber(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, Math.round(value)));
}

// Merge untrusted patches over the current patches. A null value removes an override.
function sanitizePatches(
  inputIn: Record<string, unknown>,
  baseIn: Record<string, object>,
  catalogIds: Set<string> | null,
  maxCount: number,
  fields: PatchField[],
): Record<string, object> {
  const result: Record<string, Record<string, unknown>> = {};
  for (const [id, existing] of Object.entries(baseIn)) result[id] = { ...existing };

  let added = 0;
  for (const [id, rawPatch] of Object.entries(inputIn)) {
    if (!ID_PATTERN.test(id)) continue;
    if (catalogIds && !catalogIds.has(id)) continue;
    if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) continue;
    const patchIn = rawPatch as Record<string, unknown>;
    const patch: Record<string, unknown> = { ...(result[id] ?? {}) };
    let touched = false;
    for (const field of fields) {
      if (!Object.prototype.hasOwnProperty.call(patchIn, field.key)) continue;
      const value = patchIn[field.key];
      if (value === null) {
        if (Object.prototype.hasOwnProperty.call(patch, field.key)) {
          delete patch[field.key];
          touched = true;
        }
        continue;
      }
      if (field.kind === 'text') {
        const text = cleanPatchText(value, field.max ?? 80);
        if (text) {
          patch[field.key] = text;
          touched = true;
        }
      } else if (field.kind === 'number') {
        const num = cleanPatchNumber(value, field.min ?? 0, field.max ?? 100000);
        if (num !== null) {
          patch[field.key] = num;
          touched = true;
        }
      } else {
        const url = normalizeImageUrl(value);
        if (url) {
          patch[field.key] = url;
          touched = true;
        }
      }
    }
    if (Object.keys(patch).length === 0) {
      delete result[id];
    } else if (touched) {
      if (!result[id] && added >= maxCount) continue;
      if (!result[id]) added += 1;
      result[id] = patch;
    }
  }
  return result;
}

function cloneUI(ui: SiteUI): SiteUI {
  return JSON.parse(JSON.stringify(ui)) as SiteUI;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Merge an untrusted UI config over a trusted base and keep only allowed values.
// When catalog is given, restaurant and dish overrides must use real ids from it.
export function sanitizeSiteUI(input: unknown, base: SiteUI = DEFAULT_SITE_UI, catalog?: ContentCatalog): SiteUI {
  const safeBase = cloneUI(base);
  const raw = asRecord(input);

  const themeIn = asRecord(raw.theme);
  const colorsIn = asRecord(themeIn.colors);
  const colors = { ...safeBase.theme.colors };
  for (const field of COLOR_FIELDS) {
    const hex = normalizeHex(colorsIn[field.key]);
    if (hex) colors[field.key] = hex;
  }

  const radiusIn = Number(themeIn.radius);
  const radius = Number.isFinite(radiusIn) ? Math.min(40, Math.max(0, Math.round(radiusIn))) : safeBase.theme.radius;
  const shapeIn = themeIn.buttonShape;
  const buttonShape: ButtonShape =
    shapeIn === 'pill' || shapeIn === 'rounded' || shapeIn === 'square' ? shapeIn : safeBase.theme.buttonShape;

  const brandIn = asRecord(raw.brand);
  let brandName = safeBase.brand.name;
  if (typeof brandIn.name === 'string') {
    const name = brandIn.name.trim().slice(0, 24);
    if (name) brandName = name;
  }

  const textIn = asRecord(raw.text);
  const text: Record<string, string> = { ...safeBase.text };
  for (const slot of TEXT_SLOTS) {
    if (slot.isButton) continue;
    if (!Object.prototype.hasOwnProperty.call(textIn, slot.key)) continue;
    const value = textIn[slot.key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, slot.max);
    if (!trimmed || trimmed === slot.default) delete text[slot.key];
    else text[slot.key] = trimmed;
  }

  const buttonsIn = asRecord(raw.buttons);
  const buttons: Record<string, string> = { ...safeBase.buttons };
  for (const slot of TEXT_SLOTS) {
    if (!slot.isButton) continue;
    if (!Object.prototype.hasOwnProperty.call(buttonsIn, slot.key)) continue;
    const value = buttonsIn[slot.key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, slot.max);
    if (!trimmed || trimmed === slot.default) delete buttons[slot.key];
    else buttons[slot.key] = trimmed;
  }

  // Drop any leftover keys that are not real slots.
  for (const key of Object.keys(text)) {
    if (!TEXT_SLOT_BY_KEY[key] || TEXT_SLOT_BY_KEY[key].isButton) delete text[key];
  }
  for (const key of Object.keys(buttons)) {
    if (!TEXT_SLOT_BY_KEY[key] || !TEXT_SLOT_BY_KEY[key].isButton) delete buttons[key];
  }

  const contentIn = asRecord(raw.content);
  const restaurants = sanitizePatches(
    asRecord(contentIn.restaurants),
    safeBase.content?.restaurants ?? {},
    catalog ? new Set(catalog.restaurantIds) : null,
    MAX_RESTAURANT_PATCHES,
    RESTAURANT_PATCH_FIELDS,
  ) as Record<string, RestaurantPatch>;
  const dishes = sanitizePatches(
    asRecord(contentIn.dishes),
    safeBase.content?.dishes ?? {},
    catalog ? new Set(catalog.dishIds) : null,
    MAX_DISH_PATCHES,
    DISH_PATCH_FIELDS,
  ) as Record<string, DishPatch>;

  const imagesIn = asRecord(contentIn.images);
  const images: Record<string, string> = { ...(safeBase.content?.images ?? {}) };
  const imageKeys = new Set<string>(IMAGE_SLOTS.map((slot) => slot.key));
  for (const key of Object.keys(images)) if (!imageKeys.has(key)) delete images[key];
  for (const slot of IMAGE_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(imagesIn, slot.key)) continue;
    const value = imagesIn[slot.key];
    if (value === null) {
      delete images[slot.key];
      continue;
    }
    const url = normalizeImageUrl(value);
    if (url) images[slot.key] = url;
  }

  return {
    theme: {
      colors,
      fontHeading: isFontId(themeIn.fontHeading) ? themeIn.fontHeading : safeBase.theme.fontHeading,
      fontBody: isFontId(themeIn.fontBody) ? themeIn.fontBody : safeBase.theme.fontBody,
      fontAccent: isFontId(themeIn.fontAccent) ? themeIn.fontAccent : safeBase.theme.fontAccent,
      radius,
      buttonShape,
    },
    brand: { name: brandName },
    text,
    buttons,
    content: { restaurants, dishes, images },
  };
}

interface RestaurantLike {
  id: string;
  name: string;
  tagline?: string;
  area?: string;
  offer?: string;
  image?: string;
  priceForTwo?: number;
  deliveryTime?: number;
  menu?: DishLike[];
}

interface DishLike {
  id: string;
  name: string;
  description?: string;
  price: number;
  image?: string;
  restaurantId?: string;
  restaurantName?: string;
}

// Put the displayed menu and picture overrides on a dish. Returns the same shape.
export function applyDishPatch<T extends DishLike>(dish: T, content: SiteContent): T {
  const patch = content?.dishes?.[dish.id];
  let next: T = patch && Object.keys(patch).length > 0 ? ({ ...dish, ...patch } as T) : dish;
  const owner = dish.restaurantId ? content?.restaurants?.[dish.restaurantId] : undefined;
  if (owner?.name && dish.restaurantName !== undefined) {
    next = { ...next, restaurantName: owner.name };
  }
  return next;
}

// Put the displayed name, offer, picture and menu overrides on a restaurant.
export function applyRestaurantPatch<T extends RestaurantLike>(restaurant: T, content: SiteContent): T {
  const patch = content?.restaurants?.[restaurant.id];
  const next: T = patch && Object.keys(patch).length > 0 ? ({ ...restaurant, ...patch } as T) : restaurant;
  if (Array.isArray(restaurant.menu)) {
    return { ...next, menu: restaurant.menu.map((item) => applyDishPatch(item, content)) } as T;
  }
  return next;
}

export function imageSrc(content: SiteContent, key: string): string {
  const slot = IMAGE_SLOTS.find((item) => item.key === key);
  return content?.images?.[key] ?? slot?.default ?? '';
}
