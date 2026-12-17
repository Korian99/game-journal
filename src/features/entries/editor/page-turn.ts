/*
 * A curved 3D page turn for the Biblioteca game page.
 *
 * The leaf is a copy of a page cut into narrow vertical strips. Each strip is
 * nested in the one before it and turns a little more than its neighbour, so
 * the page bends like paper while it swings around the rings on the left.
 * Copies are inert and hidden from assistive technology; the real panel is
 * already in place underneath, so nothing depends on the animation finishing.
 */

const STRIPS = 10;
const DURATION = 720;
const BEND = 55; // extra degrees at the free edge halfway through the turn

export type PageSnapshot = {
  node: HTMLElement;
  rect: DOMRect;
};

let copies = 0;

function copyPage(source: HTMLElement): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement;
  const prefix = "turn" + ++copies + "x";
  // Keep the end of each id so selectors like [id$="-panel-summary"] still match.
  for (const element of [copy, ...copy.querySelectorAll<HTMLElement>("[id]")])
    element.id = prefix + element.id;
  const from = source.querySelectorAll<HTMLInputElement>("input, textarea, select");
  const to = copy.querySelectorAll<HTMLInputElement>("input, textarea, select");
  from.forEach((field, index) => {
    const target = to[index];
    if (!target) return;
    if (field.type === "checkbox" || field.type === "radio") target.checked = field.checked;
    else target.value = field.value;
  });
  copy.removeAttribute("hidden");
  copy.removeAttribute("role");
  copy.removeAttribute("aria-labelledby");
  copy.tabIndex = -1;
  return copy;
}

/** Copies a page and remembers where it sat inside the book, which may scroll before the turn starts. */
export function snapshotPage(panel: HTMLElement | null, book: HTMLElement | null): PageSnapshot | null {
  if (!panel || panel.hidden || !book) return null;
  const rect = panel.getBoundingClientRect();
  const bookRect = book.getBoundingClientRect();
  return { node: copyPage(panel), rect: new DOMRect(rect.left - bookRect.left, rect.top - bookRect.top, rect.width, rect.height) };
}

export function reducedMotion() {
  return typeof window === "undefined" ||
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

type Geometry = { left: number; top: number; width: number; height: number; contentLeft: number };

function placePage(page: HTMLElement, panelRect: DOMRect, origin: DOMRect, geometry: Geometry) {
  page.style.position = "absolute";
  page.style.left = panelRect.left - origin.left - geometry.left + "px";
  page.style.top = panelRect.top - origin.top - geometry.top + "px";
  page.style.width = panelRect.width + "px";
  page.style.margin = "0";
}

function paper(element: HTMLElement, offsetX: number) {
  element.classList.add("page-turn-paper");
  element.style.backgroundPosition = `${-offsetX}px 0, 0 0`;
}

/** Turns the page from `from` to `to`, forward or back, and resolves when done. */
export function playPageTurn(options: {
  book: HTMLElement;
  from: PageSnapshot;
  to: HTMLElement;
  forward: boolean;
}): () => void {
  const { book, from, to, forward } = options;
  const host = to.parentElement;
  if (!host) return () => {};
  const bookRect = book.getBoundingClientRect();
  const toRect = to.getBoundingClientRect();
  const fromRect = new DOMRect(from.rect.left + bookRect.left, from.rect.top + bookRect.top, from.rect.width, from.rect.height);
  const padLeft = parseFloat(getComputedStyle(book).paddingLeft) || 0;

  const overlay = document.createElement("div");
  overlay.className = "page-turn";
  overlay.setAttribute("aria-hidden", "true");
  overlay.inert = true;
  overlay.style.position = "absolute";
  overlay.style.left = "0px";
  overlay.style.top = "0px";
  host.appendChild(overlay);
  const origin = overlay.getBoundingClientRect();

  // The leaf hangs from just right of the ring holes to the right edge of the page.
  const top = Math.min(fromRect.top, toRect.top) - 6;
  const geometry: Geometry = {
    left: Math.max(bookRect.left, Math.min(fromRect.left, toRect.left) - padLeft * 0.3) - origin.left,
    top: top - origin.top,
    width: bookRect.right - Math.max(bookRect.left, Math.min(fromRect.left, toRect.left) - padLeft * 0.3),
    height: Math.max(fromRect.height, toRect.height) + 12,
    contentLeft: 0,
  };
  overlay.style.left = geometry.left + "px";
  overlay.style.top = geometry.top + "px";
  overlay.style.width = geometry.width + "px";
  overlay.style.height = geometry.height + "px";
  const frame = new DOMRect(geometry.left + origin.left, geometry.top + origin.top, geometry.width, geometry.height);
  const local: Geometry = { ...geometry, left: 0, top: 0 };

  // What lies under the leaf: the old page when turning back, the new real page when turning forward.
  const shadow = document.createElement("div");
  shadow.className = "page-turn-shadow";
  if (!forward) {
    const under = document.createElement("div");
    under.className = "page-turn-under";
    paper(under, 0);
    const page = copyPage(from.node);
    placePage(page, fromRect, frame, local);
    under.appendChild(page);
    overlay.appendChild(under);
  }
  overlay.appendChild(shadow);

  const leafSource = forward ? from.node : copyPage(to);
  const leafRect = forward ? fromRect : toRect;
  const stripWidth = geometry.width / STRIPS;
  const strips: { strip: HTMLElement; front: HTMLElement; back: HTMLElement }[] = [];
  let parent: HTMLElement = overlay;
  for (let index = 0; index < STRIPS; index++) {
    const strip = document.createElement("div");
    strip.className = "page-turn-strip";
    strip.style.left = (index === 0 ? 0 : stripWidth - 0.5) + "px";
    strip.style.width = stripWidth + 0.5 + "px";
    const front = document.createElement("div");
    front.className = "page-turn-face";
    paper(front, index * stripWidth);
    const content = document.createElement("div");
    content.className = "page-turn-content";
    content.style.left = -index * stripWidth + "px";
    content.style.width = geometry.width + "px";
    const page = copyPage(leafSource);
    placePage(page, leafRect, frame, local);
    content.appendChild(page);
    front.appendChild(content);
    const back = document.createElement("div");
    back.className = "page-turn-face page-turn-back";
    paper(back, index * stripWidth);
    strip.append(front, back);
    parent.appendChild(strip);
    strips.push({ strip, front, back });
    parent = strip;
  }

  book.classList.add("is-turning-page");
  let raf = 0;
  let finished = false;
  const start = performance.now();
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    overlay.remove();
    if (!book.querySelector(".page-turn")) book.classList.remove("is-turning-page");
  };
  const render = () => {
    const now = performance.now();
    const t = Math.min(1, (now - start) / DURATION);
    const p = ease(t);
    // Forward: 0 → -180. Back: -180 → 0. The free edge leads in both directions.
    const base = forward ? -180 * p : -180 * (1 - p);
    const bend = (forward ? -1 : 1) * BEND * Math.sin(Math.PI * p);
    let total = 0;
    strips.forEach(({ strip, front, back }, index) => {
      const turn = index === 0 ? base : bend / (STRIPS - 1);
      total += turn;
      strip.style.transform = `rotateY(${turn}deg)`;
      const tilt = Math.abs(total) * (Math.PI / 180);
      front.style.setProperty("--shade", String(Math.min(0.55, 0.5 * (1 - Math.cos(tilt)))));
      back.style.setProperty("--shade", String(Math.max(0, 0.5 * (1 + Math.cos(tilt)))));
    });
    shadow.style.opacity = String(0.9 * Math.sin(Math.PI * p));
    if (t < 1) raf = requestAnimationFrame(render);
    else finish();
  };
  render();
  raf = requestAnimationFrame(render);
  return finish;
}
