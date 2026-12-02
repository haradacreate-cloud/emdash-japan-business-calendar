/**
 * 設定（ctx.settings）の読み書きと既定値。capability 不要（プラグインスコープ）。
 *
 * 保存値が壊れていても判定が止まらないよう、読み取り時に手書き型ガードで
 * サニタイズする。営業時間は「対で揃っている場合のみ有効」とし、片方だけ・
 * 閉店 ≤ 開店の場合は未設定として扱う（設計書§5）。
 */
import type { PluginContext } from "emdash/plugin";
import {
	isValidDateString,
	isValidTimeString,
	type BusinessSettings,
	type CustomClosure,
} from "./business.js";

export const DEFAULT_SETTINGS: BusinessSettings = {
	weeklyClosedDays: [0],
	openTime: null,
	closeTime: null,
	holidayClosed: true,
	customClosures: [],
	textOpen: "本日は営業中です",
	textBusinessDay: "本日は営業日です",
	textClosed: "本日は休業日です",
	textNextOpen: "次回営業日は{month}月{day}日（{weekday}）です",
	businessName: "",
	businessType: "LocalBusiness",
	jsonLdEnabled: true,
};

export const BUSINESS_TYPES = [
	"LocalBusiness",
	"Store",
	"Restaurant",
	"CafeOrCoffeeShop",
	"ProfessionalService",
] as const;

function sanitizeWeeklyClosedDays(value: unknown): number[] {
	if (!Array.isArray(value)) return [...DEFAULT_SETTINGS.weeklyClosedDays];
	const days = value.filter(
		(v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 6,
	);
	return [...new Set(days)].sort((a, b) => a - b);
}

function sanitizeCustomClosures(value: unknown): CustomClosure[] {
	if (!Array.isArray(value)) return [];
	const out: CustomClosure[] = [];
	const seen = new Set<string>();
	for (const item of value) {
		if (typeof item !== "object" || item === null) continue;
		const { date, label } = item as { date?: unknown; label?: unknown };
		if (typeof date !== "string" || !isValidDateString(date) || seen.has(date)) continue;
		seen.add(date);
		out.push({ date, label: typeof label === "string" ? label : "" });
	}
	return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

function sanitizeTimePair(
	open: unknown,
	close: unknown,
): { openTime: string | null; closeTime: string | null } {
	if (
		typeof open === "string" &&
		typeof close === "string" &&
		isValidTimeString(open) &&
		isValidTimeString(close) &&
		open < close
	) {
		return { openTime: open, closeTime: close };
	}
	return { openTime: null, closeTime: null };
}

function asString(value: unknown, fallback: string): string {
	return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

export async function readSettings(ctx: PluginContext): Promise<BusinessSettings> {
	const keys = [
		"weeklyClosedDays",
		"openTime",
		"closeTime",
		"holidayClosed",
		"customClosures",
		"textOpen",
		"textBusinessDay",
		"textClosed",
		"textNextOpen",
		"businessName",
		"businessType",
		"jsonLdEnabled",
	] as const;
	const values = await Promise.all(keys.map((k) => ctx.settings.get(k)));
	const raw = Object.fromEntries(keys.map((k, i) => [k, values[i]]));

	const { openTime, closeTime } = sanitizeTimePair(raw.openTime, raw.closeTime);
	const businessType = asString(raw.businessType, DEFAULT_SETTINGS.businessType);
	return {
		weeklyClosedDays: sanitizeWeeklyClosedDays(raw.weeklyClosedDays),
		openTime,
		closeTime,
		holidayClosed: asBoolean(raw.holidayClosed, DEFAULT_SETTINGS.holidayClosed),
		customClosures: sanitizeCustomClosures(raw.customClosures),
		textOpen: asString(raw.textOpen, DEFAULT_SETTINGS.textOpen),
		textBusinessDay: asString(raw.textBusinessDay, DEFAULT_SETTINGS.textBusinessDay),
		textClosed: asString(raw.textClosed, DEFAULT_SETTINGS.textClosed),
		textNextOpen: asString(raw.textNextOpen, DEFAULT_SETTINGS.textNextOpen),
		businessName: asString(raw.businessName, DEFAULT_SETTINGS.businessName),
		businessType: (BUSINESS_TYPES as readonly string[]).includes(businessType)
			? businessType
			: DEFAULT_SETTINGS.businessType,
		jsonLdEnabled: asBoolean(raw.jsonLdEnabled, DEFAULT_SETTINGS.jsonLdEnabled),
	};
}

export async function writeSettings(ctx: PluginContext, s: BusinessSettings): Promise<void> {
	await ctx.settings.set("weeklyClosedDays", s.weeklyClosedDays);
	await ctx.settings.set("openTime", s.openTime);
	await ctx.settings.set("closeTime", s.closeTime);
	await ctx.settings.set("holidayClosed", s.holidayClosed);
	await ctx.settings.set("customClosures", s.customClosures);
	await ctx.settings.set("textOpen", s.textOpen);
	await ctx.settings.set("textBusinessDay", s.textBusinessDay);
	await ctx.settings.set("textClosed", s.textClosed);
	await ctx.settings.set("textNextOpen", s.textNextOpen);
	await ctx.settings.set("businessName", s.businessName);
	await ctx.settings.set("businessType", s.businessType);
	await ctx.settings.set("jsonLdEnabled", s.jsonLdEnabled);
}
