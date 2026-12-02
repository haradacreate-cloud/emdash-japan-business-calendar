/**
 * 文言まわり：管理画面の ja/en メッセージと、公開ルート／ウィジェット共通の
 * 「今日の判定」応答の組み立て。
 *
 * サイト表示用の文言（textOpen など）は設定値そのものを使う。管理画面の
 * ラベル類は routeCtx.ui.locale で日本語／英語を出し分ける（第1弾と同じ方式）。
 */
import {
	WEEKDAY_LABELS_JA,
	customClosureOn,
	holidayDataRange,
	holidayName,
	isBusinessDay,
	isInHolidayRange,
	isOpenAt,
	isWeeklyClosed,
	nextHoliday,
	nextOpenDate,
	nowInTokyo,
	weekdayOf,
	type BusinessSettings,
} from "./business.js";

// ---------------------------------------------------------------------------
// 管理画面メッセージ
// ---------------------------------------------------------------------------

const MESSAGES = {
	en: {
		settingsTitle: "Japan Business Calendar",
		settingsIntro:
			"Weekly closing days, business hours, public-holiday handling and your own closing days. Changes apply immediately (the public route may be cached for up to 5 minutes).",
		weeklyClosedLabel: "Weekly closing days",
		openTimeLabel: "Opening time (HH:MM, leave both blank for no time check)",
		closeTimeLabel: "Closing time (HH:MM)",
		holidayClosedLabel: "Close on Japanese public holidays",
		textOpenLabel: "Text while open",
		textBusinessDayLabel: "Text on a business day (outside hours / no hours set)",
		textClosedLabel: "Text on a closing day",
		textNextOpenLabel: "Next-open-day text ({month} {day} {weekday} {date} are replaced)",
		businessNameLabel: "Business name (for JSON-LD; empty = no JSON-LD)",
		businessTypeLabel: "Business type (JSON-LD @type)",
		jsonLdEnabledLabel: "Output openingHours JSON-LD",
		saveSettings: "Save settings",
		settingsSaved: "Settings saved.",
		hoursPairError: "Opening and closing times must be set together.",
		hoursFormatError: "Times must be in HH:MM format (00:00–23:59).",
		hoursOrderError: "Closing time must be after opening time (overnight hours are not supported).",
		closuresTitle: "Your own closing days",
		closureDateLabel: "Date",
		closureLabelLabel: "Label (optional)",
		addClosure: "Add closing day",
		closureAdded: "Closing day added.",
		closureDeleted: "Closing day deleted.",
		closureDateError: "Enter a real date.",
		closureDuplicateError: "That date is already registered.",
		colDate: "Date",
		colLabel: "Label",
		colNote: "Note",
		colAction: "Action",
		deleteButton: "Delete",
		deleteConfirmTitle: "Delete this closing day?",
		deleteConfirmText: "The date will no longer be treated as a closing day.",
		deleteConfirm: "Delete",
		deleteCancel: "Cancel",
		pastNote: "(past)",
		noClosures: "No closing days registered.",
		previewTitle: "Today's preview",
		statDate: "Today",
		statStatus: "Status",
		statNextOpen: "Next business day",
		statNextHoliday: "Next public holiday",
		none: "—",
		nextOpenUnknown: "To be decided",
		widgetTitle: "Today (Japan)",
		settingsLink: "Open settings",
		outOfRangeNote: "Outside the bundled holiday data period.",
		errorTitle: "Something went wrong",
	},
	ja: {
		settingsTitle: "Japan Business Calendar 設定",
		settingsIntro:
			"定休日・営業時間・祝日の扱い・独自の休業日を設定します。変更は即時反映されます（公開ルートは最大5分キャッシュされる場合があります）。",
		weeklyClosedLabel: "定休日（曜日）",
		openTimeLabel: "開店時刻（HH:MM、時刻判定をしない場合は両方空欄）",
		closeTimeLabel: "閉店時刻（HH:MM）",
		holidayClosedLabel: "祝日を休業日にする",
		textOpenLabel: "文言：営業中",
		textBusinessDayLabel: "文言：営業日（時間外／時刻未設定時）",
		textClosedLabel: "文言：休業日",
		textNextOpenLabel: "文言：次回営業日（{month} {day} {weekday} {date} が置き換わります）",
		businessNameLabel: "店舗・事業者名（JSON-LD用、空ならJSON-LDを出さない）",
		businessTypeLabel: "事業種別（JSON-LDの @type）",
		jsonLdEnabledLabel: "openingHours JSON-LDを出力する",
		saveSettings: "設定を保存",
		settingsSaved: "設定を保存しました。",
		hoursPairError: "開店時刻と閉店時刻は両方入力してください。",
		hoursFormatError: "時刻は HH:MM 形式（00:00–23:59）で入力してください。",
		hoursOrderError: "閉店時刻は開店時刻より後にしてください（日をまたぐ営業は対象外です）。",
		closuresTitle: "独自の休業日",
		closureDateLabel: "日付",
		closureLabelLabel: "ラベル（任意）",
		addClosure: "休業日を追加",
		closureAdded: "休業日を追加しました。",
		closureDeleted: "休業日を削除しました。",
		closureDateError: "実在する日付を入力してください。",
		closureDuplicateError: "その日付はすでに登録されています。",
		colDate: "日付",
		colLabel: "ラベル",
		colNote: "備考",
		colAction: "操作",
		deleteButton: "削除",
		deleteConfirmTitle: "この休業日を削除しますか？",
		deleteConfirmText: "その日は休業日として扱われなくなります。",
		deleteConfirm: "削除",
		deleteCancel: "キャンセル",
		pastNote: "（過ぎています）",
		noClosures: "休業日は登録されていません。",
		previewTitle: "今日の判定プレビュー",
		statDate: "今日",
		statStatus: "状態",
		statNextOpen: "次回営業日",
		statNextHoliday: "次の祝日",
		none: "—",
		nextOpenUnknown: "未定",
		widgetTitle: "本日の営業日",
		settingsLink: "設定を開く",
		outOfRangeNote: "祝日データの対象期間外です。",
		errorTitle: "エラーが発生しました",
	},
};

export type Messages = (typeof MESSAGES)["en"];

export function messagesFor(locale: string | undefined): Messages {
	return locale?.toLowerCase().startsWith("ja") ? MESSAGES.ja : MESSAGES.en;
}

// ---------------------------------------------------------------------------
// 今日の判定（公開ルート §2.2 の応答形式）
// ---------------------------------------------------------------------------

export interface TodayResponse {
	date: string;
	weekday: number;
	weekdayLabel: string;
	isHoliday: boolean | null;
	holidayName: string | null;
	isCustomClosure: boolean;
	closureLabel: string | null;
	isWeeklyClosed: boolean;
	isBusinessDay: boolean;
	businessHours: { open: string; close: string } | null;
	isOpenNow: boolean | null;
	nextOpenDate: string | null;
	nextHoliday: { date: string; name: string } | null;
	texts: { status: string; nextOpen: string };
	holidayData: { available: boolean; from: string; to: string };
}

/** 次回営業日の文言テンプレートに {month} {day} {weekday} {date} を置換する */
export function applyNextOpenTemplate(template: string, date: string): string {
	const [, m, d] = date.split("-");
	return template
		.replaceAll("{month}", String(Number(m)))
		.replaceAll("{day}", String(Number(d)))
		.replaceAll("{weekday}", WEEKDAY_LABELS_JA[weekdayOf(date)] ?? "")
		.replaceAll("{date}", date);
}

export function buildTodayResponse(s: BusinessSettings, now: Date = new Date()): TodayResponse {
	const { date, time } = nowInTokyo(now);
	const range = holidayDataRange();
	const available = isInHolidayRange(date);
	const name = holidayName(date);
	const closure = customClosureOn(date, s);
	const weeklyClosed = isWeeklyClosed(date, s);
	const businessDay = isBusinessDay(date, s);
	const openNow = isOpenAt(date, time, s);
	const next = nextOpenDate(date, s);

	const status = !businessDay
		? s.textClosed
		: openNow === true
			? s.textOpen
			: s.textBusinessDay;

	return {
		date,
		weekday: weekdayOf(date),
		weekdayLabel: WEEKDAY_LABELS_JA[weekdayOf(date)] ?? "",
		isHoliday: available ? name !== null : null,
		holidayName: name,
		isCustomClosure: closure !== null,
		closureLabel: closure?.label || null,
		isWeeklyClosed: weeklyClosed,
		isBusinessDay: businessDay,
		businessHours:
			s.openTime && s.closeTime ? { open: s.openTime, close: s.closeTime } : null,
		isOpenNow: openNow,
		nextOpenDate: next,
		nextHoliday: nextHoliday(date),
		texts: {
			status,
			nextOpen: next ? applyNextOpenTemplate(s.textNextOpen, next) : "次回営業日は未定です",
		},
		holidayData: { available, from: range.from, to: range.to },
	};
}
