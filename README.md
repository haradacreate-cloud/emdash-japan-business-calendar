# Japan Business Calendar

Japanese public holidays (Cabinet Office data) plus your own closing days and
business hours: shows whether you are open today, the next business day, and
openingHours JSON-LD for search engines.

**No permissions, no network requests.** The plugin declares zero
capabilities. Settings are stored in the plugin's own settings space and the
holiday data is bundled — nothing leaves your site.

## What it does

- **Public JSON route** — `GET /_emdash/api/plugins/japan-business-calendar/today`
  returns today's judgement (open/closed now, next business day, next public
  holiday) with ready-made display texts.
- **Dashboard widget** — "本日の営業日" (Today's business day) on the admin
  dashboard.
- **Settings page** — weekly closing days, business hours, whether public
  holidays are closing days, your own closing days (date + label, e.g.
  year-end holidays), and the display texts.
- **JSON-LD** — when a business name is set, the plugin contributes
  `openingHoursSpecification` (and `specialOpeningHoursSpecification` for
  upcoming closures) to every page's `<head>` via the `page:metadata` hook.
- **Bundled Astro component** — `BusinessCalendar.astro` (see below) renders
  "open today / closed today" and the next business day on your site.

All date/time judgement is fixed to **Asia/Tokyo**, regardless of server or
visitor timezone. This plugin is for businesses located in Japan.

## Display on your site

Sandboxed plugins cannot inject markup into your public pages, so the display
piece ships as an Astro component in this repository:

1. Copy `site/BusinessCalendar.astro` from
   <https://github.com/haradacreate-cloud/emdash-japan-business-calendar>
   into your site (e.g. `src/components/`).
2. Put it in your layout or any page:

   ```astro
   ---
   import BusinessCalendar from "../components/BusinessCalendar.astro";
   ---
   <BusinessCalendar />
   ```

   Options: `<BusinessCalendar showNextOpen={false} />` hides the
   next-business-day line on closing days; `class` adds a CSS class.
   The component adds `is-open` / `is-closed` classes so you can style the
   states with your own CSS.

The component fetches the public route from the visitor's browser, so it also
works on fully static sites. If the fetch fails it renders nothing. On
server-rendered sites you can instead fetch the same route in frontmatter and
embed the `texts` values in the initial HTML.

## The `today` route

```json
{
  "date": "2027-01-01",
  "weekday": 5,
  "weekdayLabel": "金",
  "isHoliday": true,
  "holidayName": "元日",
  "isCustomClosure": false,
  "closureLabel": null,
  "isWeeklyClosed": false,
  "isBusinessDay": false,
  "businessHours": { "open": "09:00", "close": "18:00" },
  "isOpenNow": false,
  "nextOpenDate": "2027-01-02",
  "nextHoliday": { "date": "2027-01-11", "name": "成人の日" },
  "texts": {
    "status": "本日は休業日です",
    "nextOpen": "次回営業日は1月2日（土）です"
  },
  "holidayData": { "available": true, "from": "2026-01-01", "to": "2027-12-31" }
}
```

Notes:

- With no settings saved yet, defaults apply (closed on Sundays, closed on
  public holidays, no business hours) — the route never errors.
- `isOpenNow` is `null` when business hours are not set.
- Outside the bundled holiday period, `isHoliday` is `null` (unknown, not
  "not a holiday") and `holidayData.available` is `false`.
- The route is cached for up to 5 minutes (`Cache-Control: public,
  max-age=300`), so settings changes can take a few minutes to show.

## JSON-LD notes

The JSON-LD contribution only reaches the page if your theme renders
`<EmDashHead>` from `emdash/ui` (the standard themes do). If your theme does
not, no JSON-LD is emitted; as a fallback you can paste an equivalent static
`<script type="application/ld+json">` block into your layout yourself, based
on the output format above. When business hours are unset, no
`openingHoursSpecification` is emitted (the plugin never guesses hours).

## Holiday data

- Source: the Cabinet Office's official "国民の祝日" CSV
  (<https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html>), converted by
  `tools/generate-holidays.mjs` in this repository.
- Bundled period: **2026–2027** (data as of December 2026).
- Substitute holidays （振替休日） and citizens' holidays （国民の休日） are
  rows of the CSV itself (named 「休日」 in the CSV) — the plugin never
  re-implements the holiday rules.
- The data is refreshed in a plugin update about once a year (the Cabinet
  Office publishes the next year's holidays around February). Updating the
  plugin is all you need to do; your settings carry over.

## Troubleshooting

- **The plugin does not run on a self-hosted Node site**: sandboxed plugins
  need a sandbox runner. Configure `sandboxRunner:
  "@emdash-cms/sandbox-workerd/sandbox"` in your EmDash config (install
  `@emdash-cms/sandbox-workerd`).
- **Nothing is displayed by the component**: check that the plugin is
  activated and that `/_emdash/api/plugins/japan-business-calendar/today`
  returns JSON in your browser.

## Develop

```sh
pnpm install
pnpm run validate
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run bundle
```

Regenerate the bundled holiday data (defaults to the current and next year):

```sh
node tools/generate-holidays.mjs --check
```

## License

MIT © AID-SIDE
