#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const readline = require("readline");

const DB = JSON.parse(fs.readFileSync(path.join(__dirname, "plugins.json"), "utf8"));
const SPOTIFY_GENRES = JSON.parse(fs.readFileSync(path.join(__dirname, "spotify-genres.json"), "utf8")).genres;

// ---------- ANSI helpers ----------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = (s) => c("1", s);
const dim = (s) => c("2", s);
const cyan = (s) => c("36", s);
const green = (s) => c("32", s);
const yellow = (s) => c("33", s);
const magenta = (s) => c("35", s);

const TIER_BADGE = {
  stock: green("[STOCK]"),
  free: cyan("[FREE] "),
  paid: yellow("[PAID] "),
};

// ---------- text normalization ----------
function normalize(text) {
  let t = " " + text.toLowerCase().replace(/[^a-z0-9&'\s-]/g, " ") + " ";
  // Apply multi-word synonyms first (longest keys first so "drum n bass" wins over "drum")
  const keys = Object.keys(DB.synonyms).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`(?<=^|[\\s-])${escaped}(?=$|[\\s-])`, "g"), DB.synonyms[key]);
  }
  return t.replace(/\s+/g, " ");
}

function hasKeyword(normalizedText, keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<=^|[\\s-])${escaped}(?=$|[\\s-])`).test(normalizedText);
}

// Expand any Spotify genre names found in the text into matching keywords.
// Accepts both hyphenated ("deep-house") and spaced ("deep house") forms.
function expandSpotifyGenres(normalizedText) {
  const spaced = " " + normalizedText.replace(/-/g, " ").replace(/\s+/g, " ").trim() + " ";
  const matched = [];
  let extra = "";
  for (const [genre, expansion] of Object.entries(SPOTIFY_GENRES)) {
    const name = genre.replace(/-/g, " ");
    if (spaced.includes(" " + name + " ")) {
      matched.push(genre);
      extra += " " + expansion;
    }
  }
  return { text: normalizedText + extra, matched };
}

// normalize + genre expansion: the text every matching step runs against
function prepText(description) {
  return expandSpotifyGenres(normalize(description));
}

// ---------- what the brief already covers ----------
const ASPECTS = {
  genre: [
    "trap", "drill", "phonk", "hip hop", "boom bap", "lofi", "house", "techno",
    "trance", "acid", "dubstep", "riddim", "future bass", "edm", "electro", "big room",
    "progressive", "drum and bass", "jungle", "breakbeat", "synthwave", "pop", "rnb",
    "soul", "jazz", "funk", "rock", "metal", "indie", "ambient", "cinematic",
    "orchestral", "film", "score", "chiptune", "8-bit",
  ],
  vibe: [
    "dark", "dreamy", "aggressive", "chill", "warm", "vintage", "ethereal", "gritty",
    "punchy", "wide", "emotional", "sad", "epic", "bright", "lush", "nostalgic",
    "dusty", "retro", "analog", "organic", "deep", "space",
  ],
  elements: [
    "808", "bass", "sub", "vocal", "autotune", "vocoder", "pad", "lead", "pluck",
    "piano", "keys", "bell", "guitar", "strings", "brass", "choir", "drums", "break",
    "chop", "sample", "growl", "wobble", "texture", "atmosphere", "melody",
    "supersaw", "live drums", "acoustic", "loop", "vinyl",
  ],
  stage: [
    "mixing", "mastering", "sound design", "sidechain", "eq", "compression",
    "reverb", "delay", "loud", "saturation", "distortion", "transition", "resample",
  ],
};

function coveredAspects(normalizedText) {
  const covered = {};
  for (const [aspect, words] of Object.entries(ASPECTS)) {
    covered[aspect] = words.some((w) => hasKeyword(normalizedText, w));
  }
  return covered;
}

// ---------- follow-up questions ----------
// Each question is skipped if the brief already covers that aspect.
const QUESTIONS = [
  {
    aspect: "genre",
    prompt: "What genre are you going for? (pick a family, or type any Spotify genre — afrobeat, hardstyle, k-pop, trip-hop...)",
    options: [
      "Trap / drill / phonk",
      "Lofi / chillhop / boom bap",
      "House / techno / acid",
      "Dubstep / riddim / future bass",
      "Drum & bass / jungle / breakbeat",
      "Synthwave / retro / 80s",
      "Pop / R&B / soul",
      "Cinematic / orchestral / film score",
      "Rock / metal / indie (live band feel)",
      "Ambient / experimental",
    ],
    multi: false,
  },
  {
    aspect: "vibe",
    prompt: "What's the vibe or mood? (pick any that fit)",
    options: [
      "Dark / aggressive / hard",
      "Dreamy / ethereal / lush",
      "Chill / mellow / emotional",
      "Warm / vintage / analog / dusty",
      "Bright / energetic / punchy",
      "Epic / wide / huge",
    ],
    multi: true,
  },
  {
    aspect: "elements",
    prompt: "Which elements will the track lean on? (pick any)",
    options: [
      "808s / sub bass",
      "Synth bass (growls, wobbles, reese)",
      "Vocals / autotune / vocal chops",
      "Pads / atmosphere / textures",
      "Leads / plucks / melody",
      "Piano / keys / strings",
      "Sampled drums / breaks / loops",
      "Live-sounding drums / guitar",
    ],
    multi: true,
  },
  {
    aspect: "stage",
    prompt: "Where do you most want help?",
    options: [
      "Picking sounds / sound design",
      "Creative FX & movement (stutters, sidechain, transitions)",
      "Mixing (EQ, compression, space)",
      "Mastering / getting it loud",
      "All of it — show me everything",
    ],
    multi: true,
  },
];

// Maps a chosen option label -> extra keywords fed into the matching engine.
const OPTION_KEYWORDS = {
  "Trap / drill / phonk": "trap drill phonk 808 halftime",
  "Lofi / chillhop / boom bap": "lofi boom bap hip hop vintage dusty sample chop",
  "House / techno / acid": "house techno acid 303 sidechain filter",
  "Dubstep / riddim / future bass": "dubstep riddim future bass growl wobble edm",
  "Drum & bass / jungle / breakbeat": "drum and bass jungle breakbeat break chop",
  "Synthwave / retro / 80s": "synthwave retro 80s analog warm wide",
  "Pop / R&B / soul": "pop rnb soul vocal keys",
  "Cinematic / orchestral / film score": "cinematic orchestral film score strings epic",
  "Rock / metal / indie (live band feel)": "rock metal indie live drums acoustic guitar",
  "Ambient / experimental": "ambient experimental texture atmosphere granular evolving",

  "Dark / aggressive / hard": "dark aggressive gritty distortion",
  "Dreamy / ethereal / lush": "dreamy ethereal lush wide space",
  "Chill / mellow / emotional": "chill emotional sad",
  "Warm / vintage / analog / dusty": "warm vintage analog dusty tape saturation",
  "Bright / energetic / punchy": "bright punchy loud presence",
  "Epic / wide / huge": "epic wide space atmosphere",

  "808s / sub bass": "808 sub bass",
  "Synth bass (growls, wobbles, reese)": "bass growl wobble",
  "Vocals / autotune / vocal chops": "vocal autotune vocal chop chop",
  "Pads / atmosphere / textures": "pad atmosphere texture evolving",
  "Leads / plucks / melody": "lead pluck melody supersaw",
  "Piano / keys / strings": "piano keys strings bell",
  "Sampled drums / breaks / loops": "drums sample break loop chop",
  "Live-sounding drums / guitar": "live drums acoustic guitar drums",

  "Picking sounds / sound design": "sound design preset",
  "Creative FX & movement (stutters, sidechain, transitions)": "stutter sidechain transition glitch movement halftime filter",
  "Mixing (EQ, compression, space)": "mixing eq compression reverb delay",
  "Mastering / getting it loud": "mastering loud streaming",
  "All of it — show me everything": "sound design mixing mastering sidechain reverb",
};

const BUDGET_QUESTION = {
  prompt: "What's your plugin budget?",
  options: [
    "Stock FL Studio only — I want to use what I have",
    "Stock + free downloads",
    "Open to paid plugins — show me the best regardless",
  ],
};

// ---------- matching engine ----------
function recommend(description, opts) {
  const { text } = prepText(description);
  const results = [];

  for (const plugin of DB.plugins) {
    if (opts.tierFilter === "stock" && plugin.tier !== "stock") continue;
    if (opts.tierFilter === "free" && plugin.tier === "paid") continue;
    let score = 0;
    const reasons = [];
    for (const s of plugin.strengths) {
      const hits = s.match.filter((kw) => hasKeyword(text, kw));
      if (hits.length > 0) {
        score += s.weight + (hits.length - 1) * 0.5; // extra hits in same strength add a little
        reasons.push({ reason: s.reason, hits, weight: s.weight });
      }
    }
    if (score > 0) results.push({ plugin, score, reasons });
  }

  results.sort((a, b) => b.score - a.score);
  return { results, text };
}

// ---------- output ----------
const CATEGORY_ORDER = [
  "Synths & Sound Design",
  "Drums & Sampling",
  "Vocals",
  "Effects & Character",
  "Mixing & Space",
];

function printResults(briefSummary, results, opts) {
  console.log("");
  console.log(bold(magenta("  YOUR PLUGIN LINEUP")));
  for (const line of briefSummary) console.log(dim("  " + line));
  if (opts.tierFilter === "stock") console.log(dim("  (stock FL Studio plugins only)"));
  if (opts.tierFilter === "free") console.log(dim("  (stock & free plugins only)"));
  console.log("");

  if (results.length === 0) {
    console.log("  No strong matches found. Try describing:");
    console.log(dim("   - the genre (trap, house, lofi, dnb, dubstep, synthwave, cinematic...)"));
    console.log(dim("   - the vibe (dark, dreamy, aggressive, vintage, warm...)"));
    console.log(dim("   - key elements (808s, vocal chops, pads, live drums, autotune...)"));
    console.log(dim("   - the stage you need help with (sound design, mixing, mastering)"));
    console.log("");
    return;
  }

  const byCategory = new Map();
  for (const r of results) {
    const cat = r.plugin.category;
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(r);
  }

  const perCategory = opts.all ? Infinity : 3;
  const topScore = results[0].score;

  for (const cat of CATEGORY_ORDER) {
    const items = byCategory.get(cat);
    if (!items) continue;
    console.log(bold(cyan(`  ── ${cat} ${"─".repeat(Math.max(2, 46 - cat.length))}`)));
    for (const { plugin, reasons, score } of items.slice(0, perCategory)) {
      const fit = fitLabel(score, topScore);
      console.log(`  ${TIER_BADGE[plugin.tier]} ${bold(plugin.name)} ${dim("— " + plugin.vendor)}  ${fit}`);
      console.log(`          ${dim(plugin.summary)}`);
      // strongest reasons first
      reasons.sort((a, b) => b.weight - a.weight);
      for (const r of reasons) {
        console.log(`          ${green("✓")} ${wrap(r.reason, 70, 12)} ${dim("(matched: " + r.hits.join(", ") + ")")}`);
      }
      console.log("");
    }
  }

  const stockCount = results.filter((r) => r.plugin.tier !== "paid").length;
  console.log(dim(`  ${results.length} match${results.length === 1 ? "" : "es"} (${stockCount} stock/free). Flags: --all (every match), --free, --stock, --quick (skip questions).`));
  console.log("");
}

function fitLabel(score, topScore) {
  const ratio = score / topScore;
  if (ratio >= 0.75) return magenta("★ top pick");
  if (ratio >= 0.4) return dim("strong fit");
  return dim("worth a look");
}

function wrap(text, width, indent) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > width) {
      lines.push(line.trim());
      line = w;
    } else {
      line += " " + w;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines.join("\n" + " ".repeat(indent));
}

// ---------- interview ----------
function makeAsker() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: process.stdin.isTTY,
  });
  // Buffer lines ourselves: with piped input, lines can arrive (and would be
  // dropped by rl.question) before the next question starts listening.
  const queue = [];
  let closed = false;
  let pending = null;
  rl.on("line", (line) => {
    if (pending) {
      const resolve = pending;
      pending = null;
      resolve(line);
    } else {
      queue.push(line);
    }
  });
  // If stdin ends (piped input runs out), treat every remaining question as skipped
  rl.on("close", () => {
    closed = true;
    if (pending) {
      const resolve = pending;
      pending = null;
      resolve("");
    }
  });
  const ask = (q) => {
    process.stdout.write(q);
    if (queue.length > 0) return Promise.resolve(queue.shift());
    if (closed) return Promise.resolve("");
    return new Promise((resolve) => {
      pending = resolve;
    });
  };
  return { ask, close: () => { if (!closed) rl.close(); } };
}

// Parse "1,3" / "1 3" style answers into option labels; anything else is free text.
function parseChoices(answer, options, multi) {
  const trimmed = answer.trim();
  if (!trimmed) return { labels: [], freeText: "" };
  const tokens = trimmed.split(/[\s,]+/);
  if (tokens.every((t) => /^\d+$/.test(t))) {
    const picked = tokens
      .map((t) => options[parseInt(t, 10) - 1])
      .filter(Boolean);
    if (picked.length > 0) return { labels: multi ? picked : picked.slice(0, 1), freeText: "" };
  }
  return { labels: [], freeText: trimmed };
}

async function askQuestion(asker, q) {
  console.log("");
  console.log(bold(`  ${q.prompt}`));
  q.options.forEach((opt, i) => console.log(`    ${cyan(String(i + 1).padStart(2))}. ${opt}`));
  const hint = q.multi
    ? "pick numbers like 1,3 — or type your own words — Enter to skip"
    : "pick a number — or type your own words — Enter to skip";
  const answer = await asker.ask(dim(`  (${hint}) `) + bold("> "));
  return parseChoices(answer, q.options, q.multi);
}

async function runInterview(asker, initialBrief, opts) {
  const summaryLines = [`Brief: "${initialBrief.trim()}"`];
  let combined = initialBrief;
  const prep = prepText(initialBrief);
  const covered = coveredAspects(prep.text);
  if (prep.matched.length > 0) {
    covered.genre = true; // a recognized Spotify genre counts as genre info
    summaryLines.push(`Detected genre${prep.matched.length > 1 ? "s" : ""}: ${prep.matched.join(", ")}`);
  }

  console.log("");
  console.log(dim("  A few quick questions to sharpen the picks (Enter skips any of them)."));

  for (const q of QUESTIONS) {
    if (covered[q.aspect]) continue; // brief already covers this — don't re-ask
    const { labels, freeText } = await askQuestion(asker, q);
    if (labels.length > 0) {
      combined += " " + labels.map((l) => OPTION_KEYWORDS[l] || l).join(" ");
      summaryLines.push(`${q.aspect[0].toUpperCase() + q.aspect.slice(1)}: ${labels.join(", ")}`);
    } else if (freeText) {
      combined += " " + freeText;
      summaryLines.push(`${q.aspect[0].toUpperCase() + q.aspect.slice(1)}: ${freeText}`);
    }
  }

  // Budget question (skipped when a tier flag was passed on the command line)
  if (!opts.tierFilter) {
    const { labels, freeText } = await askQuestion(asker, { ...BUDGET_QUESTION, multi: false });
    const choice = labels[0] || "";
    if (choice.startsWith("Stock FL Studio only")) opts.tierFilter = "stock";
    else if (choice.startsWith("Stock + free")) opts.tierFilter = "free";
    else if (freeText && /stock/i.test(freeText)) opts.tierFilter = "stock";
    else if (freeText && /free/i.test(freeText)) opts.tierFilter = "free";
    if (opts.tierFilter) summaryLines.push(`Budget: ${choice || freeText}`);
  }

  return { combined, summaryLines };
}

// ---------- CLI ----------
function printHelp() {
  console.log(`
${bold("FL Plugin Advisor")} — describe your track, answer a few questions, get plugin picks with reasons.

${bold("Usage:")}
  node index.js "dark trap beat with hard 808s"     ${dim("brief + follow-up questions")}
  node index.js --quick "dreamy lofi, soft piano"   ${dim("brief only, no questions")}
  node index.js                                     ${dim("fully interactive")}

${bold("Options:")}
  --quick   Skip the follow-up questions, recommend from the brief alone
  --stock   Only stock FL Studio plugins
  --free    Stock + free plugins (no paid)
  --all     Show every match per category (default: top 3)
  --genres  List all recognized Spotify genres
  --help    Show this help

Genres from Spotify's seed taxonomy (deep-house, trip-hop, k-pop, hardstyle...)
are recognized anywhere in your brief or answers — see --genres for the list.
`);
}

function printGenres() {
  const names = Object.keys(SPOTIFY_GENRES).sort();
  console.log("");
  console.log(bold(`  ${names.length} recognized Spotify genres`) + dim("  (type them with spaces or hyphens)"));
  console.log("");
  const colWidth = Math.max(...names.map((n) => n.length)) + 2;
  const cols = Math.max(1, Math.floor(78 / colWidth));
  for (let i = 0; i < names.length; i += cols) {
    console.log("  " + names.slice(i, i + cols).map((n) => n.padEnd(colWidth)).join(""));
  }
  console.log("");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) return printHelp();
  if (args.includes("--genres")) return printGenres();

  const opts = {
    tierFilter: args.includes("--stock") ? "stock" : args.includes("--free") ? "free" : null,
    all: args.includes("--all"),
    quick: args.includes("--quick"),
  };

  let initialBrief = args.filter((a) => !a.startsWith("--")).join(" ").trim();

  if (opts.quick && initialBrief) {
    const { results } = recommend(initialBrief, opts);
    printResults([`Brief: "${initialBrief.trim()}"`], results, opts);
    return;
  }

  const asker = makeAsker();
  try {
    console.log("");
    console.log(bold(magenta("  FL PLUGIN ADVISOR")));
    if (!initialBrief) {
      console.log("  Describe the track you want to make — genre, vibe, elements, anything.");
      initialBrief = (await asker.ask(bold("  > "))).trim();
      if (!initialBrief || ["quit", "exit", "q"].includes(initialBrief.toLowerCase())) return;
    }

    const { combined, summaryLines } = await runInterview(asker, initialBrief, opts);
    const { results } = recommend(combined, opts);
    printResults(summaryLines, results, opts);
  } finally {
    asker.close();
  }
}

main();
