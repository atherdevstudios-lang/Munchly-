import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

// Use a hosted Turso database when TURSO_DATABASE_URL is set (production / Vercel).
// Otherwise fall back to a local SQLite file for development.
const remoteUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const localPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'munchly.db');

if (!remoteUrl) mkdirSync(path.dirname(localPath), { recursive: true });

const client = remoteUrl
  ? createClient({ url: remoteUrl, authToken: (process.env.TURSO_AUTH_TOKEN || '').trim() || undefined })
  : createClient({ url: `file:${localPath}` });

let ready: Promise<void>;

async function runSql(sql: string, args: unknown[]) {
  await ready;
  return client.execute({ sql, args: args as any[] });
}

class Statement {
  private readonly sql: string;

  constructor(sql: string) {
    this.sql = sql;
  }

  async get(...args: unknown[]): Promise<unknown> {
    const result = await runSql(this.sql, args);
    return result.rows[0];
  }

  async all(...args: unknown[]): Promise<unknown[]> {
    const result = await runSql(this.sql, args);
    return Array.from(result.rows) as unknown[];
  }

  async run(...args: unknown[]): Promise<void> {
    await runSql(this.sql, args);
  }
}

// Same shape as before (prepare(sql).get/all/run), but every call returns a Promise.
export const db = {
  prepare(sql: string) {
    return new Statement(sql);
  },
};

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    avatar TEXT,
    provider TEXT NOT NULL,
    phone TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    cuisines TEXT NOT NULL,
    area TEXT NOT NULL,
    city TEXT NOT NULL,
    rating REAL NOT NULL,
    rating_count TEXT NOT NULL,
    delivery_time INTEGER NOT NULL,
    distance_km REAL NOT NULL,
    price_for_two INTEGER NOT NULL,
    image TEXT NOT NULL,
    offer TEXT NOT NULL,
    featured INTEGER NOT NULL DEFAULT 0,
    veg INTEGER NOT NULL DEFAULT 0,
    lat REAL NOT NULL,
    lng REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT NOT NULL,
    category TEXT NOT NULL,
    is_veg INTEGER NOT NULL DEFAULT 0,
    bestseller INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 4.2,
    calories INTEGER NOT NULL DEFAULT 350,
    serves INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY(restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id TEXT NOT NULL,
    item_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, item_type, ref_id),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    label TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    line1 TEXT NOT NULL,
    area TEXT NOT NULL,
    city TEXT NOT NULL,
    pincode TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    restaurant_id TEXT NOT NULL,
    restaurant_name TEXT NOT NULL,
    items_json TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    delivery_fee INTEGER NOT NULL,
    platform_fee INTEGER NOT NULL,
    gst INTEGER NOT NULL,
    discount INTEGER NOT NULL,
    total INTEGER NOT NULL,
    coupon TEXT,
    address_json TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    payment_detail TEXT,
    status TEXT NOT NULL,
    eta_minutes INTEGER NOT NULL,
    rider_name TEXT NOT NULL,
    rider_phone TEXT NOT NULL,
    rider_token TEXT NOT NULL,
    rider_lat REAL NOT NULL,
    rider_lng REAL NOT NULL,
    dest_lat REAL NOT NULL,
    dest_lng REAL NOT NULL,
    progress REAL NOT NULL DEFAULT 0,
    tracking_mode TEXT NOT NULL DEFAULT 'auto',
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    return_to TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_ui (
    id TEXT PRIMARY KEY,
    config TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS site_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    path TEXT,
    visitor_id TEXT,
    session_id TEXT,
    user_id TEXT,
    provider TEXT,
    city TEXT,
    region TEXT,
    country TEXT,
    lat REAL,
    lng REAL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_site_events_type_created ON site_events (type, created_at);
`;

interface SeedItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  veg: boolean;
  bestseller?: boolean;
  rating: number;
  calories: number;
  serves?: number;
}

interface SeedRestaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  cuisines: string[];
  area: string;
  rating: number;
  ratingCount: string;
  deliveryTime: number;
  distanceKm: number;
  priceForTwo: number;
  image: string;
  offer: string;
  featured: boolean;
  veg: boolean;
  lat: number;
  lng: number;
  menu: SeedItem[];
}

const RESTAURANTS: SeedRestaurant[] = [
  {
    id: 'r-dosa',
    slug: 'dosa-junction',
    name: 'Dosa Junction',
    tagline: 'Crispy dosas, filter coffee & big South Indian mornings.',
    cuisines: ['South Indian', 'Breakfast'],
    area: 'Indiranagar',
    rating: 4.6,
    ratingCount: '2.4k',
    deliveryTime: 24,
    distanceKm: 2.1,
    priceForTwo: 250,
    image: '/images/dosa.png',
    offer: '50% OFF up to ₹100',
    featured: true,
    veg: true,
    lat: 12.9784,
    lng: 77.6408,
    menu: [
      { id: 'dosa-masala', name: 'Masala Dosa', description: 'Golden crisp dosa with spiced potato filling, sambar and two chutneys.', price: 149, image: '/images/dosa.png', category: 'Dosas', veg: true, bestseller: true, rating: 4.7, calories: 380 },
      { id: 'dosa-ghee-podi', name: 'Ghee Podi Dosa', description: 'Roasted gunpowder, slow-churned ghee and a crackling edge.', price: 179, image: '/images/dosa.png', category: 'Dosas', veg: true, bestseller: true, rating: 4.6, calories: 420 },
      { id: 'dosa-cheese-mysore', name: 'Cheese Mysore Dosa', description: 'Fiery red chutney, molten cheese and a buttery Mysore-style crust.', price: 199, image: '/images/dosa.png', category: 'Dosas', veg: true, rating: 4.5, calories: 510 },
      { id: 'dosa-podi-idli', name: 'Podi Idli Bowl', description: 'Soft mini idlis tossed in ghee podi with curry leaves.', price: 129, image: '/images/curry.jpg', category: 'Tiffin', veg: true, rating: 4.4, calories: 320 },
      { id: 'dosa-filter-coffee', name: 'Filter Coffee', description: 'Strong, frothy and poured the traditional way in steel.', price: 59, image: '/images/coffee.jpg', category: 'Beverages', veg: true, bestseller: true, rating: 4.8, calories: 90 },
      { id: 'dosa-rasam-vada', name: 'Rasam Vada', description: 'Two crisp medu vadas soaked in peppery tomato rasam.', price: 119, image: '/images/curry.jpg', category: 'Tiffin', veg: true, rating: 4.3, calories: 300 },
    ],
  },
  {
    id: 'r-burger',
    slug: 'bombay-burger-co',
    name: 'Bombay Burger Co.',
    tagline: 'Bold patties, loaded fries and shakes that hit the spot.',
    cuisines: ['Burgers', 'American', 'Fast Food'],
    area: 'Koramangala',
    rating: 4.5,
    ratingCount: '3.1k',
    deliveryTime: 28,
    distanceKm: 3.4,
    priceForTwo: 350,
    image: '/images/burger.jpg',
    offer: 'Flat ₹100 OFF above ₹599',
    featured: true,
    veg: false,
    lat: 12.9352,
    lng: 77.6245,
    menu: [
      { id: 'burger-classic-veg', name: 'Classic Veg Burger', description: 'Crunchy corn-potato patty, house sauce, lettuce and cheddar.', price: 159, image: '/images/burger.jpg', category: 'Burgers', veg: true, bestseller: true, rating: 4.5, calories: 440 },
      { id: 'burger-crispy-chicken', name: 'Crispy Chicken Burger', description: 'Buttermilk-fried chicken thigh, slaw and smoky mayo in a toasted bun.', price: 199, image: '/images/burger.jpg', category: 'Burgers', veg: false, bestseller: true, rating: 4.7, calories: 560 },
      { id: 'burger-paneer-makhani', name: 'Paneer Makhani Burger', description: 'Tandoori paneer, creamy makhani sauce and pickled onions.', price: 189, image: '/images/burger.jpg', category: 'Burgers', veg: true, rating: 4.4, calories: 520 },
      { id: 'burger-peri-fries', name: 'Peri Peri Fries', description: 'Hot, crisp fries dusted with tangy peri peri spice.', price: 129, image: '/images/fries.jpg', category: 'Sides', veg: true, bestseller: true, rating: 4.6, calories: 310 },
      { id: 'burger-chicken-popcorn', name: 'Chicken Popcorn', description: 'Bite-sized crispy chicken with a garlic aioli dip.', price: 179, image: '/images/chicken.jpg', category: 'Sides', veg: false, rating: 4.5, calories: 400 },
      { id: 'burger-choco-shake', name: 'Choco Thick Shake', description: 'Belgian cocoa, vanilla ice cream and a whipped cream crown.', price: 149, image: '/images/coldcoffee.jpg', category: 'Shakes', veg: true, rating: 4.6, calories: 370 },
    ],
  },
  {
    id: 'r-pizza',
    slug: 'napoli-pizza-kitchen',
    name: 'Napoli Pizza Kitchen',
    tagline: 'Stone-baked sourdough pizzas with a Naples soul.',
    cuisines: ['Pizza', 'Italian'],
    area: 'HSR Layout',
    rating: 4.4,
    ratingCount: '1.8k',
    deliveryTime: 32,
    distanceKm: 4.2,
    priceForTwo: 450,
    image: '/images/pizza.jpg',
    offer: '50% OFF up to ₹100',
    featured: true,
    veg: false,
    lat: 12.9116,
    lng: 77.6389,
    menu: [
      { id: 'pizza-margherita', name: 'Margherita Classico', description: 'San Marzano tomato, fior di latte and torn basil on a blistered crust.', price: 249, image: '/images/pizza.jpg', category: 'Pizzas', veg: true, bestseller: true, rating: 4.6, calories: 620 },
      { id: 'pizza-farmhouse', name: 'Farmhouse Supreme', description: 'Bell peppers, sweet corn, olives, onions and button mushrooms.', price: 349, image: '/images/pizza.jpg', category: 'Pizzas', veg: true, bestseller: true, rating: 4.5, calories: 740 },
      { id: 'pizza-peri-chicken', name: 'Peri Peri Chicken Pizza', description: 'Grilled chicken, red onion, jalapeños and a creamy peri peri drizzle.', price: 389, image: '/images/pizza.jpg', category: 'Pizzas', veg: false, rating: 4.7, calories: 820 },
      { id: 'pizza-garlic-bread', name: 'Cheesy Garlic Bread', description: 'Pull-apart garlic butter bread with a molten mozzarella centre.', price: 149, image: '/images/naan.png', category: 'Sides', veg: true, rating: 4.4, calories: 390 },
      { id: 'pizza-alfredo', name: 'Creamy Alfredo Pasta', description: 'Penne in a silky parmesan cream with herbs and sweet corn.', price: 279, image: '/images/pasta.jpg', category: 'Pasta', veg: true, rating: 4.3, calories: 580 },
      { id: 'pizza-lava-cake', name: 'Choco Lava Cake', description: 'Warm cocoa sponge with a gooey dark-chocolate centre.', price: 99, image: '/images/cake.jpg', category: 'Desserts', veg: true, bestseller: true, rating: 4.7, calories: 290 },
    ],
  },
  {
    id: 'r-biryani',
    slug: 'hyderabad-biryani-house',
    name: 'Hyderabad Biryani House',
    tagline: 'Slow dum-cooked biryani, layered with saffron and tradition.',
    cuisines: ['Biryani', 'Mughlai', 'North Indian'],
    area: 'BTM Layout',
    rating: 4.7,
    ratingCount: '5.6k',
    deliveryTime: 36,
    distanceKm: 4.8,
    priceForTwo: 400,
    image: '/images/biryani.jpg',
    offer: 'Flat ₹100 OFF above ₹599',
    featured: true,
    veg: false,
    lat: 12.9166,
    lng: 77.6101,
    menu: [
      { id: 'biryani-chicken-dum', name: 'Chicken Dum Biryani', description: 'Long-grain basmati, tender chicken and fried onions sealed on dum. Served with raita.', price: 299, image: '/images/biryani.jpg', category: 'Biryani', veg: false, bestseller: true, rating: 4.8, calories: 720, serves: 1 },
      { id: 'biryani-mutton', name: 'Mutton Dum Biryani', description: 'Slow-cooked mutton, saffron milk and whole spices. A royal plateful.', price: 399, image: '/images/biryani.jpg', category: 'Biryani', veg: false, rating: 4.7, calories: 810, serves: 1 },
      { id: 'biryani-veg', name: 'Veg Dum Biryani', description: 'Garden vegetables, paneer and mint layered with fragrant rice.', price: 229, image: '/images/biryani.jpg', category: 'Biryani', veg: true, rating: 4.4, calories: 620, serves: 1 },
      { id: 'biryani-chicken-65', name: 'Chicken 65', description: 'Crunchy, fiery Hyderabadi fried chicken with curry-leaf tempering.', price: 219, image: '/images/chicken.jpg', category: 'Starters', veg: false, bestseller: true, rating: 4.6, calories: 420 },
      { id: 'biryani-paneer-tikka', name: 'Paneer Tikka', description: 'Charred paneer in a smoky yogurt marinade with mint chutney.', price: 249, image: '/images/paneer.jpg', category: 'Starters', veg: true, rating: 4.5, calories: 380 },
      { id: 'biryani-double-ka-meetha', name: 'Double Ka Meetha', description: 'Hyderabadi bread pudding soaked in saffron milk and nuts.', price: 99, image: '/images/brownie.jpg', category: 'Desserts', veg: true, rating: 4.4, calories: 340 },
    ],
  },
  {
    id: 'r-wok',
    slug: 'wok-this-way',
    name: 'Wok This Way',
    tagline: 'Smoky wok-tossed noodles, momos and Indo-Chinese favourites.',
    cuisines: ['Chinese', 'Asian', 'Momos'],
    area: 'Jayanagar',
    rating: 4.3,
    ratingCount: '1.5k',
    deliveryTime: 27,
    distanceKm: 3.7,
    priceForTwo: 350,
    image: '/images/noodles.jpg',
    offer: 'Free delivery above ₹299',
    featured: false,
    veg: false,
    lat: 12.9308,
    lng: 77.5838,
    menu: [
      { id: 'wok-hakka-noodles', name: 'Veg Hakka Noodles', description: 'Springy noodles tossed with julienned veggies and house soy.', price: 199, image: '/images/noodles.jpg', category: 'Noodles & Rice', veg: true, bestseller: true, rating: 4.5, calories: 430 },
      { id: 'wok-chicken-fried-rice', name: 'Chicken Fried Rice', description: 'Wok-fried rice with egg, chicken and spring onions.', price: 229, image: '/images/noodles.jpg', category: 'Noodles & Rice', veg: false, rating: 4.4, calories: 520 },
      { id: 'wok-chilli-chicken', name: 'Chilli Chicken', description: 'Crisp chicken glazed in a sweet-heat chilli garlic sauce.', price: 249, image: '/images/chicken.jpg', category: 'Starters', veg: false, bestseller: true, rating: 4.6, calories: 460 },
      { id: 'wok-veg-manchurian', name: 'Veg Manchurian', description: 'Hand-rolled veg dumplings in a tangy coriander-soy gravy.', price: 209, image: '/images/curry.jpg', category: 'Starters', veg: true, rating: 4.3, calories: 390 },
      { id: 'wok-chicken-momos', name: 'Steamed Chicken Momos', description: 'Six juicy chicken momos with a fiery red chutney.', price: 189, image: '/images/momos.jpg', category: 'Momos', veg: false, bestseller: true, rating: 4.6, calories: 330, serves: 1 },
      { id: 'wok-honey-chilli-potato', name: 'Honey Chilli Potato', description: 'Crisp potato batons in a sticky sesame-chilli honey glaze.', price: 179, image: '/images/fries.jpg', category: 'Starters', veg: true, rating: 4.4, calories: 410 },
    ],
  },
  {
    id: 'r-punjab',
    slug: 'punjab-grill-house',
    name: 'Punjab Grill House',
    tagline: 'Rich curries, tandoor smoke and buttery naans made to share.',
    cuisines: ['North Indian', 'Kebabs', 'Mughlai'],
    area: 'Whitefield',
    rating: 4.5,
    ratingCount: '2.9k',
    deliveryTime: 38,
    distanceKm: 8.4,
    priceForTwo: 500,
    image: '/images/curry.jpg',
    offer: '50% OFF up to ₹100',
    featured: true,
    veg: false,
    lat: 12.9698,
    lng: 77.75,
    menu: [
      { id: 'punjab-butter-chicken', name: 'Butter Chicken', description: 'Tandoori chicken simmered in a velvety tomato-cashew makhani gravy.', price: 329, image: '/images/curry.jpg', category: 'Main Course', veg: false, bestseller: true, rating: 4.7, calories: 560, serves: 1 },
      { id: 'punjab-paneer-masala', name: 'Paneer Butter Masala', description: 'Soft paneer cubes in a rich, buttery onion-tomato gravy.', price: 289, image: '/images/paneer.jpg', category: 'Main Course', veg: true, bestseller: true, rating: 4.6, calories: 510, serves: 1 },
      { id: 'punjab-dal-makhani', name: 'Dal Makhani', description: 'Black lentils slow-cooked overnight with butter and a smoky finish.', price: 239, image: '/images/curry.jpg', category: 'Main Course', veg: true, rating: 4.5, calories: 420, serves: 1 },
      { id: 'punjab-garlic-naan', name: 'Garlic Naan', description: 'Tandoor-blistered naan brushed with garlic butter and coriander.', price: 59, image: '/images/naan.png', category: 'Breads', veg: true, rating: 4.5, calories: 220 },
      { id: 'punjab-tandoori-chicken', name: 'Tandoori Chicken (Half)', description: 'Charred chicken marinated in yogurt and Punjabi spices.', price: 359, image: '/images/chicken.jpg', category: 'Tandoor', veg: false, rating: 4.6, calories: 480 },
      { id: 'punjab-gulab-jamun', name: 'Gulab Jamun (2 pcs)', description: 'Warm khoya dumplings drenched in cardamom sugar syrup.', price: 99, image: '/images/brownie.jpg', category: 'Desserts', veg: true, rating: 4.4, calories: 310 },
    ],
  },
  {
    id: 'r-rolls',
    slug: 'kolkata-roll-company',
    name: 'Kolkata Roll Company',
    tagline: 'Flaky parathas rolled hot with Kolkata street-style fillings.',
    cuisines: ['Rolls', 'Street Food', 'Fast Food'],
    area: 'Indiranagar',
    rating: 4.4,
    ratingCount: '1.2k',
    deliveryTime: 22,
    distanceKm: 1.8,
    priceForTwo: 250,
    image: '/images/rolls.jpg',
    offer: 'Free delivery above ₹299',
    featured: false,
    veg: false,
    lat: 12.9719,
    lng: 77.6412,
    menu: [
      { id: 'rolls-chicken-egg', name: 'Chicken Egg Roll', description: 'Flaky laccha paratha, egg wash, juicy chicken and tangy onion-chilli masala.', price: 149, image: '/images/rolls.jpg', category: 'Rolls', veg: false, bestseller: true, rating: 4.6, calories: 430 },
      { id: 'rolls-double-chicken', name: 'Double Egg Chicken Roll', description: 'Double egg, double chicken and extra crunch in every bite.', price: 179, image: '/images/rolls.jpg', category: 'Rolls', veg: false, rating: 4.5, calories: 520 },
      { id: 'rolls-paneer-kathi', name: 'Paneer Kathi Roll', description: 'Tandoori paneer, mint chutney and pickled onions in a soft paratha.', price: 139, image: '/images/rolls.jpg', category: 'Rolls', veg: true, bestseller: true, rating: 4.5, calories: 390 },
      { id: 'rolls-aloo', name: 'Aloo Roll', description: 'Spiced potato cubes, green chutney and crispy onions.', price: 99, image: '/images/rolls.jpg', category: 'Rolls', veg: true, rating: 4.2, calories: 330 },
      { id: 'rolls-lollipop', name: 'Chicken Lollipop', description: 'Frenched chicken wings in a sticky, spicy red glaze.', price: 189, image: '/images/chicken.jpg', category: 'Sides', veg: false, rating: 4.4, calories: 380 },
      { id: 'rolls-cold-coffee', name: 'Cold Coffee', description: 'Chilled, frothy coffee with a generous scoop of vanilla.', price: 99, image: '/images/coldcoffee.jpg', category: 'Beverages', veg: true, rating: 4.3, calories: 220 },
    ],
  },
  {
    id: 'r-sweet',
    slug: 'sweet-tooth-bakehouse',
    name: 'Sweet Tooth Bakehouse',
    tagline: 'Small-batch bakes, big cravings. Made fresh every morning.',
    cuisines: ['Desserts', 'Bakery', 'Beverages'],
    area: 'Koramangala',
    rating: 4.8,
    ratingCount: '1.9k',
    deliveryTime: 20,
    distanceKm: 3.2,
    priceForTwo: 200,
    image: '/images/cake.jpg',
    offer: '50% OFF up to ₹100',
    featured: true,
    veg: true,
    lat: 12.9345,
    lng: 77.626,
    menu: [
      { id: 'sweet-brownie', name: 'Fudge Chocolate Brownie', description: 'Dense, gooey and baked with 55% dark Belgian chocolate.', price: 129, image: '/images/brownie.jpg', category: 'Bakes', veg: true, bestseller: true, rating: 4.8, calories: 360 },
      { id: 'sweet-red-velvet', name: 'Red Velvet Pastry', description: 'Velvet sponge layered with tangy cream cheese frosting.', price: 149, image: '/images/cake.jpg', category: 'Pastries', veg: true, rating: 4.6, calories: 410 },
      { id: 'sweet-tiramisu', name: 'Tiramisu Cup', description: 'Espresso-soaked ladyfingers and mascarpone dusted with cocoa.', price: 179, image: '/images/cheesecake.jpg', category: 'Pastries', veg: true, bestseller: true, rating: 4.7, calories: 380 },
      { id: 'sweet-nutella-waffle', name: 'Nutella Waffle', description: 'Crisp-edged Belgian waffle with warm Nutella and toasted hazelnuts.', price: 199, image: '/images/waffle.jpg', category: 'Waffles', veg: true, rating: 4.7, calories: 520 },
      { id: 'sweet-blueberry-cheesecake', name: 'Blueberry Cheesecake', description: 'Baked New York-style cheesecake with a bright blueberry compote.', price: 189, image: '/images/cheesecake.jpg', category: 'Cakes', veg: true, rating: 4.6, calories: 430 },
      { id: 'sweet-cold-coffee', name: 'Classic Cold Coffee', description: 'Thick, frosty and blended with real cold brew.', price: 119, image: '/images/coldcoffee.jpg', category: 'Sips', veg: true, rating: 4.5, calories: 240 },
    ],
  },
];

async function seedCatalog() {
  const countResult = await client.execute('SELECT COUNT(*) AS n FROM restaurants');
  const count = Number((countResult.rows[0] as unknown as { n: number } | undefined)?.n ?? 0);
  if (count > 0) return;

  const insertRestaurant = `
    INSERT OR IGNORE INTO restaurants (id, slug, name, tagline, cuisines, area, city, rating, rating_count, delivery_time, distance_km, price_for_two, image, offer, featured, veg, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, 'Bengaluru', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const insertItem = `
    INSERT OR IGNORE INTO menu_items (id, restaurant_id, name, description, price, image, category, is_veg, bestseller, rating, calories, serves)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const statements: Array<{ sql: string; args: Array<string | number> }> = [];
  for (const r of RESTAURANTS) {
    statements.push({
      sql: insertRestaurant,
      args: [
        r.id, r.slug, r.name, r.tagline, JSON.stringify(r.cuisines), r.area, r.rating, r.ratingCount,
        r.deliveryTime, r.distanceKm, r.priceForTwo, r.image, r.offer, r.featured ? 1 : 0, r.veg ? 1 : 0, r.lat, r.lng,
      ],
    });
    for (const item of r.menu) {
      statements.push({
        sql: insertItem,
        args: [
          item.id, r.id, item.name, item.description, item.price, item.image, item.category,
          item.veg ? 1 : 0, item.bestseller ? 1 : 0, item.rating, item.calories, item.serves ?? 1,
        ],
      });
    }
  }
  await client.batch(statements, 'write');
  console.log(`[db] Seeded ${RESTAURANTS.length} restaurants and ${RESTAURANTS.reduce((n, r) => n + r.menu.length, 0)} dishes.`);
}

// Create tables and seed the catalog once per server process (or cold start).
ready = (async () => {
  try {
    await client.execute('PRAGMA foreign_keys = ON;');
  } catch {
    // Remote libSQL endpoints may not keep session pragmas. Safe to skip.
  }
  await client.executeMultiple(SCHEMA);
  await seedCatalog();
})().catch((error) => {
  console.error('[db] init failed:', error instanceof Error ? error.message : error);
  throw error;
});

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
