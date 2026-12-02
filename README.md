# Japan Business Calendar

日本の祝日（内閣府データ）と、店舗・事業者ごとの定休日・営業時間をもとに、「本日は営業中か」「次回営業日はいつか」を表示し、検索エンジン向けに openingHours の JSON-LD を出力するプラグインです。

Japanese first, English below — [English version](#english)

**権限ゼロ・外部通信なし。** このプラグインは capability を一切宣言しません。設定はプラグイン自身の設定領域に保存され、祝日データは同梱されているため、サイトの外に情報が送信されることはありません。

## できること

- **公開JSONルート** — `GET /_emdash/api/plugins/japan-business-calendar/today` が、当日の判定（営業中／休業中、次回営業日、次の祝日）を、表示用に整えた文言とともに返します。
- **ダッシュボードウィジェット** — 管理画面のダッシュボードに「本日の営業日」を表示します。
- **設定ページ** — 週の定休日、営業時間、祝日を休業日にするかどうか、独自の休業日（日付＋ラベル。例：年末年始休業）、表示文言を設定できます。
- **JSON-LD** — 店舗・事業者名を設定すると、`page:metadata` フックを通じて全ページの `<head>` に `openingHoursSpecification`（直近の休業日については `specialOpeningHoursSpecification`）を出力します。
- **同梱Astroコンポーネント** — `BusinessCalendar.astro`（後述）が、サイト上に「本日営業中／本日休業」と次回営業日を表示します。

日付・時刻の判定は、サーバーや訪問者のタイムゾーンにかかわらず **Asia/Tokyo 固定** です。このプラグインは日本国内の店舗・事業者を対象としています。

## サイトへの表示

サンドボックス版プラグインは公開ページへ直接マークアップを挿入できないため、表示部品はAstroコンポーネントとしてこのリポジトリに同梱しています。

1. このリポジトリ <https://github.com/haradacreate-cloud/emdash-japan-business-calendar> の `site/BusinessCalendar.astro` を、サイト側（例：`src/components/`）へコピーします。
2. レイアウトまたは任意のページに置きます。

   ```astro
   ---
   import BusinessCalendar from "../components/BusinessCalendar.astro";
   ---
   <BusinessCalendar />
   ```

   オプション：`<BusinessCalendar showNextOpen={false} />` で休業日の次回営業日の行を隠せます。`class` でCSSクラスを追加できます。コンポーネントは状態に応じて `is-open` / `is-closed` クラスを付けるため、色分けなどはサイト側のCSSで調整できます。

コンポーネントは訪問者のブラウザから公開ルートを fetch するため、完全な静的サイトでも動作します。fetch に失敗した場合は何も表示しません。サーバーサイドレンダリングのサイトでは、フロントマターで同じルートを fetch し、`texts` の値を初期HTMLに埋め込むこともできます。

## `today` ルート

プラグインが返すペイロードは次の形式です。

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

補足：

- 実際のHTTP応答は、ホスト標準の形式で `{ "success": true, "data": <上記のペイロード> }` のように包まれて返ります。自分で fetch する場合は `data` の中身を取り出してください（同梱コンポーネントは自動で取り出します。包まれていない場合もそのまま使えます）。
- 設定がまだ保存されていなくても、既定値（日曜定休、祝日は休業、営業時間なし）で判定し、ルートがエラーを返すことはありません。
- 営業時間が未設定の場合、`isOpenNow` は `null` になります。
- 同梱の祝日データの対象期間外では、`isHoliday` は `null`（「祝日ではない」ではなく「不明」）となり、`holidayData.available` は `false` になります。
- ルートの応答は最大5分キャッシュされます（`Cache-Control: public, max-age=300`）。設定変更が表示に反映されるまで数分かかることがあります。

## JSON-LD の補足

JSON-LD がページに出力されるのは、テーマが `emdash/ui` の `<EmDashHead>` を描画している場合のみです（標準テーマは描画しています）。テーマが描画していない場合、JSON-LD は出力されません。その場合は、上記の出力形式をもとに、同等の静的な `<script type="application/ld+json">` ブロックをレイアウトへ直接貼る方法で代替できます。営業時間が未設定の場合は `openingHoursSpecification` を出力しません（プラグインが営業時間を推測することはありません）。

## 祝日データ

- 出典：内閣府の公式「国民の祝日」CSV（<https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html>）を、このリポジトリの `tools/generate-holidays.mjs` で変換したものです。
- 同梱期間：**2026年〜2027年**（2026年12月時点のデータ）。
- 振替休日と国民の休日は、CSV自体に独立した行として収録されています（CSVでは名称が「休日」と記録されています）。プラグイン側で祝日のルールを再実装することはしていません。
- データは年1回程度、プラグインのアップデートで更新されます（内閣府は翌年分の祝日を毎年2月頃に公表します）。利用者側の作業はプラグインのアップデートのみで、設定はそのまま引き継がれます。

## トラブルシューティング

- **セルフホストのNodeサイトでプラグインが動かない場合**：サンドボックス版プラグインにはサンドボックスランナーが必要です。EmDashの設定に `sandboxRunner: "@emdash-cms/sandbox-workerd/sandbox"` を設定してください（`@emdash-cms/sandbox-workerd` のインストールが必要です）。
- **コンポーネントに何も表示されない場合**：プラグインが有効化されているか、`/_emdash/api/plugins/japan-business-calendar/today` がブラウザでJSONを返すかを確認してください。

## 開発

```sh
pnpm install
pnpm run validate
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run bundle
```

同梱の祝日データを再生成する（既定は当年＋翌年）：

```sh
node tools/generate-holidays.mjs --check
```

## ライセンス

MIT © AID-SIDE

---

<a id="english"></a>

# Japan Business Calendar (English)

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

The plugin returns a payload in this shape:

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

- Over HTTP, the actual response is wrapped in the host's standard envelope,
  `{ "success": true, "data": <payload above> }`. Unwrap `data` when you
  fetch it yourself (the bundled component does this for you, and also
  accepts an unwrapped payload).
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
