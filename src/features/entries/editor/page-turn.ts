/*
 * A page peel for the Biblioteca game page.
 *
 * A corner of a copy of the page lifts and travels up and across. The fold is the line halfway between where the corner was and
 * where it is now: the part of the page past that line is cut away, and drawn
 * again mirrored over the fold as the back of the sheet, shaded so the fold
 * looks rounded. Turning back peels the same way from the bottom-left corner.
 * Copies are inert and hidden from assistive technology; the real panel
 * is already in place underneath, so nothing depends on the animation finishing.
 */

const DURATION = 1400;

export type PageSnapshot = {
  node: HTMLElement;
  rect: DOMRect;
  /** The book's height before the turn, so a shorter next page doesn't cut the peel off. */
  bookHeight: number;
  /** How far the page was scrolled, so the copy shows what was on screen. */
  scrollTop: number;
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
  return {
    node: copyPage(panel),
    rect: new DOMRect(rect.left - bookRect.left, rect.top - bookRect.top, rect.width, rect.height),
    bookHeight: bookRect.height,
    scrollTop: panel.scrollTop,
  };
}

export function reducedMotion() {
  return typeof window === "undefined" ||
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Starts gently, like a corner being lifted, and settles softly.
const ease = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

type Point = { x: number; y: number };

/** The part of a polygon on the side of a line where (point - m) · n is positive (or negative). */
function cut(polygon: Point[], m: Point, n: Point, keepPositive: boolean): Point[] {
  const side = (point: Point) => ((point.x - m.x) * n.x + (point.y - m.y) * n.y) * (keepPositive ? 1 : -1);
  const out: Point[] = [];
  polygon.forEach((current, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const a = side(current);
    const b = side(next);
    if (a >= 0) out.push(current);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b);
      out.push({ x: current.x + (next.x - current.x) * t, y: current.y + (next.y - current.y) * t });
    }
  });
  return out;
}

const polygon = (points: Point[]) =>
  points.length < 3 ? "polygon(0 0, 0 0, 0 0)" : "polygon(" + points.map((p) => `${p.x}px ${p.y}px`).join(", ") + ")";

type Geometry = { left: number; top: number; width: number; height: number; contentLeft: number };

function placePage(page: HTMLElement, panelRect: DOMRect, origin: DOMRect, geometry: Geometry, scrollTop = 0) {
  page.style.position = "absolute";
  page.style.left = panelRect.left - origin.left - geometry.left + "px";
  page.style.top = panelRect.top - origin.top - geometry.top - scrollTop + "px";
  page.style.height = "auto";
  page.style.overflow = "visible";
  page.style.width = panelRect.width + "px";
  page.style.margin = "0";
}

function paper(element: HTMLElement, offsetX: number) {
  element.classList.add("page-turn-paper");
  element.style.backgroundPosition = `${-offsetX}px 0, 0 0`;
}

function releaseHeight(book: HTMLElement) {
  const held = book.style.minHeight;
  book.style.minHeight = "";
  const natural = book.getBoundingClientRect().height;
  if (!held || parseFloat(held) <= natural + 1 || reducedMotion()) return;
  book.style.minHeight = held;
  void book.offsetHeight;
  book.style.transition = "min-height 0.35s ease";
  book.style.minHeight = natural + "px";
  const clear = () => {
    book.removeEventListener("transitionend", clear);
    if (book.querySelector(".page-turn")) return;
    book.style.transition = "";
    book.style.minHeight = "";
  };
  book.addEventListener("transitionend", clear);
  window.setTimeout(clear, 500);
}

/** Peels the page from `from` to `to`, forward or back, and returns a function that stops it. */
export function playPageTurn(options: {
  book: HTMLElement;
  from: PageSnapshot;
  to: HTMLElement;
  forward: boolean;
}): () => void {
  const { book, from, to, forward } = options;
  const host = to.parentElement;
  if (!host) return () => {};
  // Hold the book at its old height while the sheet peels; it eases to the new height afterwards.
  book.style.transition = "";
  book.style.minHeight = Math.max(from.bookHeight, book.getBoundingClientRect().height) + "px";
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

  // The sheet spans from just right of the ring holes to the right edge of the page.
  const sheetLeft = Math.max(bookRect.left, Math.min(fromRect.left, toRect.left) - padLeft * 0.3);
  // The whole sheet turns: from its top edge to its bottom edge.
  const top = bookRect.top;
  const geometry: Geometry = {
    left: sheetLeft - origin.left,
    top: top - origin.top,
    width: bookRect.right - sheetLeft,
    height: Math.max(bookRect.height, fromRect.bottom - top, toRect.bottom - top),
    contentLeft: 0,
  };
  overlay.style.left = geometry.left + "px";
  overlay.style.top = geometry.top + "px";
  overlay.style.width = geometry.width + "px";
  overlay.style.height = geometry.height + "px";
  const frame = new DOMRect(sheetLeft, top, geometry.width, geometry.height);
  const local: Geometry = { ...geometry, left: 0, top: 0 };
  const width = geometry.width;
  const height = geometry.height;

  const sheetOf = (source: HTMLElement, rect: DOMRect, className: string, scrollTop: number) => {
    const sheet = document.createElement("div");
    sheet.className = className;
    paper(sheet, 0);
    const page = copyPage(source);
    placePage(page, rect, frame, local, scrollTop);
    sheet.appendChild(page);
    return sheet;
  };

  const shadow = document.createElement("div");
  shadow.className = "page-turn-shadow";
  const leaf = sheetOf(from.node, fromRect, "page-turn-leaf", from.scrollTop);
  const flapWrap = document.createElement("div");
  flapWrap.className = "page-turn-flap-wrap";
  const flap = document.createElement("div");
  flap.className = "page-turn-flap";
  paper(flap, 0);
  const curl = document.createElement("div");
  curl.className = "page-turn-curl";
  flap.appendChild(curl);
  flapWrap.appendChild(flap);
  overlay.append(shadow, leaf, flapWrap);

  // The corner starts where you can see it: the bottom of the page, or of the screen if the page runs past it.
  // Forward peels from the bottom-right corner, back from the bottom-left one.
  const visibleBottom = Math.min(height, window.innerHeight - top - 4);
  const corner: Point = { x: forward ? width : 0, y: Math.max(40, visibleBottom) };
  const direction = forward ? -1 : 1;
  const sheet: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];

  const draw = (p: number) => {
    // The corner travels across past the far edge, rising a little on the way, so the fold sweeps diagonally.
    const target: Point = {
      x: corner.x + direction * p * (2 * width + 20),
      y: corner.y - Math.sin(Math.PI * Math.min(1, p * 1.15)) * Math.min(corner.y, width) * 0.45,
    };
    const dx = corner.x - target.x;
    const dy = corner.y - target.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.5) {
      leaf.style.clipPath = "none";
      flapWrap.style.display = "none";
      shadow.style.opacity = "0";
      return;
    }
    flapWrap.style.display = "";
    const n = { x: dx / length, y: dy / length };
    const m = { x: (corner.x + target.x) / 2, y: (corner.y + target.y) / 2 };
    leaf.style.clipPath = polygon(cut(sheet, m, n, false));
    flap.style.clipPath = polygon(cut(sheet, m, n, true));
    const k = 2 * (m.x * n.x + m.y * n.y);
    flap.style.transform = `matrix(${1 - 2 * n.x * n.x}, ${-2 * n.x * n.y}, ${-2 * n.x * n.y}, ${1 - 2 * n.y * n.y}, ${k * n.x}, ${k * n.y})`;
    // Shading runs across the fold: a highlight where the paper bends, darker toward the corner.
    const angle = Math.atan2(n.y, n.x);
    const lift = Math.min(1, length / 160);
    curl.style.transform = `translate(${m.x}px, ${m.y}px) rotate(${angle}rad)`;
    curl.style.setProperty("--reach", Math.max(60, length / 2) + "px");
    shadow.style.transform = `translate(${m.x}px, ${m.y}px) rotate(${angle}rad)`;
    shadow.style.opacity = String(lift * Math.min(1, (1 - p) * 4));
  };

  book.classList.add("is-turning-page");
  let raf = 0;
  let finished = false;
  const start = performance.now();
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    overlay.remove();
    if (book.querySelector(".page-turn")) return;
    book.classList.remove("is-turning-page");
    releaseHeight(book);
  };
  const render = () => {
    const t = Math.min(1, (performance.now() - start) / DURATION);
    const p = ease(t);
    draw(p);
    if (t < 1) raf = requestAnimationFrame(render);
    else finish();
  };
  render();
  raf = requestAnimationFrame(render);
  return finish;
}
