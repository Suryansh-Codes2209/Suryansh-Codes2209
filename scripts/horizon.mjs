#!/usr/bin/env node
// Draws my contribution year as SVG, with no dependencies.
//
//   assets/horizon-{dark,light}.svg  a sunrise over twelve ridges, one ridge per month
//   assets/trace-{dark,light}.svg    a thin strip, one column of blocks per week
//
// Run:  GH_TOKEN=$(gh auth token) node scripts/horizon.mjs
// Opts: --login <user>   --from <saved GraphQL response.json>   --only horizon|trace
//
// Text is drawn from scripts/glyphs.json (Anek Latin and Martian Mono outlines),
// because an SVG shown through <img> cannot load web fonts.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const LOGIN = arg("login", process.env.GH_LOGIN || "Suryansh-Codes2209");
const NAME = arg("name", "Suryansh Chaudhary");
const ROLE = arg("role", "Full stack AI engineer in Bangalore");

const THEMES = {
  // black plate, sand ink, blue sun
  dark: { plate: "#0F0F0E", edge: "#2A2A27", ink: "#D8CBB3", text: "#D8CBB3", sun: "#2F6BFF", bare: "#D8CBB3" },
  // sand plate, blue ink, charcoal words
  light: { plate: "#D8CBB3", edge: "#C9BBA0", ink: "#2F6BFF", text: "#1E1E1C", sun: "#2F6BFF", bare: "#1E1E1C" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const n = (v) => (Math.round(v * 10) / 10).toString();
const commas = (v) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// ---------- data ----------

async function load() {
  const from = arg("from");
  let json;
  if (from) {
    json = JSON.parse(readFileSync(from, "utf8"));
  } else {
    const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
    if (!token) throw new Error("Set GH_TOKEN (or pass --from file.json)");
    const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "horizon-svg" },
      body: JSON.stringify({ query, variables: { login: LOGIN } }),
    });
    if (!res.ok) throw new Error(`GitHub GraphQL ${res.status}`);
    json = await res.json();
    if (json.errors) throw new Error(JSON.stringify(json.errors));
  }
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })));
  return { total: cal.totalContributions, weeks, days: weeks.flat() };
}

// The last twelve calendar months. The running month joins once it has ten days in it.
function byMonth(days) {
  const map = new Map();
  for (const d of days) {
    const key = d.date.slice(0, 7);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(d.count);
  }
  let months = [...map.entries()].map(([key, counts]) => ({ key, counts, label: MONTHS[+key.slice(5) - 1] }));
  if (months.at(-1).counts.length < 10) months.pop();
  return months.slice(-12);
}

// ---------- text as paths ----------

const GLYPHS = JSON.parse(readFileSync(join(ROOT, "scripts/glyphs.json"), "utf8"));

function measure(str, font, size) {
  let w = 0;
  for (const ch of str) w += (GLYPHS[font][ch] || GLYPHS[font][" "])[0];
  return (w * size) / 1000;
}

function text(str, { font = "mono", x, y, size, fill, anchor = "start", opacity = 1 }) {
  const width = measure(str, font, size);
  const x0 = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  let adv = 0;
  let out = "";
  for (const ch of str) {
    const g = GLYPHS[font][ch] || GLYPHS[font][" "];
    if (g[1]) out += `<path transform="translate(${adv})" d="${g[1]}"/>`;
    adv += g[0];
  }
  const s = size / 1000;
  return `<g transform="translate(${n(x0)} ${n(y)}) scale(${s})" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ""}>${out}</g>`;
}

// ---------- horizon ----------

function horizon({ total, days }, t) {
  const W = 1200, H = 440;
  const Y0 = 204; // the horizon line
  const months = byMonth(days);
  const first = months[0], last = months.at(-1);

  // soften each month a little, then scale every ridge against the busiest day of the year
  const soft = months.map((m) =>
    m.counts.map((c, i, a) => ((a[i - 1] ?? c) + 2 * c + (a[i + 1] ?? c)) / 4),
  );
  const peak = Math.max(1, ...soft.flat());

  const parts = [];
  parts.push(`<clipPath id="plate"><rect width="${W}" height="${H}" rx="14"/></clipPath>`);
  parts.push(`<rect width="${W}" height="${H}" rx="14" fill="${t.plate}"/>`);
  parts.push(`<g clip-path="url(#plate)">`);

  // sky: ruled lines that crowd toward the horizon and stop short of the sun
  const SUN = { x: 846, y: Y0 + 6, r: 96 };
  let sky = "";
  for (let k = 0; k < 15; k++) {
    const y = Y0 - 5 - Math.pow(k, 1.55) * 1.75;
    if (y < 124) break;
    const dy = Math.abs(y - SUN.y);
    const halo = SUN.r + 16;
    if (dy < halo) {
      const dx = Math.sqrt(halo * halo - dy * dy);
      sky += `M0 ${n(y)}H${n(SUN.x - dx)}M${n(SUN.x + dx)} ${n(y)}H${W}`;
    } else {
      sky += `M0 ${n(y)}H${W}`;
    }
  }
  parts.push(`<path d="${sky}" stroke="${t.ink}" stroke-width="1" opacity="0.2" fill="none"/>`);

  // sun
  parts.push(`<circle cx="${SUN.x}" cy="${SUN.y}" r="${SUN.r}" fill="${t.sun}"/>`);

  // ground, then the horizon line itself
  parts.push(`<rect y="${Y0}" width="${W}" height="${H - Y0}" fill="${t.plate}"/>`);
  parts.push(`<path d="M0 ${Y0}H${W}" stroke="${t.ink}" stroke-width="1" opacity="0.55"/>`);

  // ridges, far (oldest month) to near (latest month)
  months.forEach((m, i) => {
    const d = months.length > 1 ? i / (months.length - 1) : 1; // 0 far, 1 near
    const base = Y0 + 12 + (H - Y0 - 6) * Math.pow(d, 1.5);
    const amp = 20 + 100 * d;
    const vals = soft[i];
    const x0 = -8, x1 = W + 8;
    const pts = vals.map((v, j) => [
      x0 + ((x1 - x0) * j) / (vals.length - 1),
      base - amp * Math.sqrt(v / peak),
    ]);
    const yAt = (x) => {
      const f = ((x - x0) / (x1 - x0)) * (pts.length - 1);
      const a = Math.max(0, Math.min(pts.length - 2, Math.floor(f)));
      return pts[a][1] + (pts[a + 1][1] - pts[a][1]) * (f - a);
    };
    const line = pts.map(([x, y], j) => `${j ? "L" : "M"}${n(x)} ${n(y)}`).join("");

    // engraved hatching: short slanted strokes, longer where the ridge stands taller
    let hatch = "";
    const step = 5 + 3 * (1 - d);
    for (let x = 0; x <= W; x += step) {
      const y = yAt(x);
      const rise = base - y;
      if (rise < 3) continue;
      const len = 3 + rise * 0.5;
      hatch += `M${n(x)} ${n(y + 1.5)}l${n(-len * 0.3)} ${n(len)}`;
    }
    const ink = 0.4 + 0.6 * d;
    parts.push(
      `<path d="${line}L${x1} ${H + 20}L${x0} ${H + 20}Z" fill="${t.plate}"/>` +
        (hatch ? `<path d="${hatch}" stroke="${t.ink}" stroke-width="0.9" opacity="${n(ink * 0.45)}" fill="none"/>` : "") +
        `<path d="${line}" stroke="${t.ink}" stroke-width="${n(0.9 + 0.6 * d)}" opacity="${n(ink)}" fill="none" stroke-linejoin="round"/>`,
    );
  });

  parts.push(`</g>`);

  // words
  parts.push(text(NAME, { font: "anek", x: 44, y: 76, size: 40, fill: t.text }));
  parts.push(text(ROLE, { x: 45, y: 104, size: 12.5, fill: t.text, opacity: 0.72 }));
  parts.push(text(`${commas(total)} contributions`, { x: W - 44, y: 62, size: 12.5, fill: t.text, anchor: "end" }));
  parts.push(
    text(`${first.label} ${first.key.slice(0, 4)} to ${last.label} ${last.key.slice(0, 4)}, one ridge a month`, {
      x: W - 44, y: 84, size: 11, fill: t.text, anchor: "end", opacity: 0.6,
    }),
  );

  const label = `${NAME}, ${ROLE}. A sunrise over twelve ridges, one for each month of the past year, drawn from ${commas(total)} GitHub contributions.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">\n<title>${label}</title>\n${parts.join("\n")}\n</svg>\n`;
}

// ---------- trace ----------

function trace({ total, weeks }, t) {
  const W = 1200, H = 132;
  const sums = weeks.map((w) => w.reduce((a, d) => a + d.count, 0));
  const peak = Math.max(1, ...sums);
  const peakAt = sums.indexOf(peak);
  const ROWS = 9, CELL = 7, GAP = 3;
  const pitch = W / sums.length;
  const floor = 96;
  let dim = "", ink = "", hot = "";
  sums.forEach((s, i) => {
    const x = i * pitch + (pitch - CELL) / 2;
    const rows = s === 0 ? 0 : Math.max(1, Math.round(Math.sqrt(s / peak) * ROWS));
    if (rows === 0) {
      dim += `M${n(x)} ${floor - CELL}h${CELL}v${CELL}h${-CELL}z`;
      return;
    }
    for (let r = 0; r < rows; r++) {
      const cell = `M${n(x)} ${floor - CELL - r * (CELL + GAP)}h${CELL}v${CELL}h${-CELL}z`;
      if (i === peakAt) hot += cell;
      else ink += cell;
    }
  });
  const parts = [
    `<path d="${dim}" fill="${t.bare}" opacity="0.22"/>`,
    `<path d="${ink}" fill="${t.bare}"/>`,
    `<path d="${hot}" fill="${t.sun}"/>`,
    text(`${commas(total)} contributions in ${sums.length} weeks`, { x: (pitch - CELL) / 2, y: 124, size: 12, fill: t.bare, opacity: 0.75 }),
    text(`busiest week ${commas(peak)}`, { x: W - (pitch - CELL) / 2, y: 124, size: 12, fill: t.sun, anchor: "end" }),
  ];
  const label = `My last ${sums.length} weeks on GitHub as columns of blocks: ${commas(total)} contributions, busiest week ${commas(peak)}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">\n<title>${label}</title>\n${parts.join("\n")}\n</svg>\n`;
}

// ---------- write ----------

const data = await load();
const only = arg("only");
mkdirSync(join(ROOT, "assets"), { recursive: true });
for (const [name, theme] of Object.entries(THEMES)) {
  if (only !== "trace") writeFileSync(join(ROOT, `assets/horizon-${name}.svg`), horizon(data, theme));
  if (only !== "horizon") writeFileSync(join(ROOT, `assets/trace-${name}.svg`), trace(data, theme));
}
console.log(`Drew ${commas(data.total)} contributions for ${LOGIN}.`);
