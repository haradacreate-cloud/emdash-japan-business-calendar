import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import type { Block, BlockInteraction, BlockResponse } from "@emdash-cms/blocks/server";
import { blocks, elements } from "@emdash-cms/blocks/server";
import {
	WEEKDAY_LABELS_JA,
	WEEKDAY_NAMES_EN,
	isValidDateString,
	isValidTimeString,
	nowInTokyo,
	type BusinessSettings,
} from "./lib/business.js";
import { BUSINESS_TYPES, DEFAULT_SETTINGS, readSettings, writeSettings } from "./lib/settings.js";
import { buildTodayResponse, messagesFor, type Messages, type TodayResponse } from "./lib/texts.js";
import { buildOpeningHoursJsonLd } from "./lib/jsonld.js";

/**
 * Japan Business Calendar — Japanese public holidays (Cabinet Office data)
 * plus the site's own closing days and hours.
 *
 * Surfaces:
 * - public route `today`: today's open/closed judgement as JSON
 * - admin route: settings page (/settings) + dashboard widget ("today")
 * - `page:metadata` hook: openingHours JSON-LD (no capability required)
 *
 * The plugin declares no capabilities and makes no network requests:
 * settings live in ctx.settings and holiday data is bundled.
 */

const PAGE_SETTINGS = "/settings";

// ---------------------------------------------------------------------------
// Shared rendering: today's judgement (preview on the settings page + widget)
// ---------------------------------------------------------------------------

function todayStats(today: TodayResponse, msg: Messages): Block[] {
	const items = [
		{
			label: msg.statDate,
			value: `${today.date}（${today.weekdayLabel}）`,
			...(today.holidayName ? { description: today.holidayName } : {}),
		},
		{ label: msg.statStatus, value: today.texts.status },
		{ label: msg.statNextOpen, value: today.nextOpenDate ?? msg.nextOpenUnknown },
		{
			label: msg.statNextHoliday,
			value: today.nextHoliday
				? `${today.nextHoliday.date} ${today.nextHoliday.name}`
				: msg.none,
		},
	];
	const out: Block[] = [blocks.stats(items)];
	if (today.closureLabel) {
		out.push(blocks.context(today.closureLabel));
	}
	if (!today.holidayData.available) {
		out.push(blocks.context(msg.outOfRangeNote));
	}
	return out;
}

async function widgetBlocks(ctx: PluginContext, msg: Messages): Promise<Block[]> {
	const settings = await readSettings(ctx);
	const today = buildTodayResponse(settings);
	return [
		...todayStats(today, msg),
		blocks.actions([elements.link(msg.settingsLink, { kind: "plugin-page", path: PAGE_SETTINGS })]),
	];
}

// ---------------------------------------------------------------------------
// Settings page
// ---------------------------------------------------------------------------

function weekdayOptions(msg: Messages): { label: string; value: string }[] {
	const ja = msg === messagesFor("ja");
	return [0, 1, 2, 3, 4, 5, 6].map((d) => ({
		label: ja ? `${WEEKDAY_LABELS_JA[d]}曜` : (WEEKDAY_NAMES_EN[d] as string),
		value: String(d),
	}));
}

async function settingsPage(
	ctx: PluginContext,
	msg: Messages,
	notice?: Block[],
): Promise<Block[]> {
	const settings = await readSettings(ctx);
	const today = buildTodayResponse(settings);
	const { date: todayDate } = nowInTokyo();

	const closureRows = settings.customClosures.map((c) => ({
		date: c.date,
		label: c.label,
		note: c.date < todayDate ? msg.pastNote : "",
		action: elements.button("delete_closure", msg.deleteButton, {
			value: c.date,
			style: "danger",
			confirm: {
				title: msg.deleteConfirmTitle,
				text: msg.deleteConfirmText,
				confirm: msg.deleteConfirm,
				deny: msg.deleteCancel,
			},
		}),
	}));

	return [
		...(notice ?? []),
		blocks.header(msg.settingsTitle),
		blocks.context(msg.settingsIntro),
		blocks.form({
			fields: [
				elements.checkbox("weeklyClosedDays", msg.weeklyClosedLabel, weekdayOptions(msg), {
					initialValue: settings.weeklyClosedDays.map(String),
				}),
				elements.textInput("openTime", msg.openTimeLabel, {
					initialValue: settings.openTime ?? "",
					placeholder: "09:00",
				}),
				elements.textInput("closeTime", msg.closeTimeLabel, {
					initialValue: settings.closeTime ?? "",
					placeholder: "18:00",
				}),
				elements.toggle("holidayClosed", msg.holidayClosedLabel, {
					initialValue: settings.holidayClosed,
				}),
				elements.textInput("textOpen", msg.textOpenLabel, {
					initialValue: settings.textOpen,
				}),
				elements.textInput("textBusinessDay", msg.textBusinessDayLabel, {
					initialValue: settings.textBusinessDay,
				}),
				elements.textInput("textClosed", msg.textClosedLabel, {
					initialValue: settings.textClosed,
				}),
				elements.textInput("textNextOpen", msg.textNextOpenLabel, {
					initialValue: settings.textNextOpen,
				}),
				elements.textInput("businessName", msg.businessNameLabel, {
					initialValue: settings.businessName,
				}),
				elements.select(
					"businessType",
					msg.businessTypeLabel,
					BUSINESS_TYPES.map((t) => ({ label: t, value: t })),
					{ initialValue: settings.businessType },
				),
				elements.toggle("jsonLdEnabled", msg.jsonLdEnabledLabel, {
					initialValue: settings.jsonLdEnabled,
				}),
			],
			submit: { label: msg.saveSettings, actionId: "save_settings" },
		}),
		blocks.header(msg.closuresTitle),
		blocks.form({
			fields: [
				elements.dateInput("closureDate", msg.closureDateLabel),
				elements.textInput("closureLabel", msg.closureLabelLabel, { initialValue: "" }),
			],
			submit: { label: msg.addClosure, actionId: "add_closure" },
		}),
		blocks.table({
			columns: [
				{ key: "date", label: msg.colDate },
				{ key: "label", label: msg.colLabel },
				{ key: "note", label: msg.colNote },
				{ key: "action", label: msg.colAction, format: "element" },
			],
			rows: closureRows,
			pageActionId: "closures_page",
			emptyText: msg.noClosures,
		}),
		blocks.header(msg.previewTitle),
		...todayStats(today, msg),
	];
}

function errorPage(msg: Messages, error: unknown): BlockResponse {
	const description = error instanceof Error ? error.message : String(error);
	return {
		blocks: [blocks.banner({ variant: "error", title: msg.errorTitle, description })],
		toast: { type: "error", message: description },
	};
}

async function settingsError(
	ctx: PluginContext,
	msg: Messages,
	message: string,
): Promise<BlockResponse> {
	return {
		blocks: await settingsPage(ctx, msg, [
			blocks.banner({ variant: "error", title: msg.errorTitle, description: message }),
		]),
		toast: { type: "error", message },
	};
}

function asText(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

async function saveSettings(
	ctx: PluginContext,
	msg: Messages,
	values: Record<string, unknown>,
): Promise<BlockResponse> {
	const current = await readSettings(ctx);

	const rawDays = values.weeklyClosedDays;
	const weeklyClosedDays = Array.isArray(rawDays)
		? rawDays
				.map((v) => Number(v))
				.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
		: current.weeklyClosedDays;

	const openRaw = asText(values.openTime);
	const closeRaw = asText(values.closeTime);
	let openTime: string | null = null;
	let closeTime: string | null = null;
	if (openRaw !== "" || closeRaw !== "") {
		if (openRaw === "" || closeRaw === "") {
			return settingsError(ctx, msg, msg.hoursPairError);
		}
		if (!isValidTimeString(openRaw) || !isValidTimeString(closeRaw)) {
			return settingsError(ctx, msg, msg.hoursFormatError);
		}
		if (closeRaw <= openRaw) {
			return settingsError(ctx, msg, msg.hoursOrderError);
		}
		openTime = openRaw;
		closeTime = closeRaw;
	}

	const next: BusinessSettings = {
		weeklyClosedDays: [...new Set(weeklyClosedDays)].sort((a, b) => a - b),
		openTime,
		closeTime,
		holidayClosed: values.holidayClosed === true,
		customClosures: current.customClosures,
		textOpen: typeof values.textOpen === "string" ? values.textOpen : current.textOpen,
		textBusinessDay:
			typeof values.textBusinessDay === "string" ? values.textBusinessDay : current.textBusinessDay,
		textClosed: typeof values.textClosed === "string" ? values.textClosed : current.textClosed,
		textNextOpen:
			typeof values.textNextOpen === "string" ? values.textNextOpen : current.textNextOpen,
		businessName: typeof values.businessName === "string" ? values.businessName : current.businessName,
		businessType:
			typeof values.businessType === "string" &&
			(BUSINESS_TYPES as readonly string[]).includes(values.businessType)
				? values.businessType
				: DEFAULT_SETTINGS.businessType,
		jsonLdEnabled: values.jsonLdEnabled === true,
	};
	await writeSettings(ctx, next);
	return {
		blocks: await settingsPage(ctx, msg),
		toast: { type: "success", message: msg.settingsSaved },
	};
}

async function addClosure(
	ctx: PluginContext,
	msg: Messages,
	values: Record<string, unknown>,
): Promise<BlockResponse> {
	const date = asText(values.closureDate);
	if (!isValidDateString(date)) {
		return settingsError(ctx, msg, msg.closureDateError);
	}
	const settings = await readSettings(ctx);
	if (settings.customClosures.some((c) => c.date === date)) {
		return settingsError(ctx, msg, msg.closureDuplicateError);
	}
	const label = typeof values.closureLabel === "string" ? values.closureLabel.trim() : "";
	const customClosures = [...settings.customClosures, { date, label }].sort((a, b) =>
		a.date < b.date ? -1 : 1,
	);
	await writeSettings(ctx, { ...settings, customClosures });
	return {
		blocks: await settingsPage(ctx, msg),
		toast: { type: "success", message: msg.closureAdded },
	};
}

async function deleteClosure(
	ctx: PluginContext,
	msg: Messages,
	date: string,
): Promise<BlockResponse> {
	const settings = await readSettings(ctx);
	const customClosures = settings.customClosures.filter((c) => c.date !== date);
	await writeSettings(ctx, { ...settings, customClosures });
	return {
		blocks: await settingsPage(ctx, msg),
		toast: { type: "success", message: msg.closureDeleted },
	};
}

// ---------------------------------------------------------------------------
// Admin route (settings page + dashboard widget)
// ---------------------------------------------------------------------------

interface AdminRouteContext {
	input: unknown;
	ui?: { locale?: string; surface?: string };
}

async function adminHandler(routeCtx: AdminRouteContext, ctx: PluginContext): Promise<BlockResponse> {
	const msg = messagesFor(routeCtx.ui?.locale);
	try {
		// Dashboard widget: the host does not pass a widget id (only the
		// surface), and v1 declares exactly one widget, so the surface
		// alone identifies it.
		if (routeCtx.ui?.surface === "dashboard-widget") {
			return { blocks: await widgetBlocks(ctx, msg) };
		}

		const interaction = (routeCtx.input ?? { type: "page_load", page: PAGE_SETTINGS }) as BlockInteraction;

		if (interaction.type === "form_submit") {
			if (interaction.action_id === "save_settings") {
				return saveSettings(ctx, msg, interaction.values);
			}
			if (interaction.action_id === "add_closure") {
				return addClosure(ctx, msg, interaction.values);
			}
		}

		if (interaction.type === "block_action" && interaction.action_id === "delete_closure") {
			if (typeof interaction.value === "string") {
				return deleteClosure(ctx, msg, interaction.value);
			}
		}

		return { blocks: await settingsPage(ctx, msg) };
	} catch (error) {
		return errorPage(msg, error);
	}
}

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

const plugin: SandboxedPlugin = {
	routes: {
		admin: {
			handler: async (routeCtx, ctx) => adminHandler(routeCtx, ctx),
		},
		today: {
			public: true,
			methods: ["GET"],
			cacheControl: "public, max-age=300",
			handler: async (_routeCtx, ctx) => {
				const settings = await readSettings(ctx);
				return buildTodayResponse(settings);
			},
		},
	},
	hooks: {
		"page:metadata": async (_event, ctx) => {
			const settings = await readSettings(ctx);
			const { date } = nowInTokyo();
			const graph = buildOpeningHoursJsonLd(settings, date);
			return graph ? [{ kind: "jsonld", id: "japan-business-calendar", graph }] : null;
		},
	},
};

export default plugin;
