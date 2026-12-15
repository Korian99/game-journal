import { effectiveCoverUrl } from "@/lib/covers";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { canvasPng, loadCover, recapMonthName, recapTextLines } from "./recap-export";
import { streakText, type YearRecap } from "./year-recap";

export type YearRecapPngInput = {
  year: number;
  recap: YearRecap;
  finishedPlaythroughs: number;
  uniqueGames: number;
  excludedDates: number;
  highlight?: JournalEntry;
  note?: string;
  theme: "light" | "dark";
};

const left = 72;
const width = 936;
const serif = "Georgia";
const sans = "Trebuchet MS";
// Store covers are 460 × 215, so these shapes show them whole.
const coverSlots = [
  { x: left, y: 250, width: 635, height: 297 },
  { x: 731, y: 250, width: 277, height: 129 },
  { x: 731, y: 418, width: 277, height: 129 },
];

/** The chosen game goes first, then the best reviews that fill the other places. */
export function yearRecapCovers(topGames: JournalEntry[], highlight?: JournalEntry) {
  const id = (game: JournalEntry) => game.gameId ?? game.id;
  return highlight
    ? [highlight, ...topGames.filter((game) => id(game) !== id(highlight))].slice(0, 3)
    : topGames;
}

export async function createYearRecapPng(input: YearRecapPngInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la imagen.");
  const dark = input.theme === "dark";
  const background = dark ? "#11130f" : "#ede5d8";
  const foreground = dark ? "#edece5" : "#332a21";
  const muted = dark ? "#969c8c" : "#7a6957";
  const accent = dark ? "#e5bc6b" : "#a46b32";
  const raised = dark ? "#2b3025" : "#d8c9b3";
  const { recap } = input;

  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    color: string,
    maxWidth = width,
    align: CanvasTextAlign = "left",
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    const [line] = recapTextLines(value, maxWidth, (part) => ctx.measureText(part).width, 1);
    ctx.fillText(line ?? "", x, y);
    ctx.textAlign = "left";
  };
  const box = (x: number, y: number, w: number, h: number, radius: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  };

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(left, 72, width, 12);
  text(`Mi ${input.year} en juegos`, left, 180, `bold 78px ${serif}`, foreground);

  const games = yearRecapCovers(recap.topGames, input.highlight);
  const covers = await Promise.all(
    games.map((game) => {
      const url = effectiveCoverUrl(game.cover);
      return url ? loadCover(url) : undefined;
    }),
  );
  if (!games.length) {
    box(left, 250, width, 297, 16, raised);
    text("Sin reseñas este año", 540, 410, `bold 34px ${serif}`, muted, 800, "center");
  }
  games.forEach((game, index) => {
    const slot = coverSlots[index];
    const cover = covers[index];
    const main = index === 0;
    box(slot.x, slot.y, slot.width, slot.height, 16, raised);
    if (cover) {
      const scale = Math.max(slot.width / cover.width, slot.height / cover.height);
      const w = cover.width * scale;
      const h = cover.height * scale;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(slot.x, slot.y, slot.width, slot.height, 16);
      ctx.clip();
      ctx.drawImage(cover, slot.x + (slot.width - w) / 2, slot.y + (slot.height - h) / 2, w, h);
      ctx.restore();
    } else {
      text(game.title.slice(0, 1).toLocaleUpperCase("es"), slot.x + slot.width / 2, slot.y + slot.height / 2 + 24, `bold 72px ${serif}`, accent, 200, "center");
    }
    if (game.rating != null) {
      const size = main ? { w: 92, h: 70, font: 40 } : { w: 62, h: 48, font: 27 };
      const x = slot.x + slot.width - size.w - 12;
      const y = slot.y + slot.height - size.h - 12;
      box(x, y, size.w, size.h, 12, accent);
      text(String(game.rating), x + size.w / 2, y + size.h / 2 + size.font * 0.34, `bold ${size.font}px ${serif}`, background, size.w, "center");
    }
    text(game.title, slot.x, slot.y + slot.height + (main ? 40 : 27), `${main ? "bold 30" : 21}px ${serif}`, foreground, slot.width);
  });
  if (input.highlight)
    text("MI DESTACADO", left, 234, `bold 18px ${sans}`, accent);

  const metrics = [
    [input.finishedPlaythroughs, input.finishedPlaythroughs === 1 ? "partida terminada" : "partidas terminadas"],
    [input.uniqueGames, input.uniqueGames === 1 ? "juego terminado" : "juegos terminados"],
    [Math.round(recap.hours), "horas registradas"],
    [recap.streak?.months ?? 0, recap.streak?.months === 1 ? "mes de racha" : "meses de racha"],
  ] as const;
  metrics.forEach(([value, label], index) => {
    const x = left + index * 240;
    text(value.toLocaleString("es-AR"), x, 688, `bold 76px ${serif}`, accent, 225);
    text(label, x, 734, `22px ${sans}`, foreground, 225);
  });

  const { streak } = recap;
  const most = Math.max(1, ...recap.finishedByMonth);
  text("TERMINADOS POR MES", left, 790, `bold 18px ${sans}`, accent);
  recap.finishedByMonth.forEach((count, index) => {
    const x = left + index * 79;
    const inStreak = !!streak && index + 1 >= streak.from && index + 1 <= streak.to;
    const height = count ? 14 + (count / most) * 64 : 4;
    box(x, 906 - height, 67, height, Math.min(6, height / 2), inStreak ? accent : raised);
    if (count)
      text(String(count), x + 33.5, 898 - height, `bold 18px ${sans}`, foreground, 67, "center");
    text(recapMonthName(index + 1).slice(0, 3), x + 33.5, 932, `19px ${sans}`, inStreak ? foreground : muted, 67, "center");
  });
  text(streakText(streak), left, 968, `21px ${sans}`, foreground);

  if (recap.platforms.length)
    text("DÓNDE JUGUÉ", left, 1022, `bold 18px ${sans}`, accent);
  const platforms = recap.platforms.slice(0, 3);
  platforms.forEach(({ name, count }, index) => {
    const y = 1058 + index * 36;
    text(name, left, y, `22px ${sans}`, foreground, 280);
    box(370, y - 17, Math.max(16, (count / platforms[0].count) * 480), 18, 9, accent);
    text(`${count} ${count === 1 ? "partida" : "partidas"}`, 1008, y, `20px ${sans}`, muted, 150, "right");
  });

  if (input.note?.trim()) {
    ctx.font = `italic 23px ${sans}`;
    ctx.fillStyle = foreground;
    recapTextLines(input.note, width, (value) => ctx.measureText(value).width, 3).forEach(
      (line, index) => ctx.fillText(line, left, 1178 + index * 30),
    );
  }
  ctx.fillStyle = accent;
  ctx.fillRect(left, 1268, width, 3);
  text("MI DIARIO DE JUEGOS", left, 1310, `20px ${sans}`, foreground);
  if (input.excludedDates)
    text(
      `${input.excludedDates} ${input.excludedDates === 1 ? "partida terminada" : "partidas terminadas"} sin fecha precisa (colección completa)`,
      1008, 1310, `17px ${sans}`, muted, 600, "right",
    );
  return canvasPng(canvas);
}
