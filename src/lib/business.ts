/**
 * 営業日・営業中判定の中核ロジック（純粋関数）。
 *
 * 日付はすべて Asia/Tokyo の `YYYY-MM-DD` 文字列で扱い、日付の加減算は
 * UTC 正午を基準にした Date 演算で行う（実行環境のローカルTZや DST に
 * 引きずられないため）。祝日データは内閣府CSV由来の同梱JSONのみを参照し、
 * 振替休日・国民の休日は計算しない（CSVに独立行として含まれている）。
 */
import holidaysData from "../data/holidays.json" with { type: "json" };

export interface CustomClosure {
	date: string; // YYYY-MM-DD
	label: string;
}

export interface BusinessSettings {
	weeklyClosedDays: number[]; // 0=日曜 … 6=土曜
	openTime: string | null; // "HH:MM"
	closeTime: string | null; // "HH:MM"
	holidayClosed: boolean;
	customClosures: CustomClosure[];
	textOpen: string;
	textBusinessDay: string;
	textClosed: string;
	textNextOpen: string;
	businessName: string;
	businessType: string;
	jsonLdEnabled: boolean;
}

export const WEEKDAY_LABELS_JA = ["日", "月", "火", "水", "木", "金", "土"] as const;
export const WEEKDAY_NAMES_EN = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

const HOLIDAYS = holidaysData as Record<string, string>;
const HOLIDAY_KEYS = Object.keys(HOLIDAYS).sort();

const DAY_MS = 86_400_000;

function parseDate(date: string): number {
	// UTC正午を返す。TZに引きずられない日付演算のため
	const [y, m, d] = date.split("-").map(Number);
	return Date.UTC(y, (m ?? 1) - 1, d ?? 1, 12);
}

function formatDate(ms: number): string {
	const t = new Date(ms);
	const p = (n: number) => String(n).padStart(2, "0");
	return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}

export function addDays(date: string, n: number): string {
	return formatDate(parseDate(date) + n * DAY_MS);
}

/** 曜日番号（0=日曜 … 6=土曜、JavaScript準拠） */
export function weekdayOf(date: string): number {
	return new Date(parseDate(date)).getUTCDay();
}

/** `YYYY-MM-DD` 形式で、実在する日付かどうか */
export function isValidDateString(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	return formatDate(parseDate(value)) === value;
}

/** `HH:MM`（00:00–23:59）形式かどうか */
export function isValidTimeString(value: string): boolean {
	return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Asia/Tokyo の「今日」と現在時刻（HH:MM）を返す */
export function nowInTokyo(now: Date = new Date()): { date: string; time: string } {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Tokyo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(now);
	const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
	return {
		date: `${get("year")}-${get("month")}-${get("day")}`,
		time: `${get("hour")}:${get("minute")}`,
	};
}

// ---------------------------------------------------------------------------
// 祝日データ
// ---------------------------------------------------------------------------

/** 同梱データに存在すれば祝日名、なければ null（範囲外でも null。範囲判定は別関数） */
export function holidayName(date: string): string | null {
	return HOLIDAYS[date] ?? null;
}

/**
 * 同梱データの対象期間。内閣府CSVは年単位で完全なため、収録年の
 * 1月1日〜12月31日を対象期間とする（最後の祝日より後の日付も「祝日でない」
 * ことが確定している）。
 */
export function holidayDataRange(): { from: string; to: string } {
	const first = HOLIDAY_KEYS[0];
	const last = HOLIDAY_KEYS[HOLIDAY_KEYS.length - 1];
	if (!first || !last) return { from: "", to: "" };
	return { from: `${first.slice(0, 4)}-01-01`, to: `${last.slice(0, 4)}-12-31` };
}

/** その日付について祝日かどうかを同梱データで判断できるか（範囲内か） */
export function isInHolidayRange(date: string): boolean {
	const { from, to } = holidayDataRange();
	return from !== "" && date >= from && date <= to;
}

/** from より後の最初の祝日。範囲内に無ければ null */
export function nextHoliday(from: string): { date: string; name: string } | null {
	for (const date of HOLIDAY_KEYS) {
		if (date > from) return { date, name: HOLIDAYS[date] as string };
	}
	return null;
}

// ---------------------------------------------------------------------------
// 営業日判定
// ---------------------------------------------------------------------------

export function customClosureOn(date: string, s: BusinessSettings): CustomClosure | null {
	return s.customClosures.find((c) => c.date === date) ?? null;
}

export function isWeeklyClosed(date: string, s: BusinessSettings): boolean {
	return s.weeklyClosedDays.includes(weekdayOf(date));
}

export function isBusinessDay(date: string, s: BusinessSettings): boolean {
	if (isWeeklyClosed(date, s)) return false;
	if (s.holidayClosed && holidayName(date)) return false;
	if (customClosureOn(date, s)) return false;
	return true;
}

/**
 * その日時に営業中かどうか。営業時間が未設定（対でない場合を含む）なら
 * null（＝時刻判定なし）。
 */
export function isOpenAt(date: string, time: string, s: BusinessSettings): boolean | null {
	if (!s.openTime || !s.closeTime) return null;
	if (!isBusinessDay(date, s)) return false;
	return s.openTime <= time && time < s.closeTime;
}

/** from の翌日から最大370日先まで走査し、最初の営業日。見つからなければ null */
export function nextOpenDate(from: string, s: BusinessSettings): string | null {
	for (let i = 1; i <= 370; i++) {
		const d = addDays(from, i);
		if (isBusinessDay(d, s)) return d;
	}
	return null;
}
