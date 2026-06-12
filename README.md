# FL Plugin Advisor

Describe the track you want to make, answer a few quick follow-up questions, and get FL Studio plugin recommendations with the reasoning behind each pick.

Covers **stock FL Studio plugins** (Sytrus, Harmor, Gross Beat, Maximus, Slicex...) plus **popular third-party plugins** (Serum, Vital, FabFilter, Valhalla, RC-20...), with free options clearly badged.

Completely open source (MIT) — contributions to the plugin database and genre mappings are very welcome.

## Getting started

You need [Node.js](https://nodejs.org) 16 or newer. There are no dependencies to install.

```sh
git clone https://github.com/blank0x0/fl-plugin-advisor.git
cd fl-plugin-advisor
node index.js
```

## Usage

```sh
# Describe your track, then answer follow-up questions
node index.js "dark trap beat with hard 808s and autotuned vocals"

# Fully interactive — it asks for the brief too
node index.js

# Skip the questions, recommend from the brief alone
node index.js --quick "melodic dubstep with huge growls"

# Pre-set the budget filter (skips the budget question)
node index.js --stock "drill beat"     # stock FL plugins only
node index.js --free "dreamy lofi"     # stock + free, no paid

# Show every match instead of the top 3 per category
node index.js --all "synthwave with retro pads"

# List every recognized Spotify genre
node index.js --genres
```

## Spotify genres

The advisor understands the **113 genres from Spotify's seed taxonomy** ([spotify-genres.json](spotify-genres.json)) — `deep-house`, `trip-hop`, `k-pop`, `hardstyle`, `afrobeat`, `metalcore`, `bossanova`, and so on. Type them anywhere (brief or answers), with hyphens or spaces. Each genre expands into the matching vocabulary, so "hardstyle banger" knows you want aggressive EDM tools and "trip-hop" pulls in dark, sample-based, vintage-leaning picks. A recognized genre also counts as your genre answer, so that follow-up question gets skipped.

(Spotify retired the live genre-seeds API in late 2024, so the taxonomy is embedded — no API key or internet needed.)

## How it works

1. Your description is normalized and run through a synonym map (`808s` → `808`, `lo-fi` → `lofi`, `dnb` → `drum and bass`, etc.).
2. The advisor checks which aspects your brief already covers — **genre, vibe, elements, production stage** — and asks short multiple-choice follow-ups only for the gaps, plus your plugin **budget**. Press Enter to skip any question; free-text answers work too.
3. Each plugin in [plugins.json](plugins.json) has curated **strengths** — keyword sets with weights and a hand-written reason.
4. Plugins are scored against the combined brief + answers, grouped by role (Synths, Drums, Vocals, Effects, Mixing), and labeled `★ top pick` / `strong fit` / `worth a look` by relative score. Each pick shows *why* it matched.

Badges: `[STOCK]` ships with FL Studio · `[FREE]` free download · `[PAID]` third-party purchase.

## Developing

The whole tool is three files — no build step, no dependencies:

| File | What it is |
|---|---|
| [index.js](index.js) | The CLI: normalization, synonym expansion, genre expansion, the interview flow, scoring, and output rendering |
| [plugins.json](plugins.json) | The plugin database (the heart of the project) and the slang/synonym map |
| [spotify-genres.json](spotify-genres.json) | Spotify's seed-genre taxonomy mapped to matching keywords |

Run it directly with `node index.js` after any change — there's nothing to compile.

### How a recommendation happens (reading order for `index.js`)

1. `normalize()` lowercases the brief and applies the `synonyms` map (`808s` → `808`, `dnb` → `drum and bass`).
2. `expandSpotifyGenres()` appends each recognized genre's keyword expansion to the text.
3. `coveredAspects()` decides which interview questions to skip; `runInterview()` asks the rest and folds answers (via `OPTION_KEYWORDS`) into the brief.
4. `recommend()` scores every plugin: each matched *strength* adds its weight, plus 0.5 per extra keyword hit within the same strength.
5. `printResults()` groups by category, keeps the top 3 per category (all with `--all`), and labels fit relative to the top score.

### Adding a plugin

Add an entry to `plugins.json` → `plugins`:

```json
{
  "name": "My Plugin",
  "vendor": "Vendor",
  "tier": "stock | free | paid",
  "category": "Synths & Sound Design",
  "summary": "One-line description.",
  "strengths": [
    { "match": ["keyword", "another"], "weight": 3, "reason": "Why it fits briefs that mention these." }
  ]
}
```

Guidelines:

- `category` must be one of: `Synths & Sound Design`, `Drums & Sampling`, `Vocals`, `Effects & Character`, `Mixing & Space` (see `CATEGORY_ORDER` in `index.js`).
- `weight` 3 = genre-defining fit, 2 = strong fit, 1 = honorable mention.
- Write the `reason` as a *why*, not a feature list — it's shown verbatim to the user.
- Prefer keywords that already exist in the vocabulary (grep `plugins.json` first) so genre expansions light your plugin up too.

### Adding slang or a genre

- New abbreviations/slang go in `plugins.json` → `synonyms` (maps variant → canonical keyword).
- New genres go in `spotify-genres.json` → `genres` (maps genre name → space-separated keywords from the existing vocabulary). Hyphenated keys match both `deep-house` and `deep house`.

### Testing

There's no test suite yet (a great first contribution!). To smoke-test, pipe answers through the interview:

```sh
printf "2\n3,4\n3\n2\n" | node index.js "a beat with soft piano"   # macOS/Linux
"2`n3,4`n3`n2`n" | node index.js "a beat with soft piano"          # PowerShell
```

and check `--quick`, `--stock`/`--free`, and `--genres` still behave.

## Contributing

Issues and pull requests are welcome — especially new plugins, better reasons, more slang synonyms, and genre mapping fixes. Keep the tool dependency-free.

## License

[MIT](LICENSE)
