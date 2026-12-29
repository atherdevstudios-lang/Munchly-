// Small, dependency-free motion effects. Elements are added to a fixed layer
// outside the React tree, so they keep playing during a route change.

const COLORS = ['#ff532e', '#ffb703', '#2bb673', '#4d8cff', '#ff6fb5', '#ffd166'];

let lastX = 0;
let lastY = 0;
let pointerSeen = false;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (event) => {
      lastX = event.clientX;
      lastY = event.clientY;
      pointerSeen = true;
    },
    { passive: true, capture: true },
  );
}

function getLayer(): HTMLElement {
  let layer = document.getElementById('munchly-fx');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'munchly-fx';
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  return layer;
}

function origin(): { x: number; y: number } {
  if (pointerSeen) return { x: lastX, y: lastY };
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

// Party burst when a dish is added to the cart.
export function partyBurst(x?: number, y?: number) {
  if (typeof document === 'undefined') return;
  const point = x === undefined || y === undefined ? origin() : { x, y };
  const layer = getLayer();

  const ring = document.createElement('span');
  ring.className = 'fx-ring';
  ring.style.left = `${point.x}px`;
  ring.style.top = `${point.y}px`;
  layer.appendChild(ring);
  window.setTimeout(() => ring.remove(), 700);

  const count = 18;
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement('span');
    particle.className = `fx-particle${index % 3 === 0 ? ' fx-particle--dot' : ''}`;
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.35;
    const distance = 48 + Math.random() * 58;
    particle.style.left = `${point.x}px`;
    particle.style.top = `${point.y}px`;
    particle.style.background = COLORS[index % COLORS.length];
    particle.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    particle.style.setProperty('--dy', `${Math.sin(angle) * distance - 16}px`);
    particle.style.setProperty('--rot', `${Math.random() * 360}deg`);
    particle.style.animationDelay = `${Math.random() * 0.05}s`;
    layer.appendChild(particle);
    window.setTimeout(() => particle.remove(), 950);
  }
}

// Big celebration when an order is placed. The layer sits on <body>, so the
// boom survives the jump to the order success page.
export function orderBoom() {
  if (typeof document === 'undefined') return;
  const layer = getLayer();
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;

  const overlay = document.createElement('div');
  overlay.className = 'fx-boom';
  overlay.innerHTML =
    '<span class="fx-boom-flash"></span>' +
    '<span class="fx-boom-ring"></span>' +
    '<span class="fx-boom-ring fx-boom-ring--late"></span>' +
    '<span class="fx-boom-text">Order placed!</span>';
  layer.appendChild(overlay);
  window.setTimeout(() => overlay.remove(), 2200);

  const count = 64;
  for (let index = 0; index < count; index += 1) {
    const piece = document.createElement('span');
    piece.className = `fx-confetti${index % 4 === 0 ? ' fx-confetti--round' : ''}`;
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.5;
    const distance = 150 + Math.random() * Math.min(window.innerWidth, window.innerHeight) * 0.55;
    piece.style.left = `${cx}px`;
    piece.style.top = `${cy}px`;
    piece.style.background = COLORS[index % COLORS.length];
    piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
    piece.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    piece.style.animationDelay = `${Math.random() * 0.08}s`;
    layer.appendChild(piece);
    window.setTimeout(() => piece.remove(), 2200);
  }
}
