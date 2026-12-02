import { afterEach, describe, expect, it } from "vitest";

import {
	createPluginRuntimeTestHost,
	type PluginRuntimeTestHost,
} from "@emdash-cms/plugin-test";

import { addDays, nowInTokyo } from "../src/lib/business";

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

async function setupHost(): Promise<PluginRuntimeTestHost> {
	host = await createPluginRuntimeTestHost();
	return host;
}

interface TodayShape {
	date: string;
	isHoliday: boolean | null;
	isBusinessDay: boolean;
	isOpenNow: boolean | null;
	texts: { status: string; nextOpen: string };
	holidayData: { available: boolean; from: string; to: string };
}

describe("today route", () => {
	it("returns today's judgement with default settings (nothing saved yet)", async () => {
		const h = await setupHost();
		const res = (await h.transport.invokeRoute("today")) as TodayShape;
		expect(res.date).toBe(nowInTokyo().date);
		expect(typeof res.isBusinessDay).toBe("boolean");
		expect(typeof res.texts.status).toBe("string");
		expect(res.texts.status.length).toBeGreaterThan(0);
		expect(res.holidayData).toEqual({ available: true, from: "2026-01-01", to: "2027-12-31" });
		expect(res.isHoliday).not.toBeNull();
	});

	it("reflects saved settings (closing today via a custom closure)", async () => {
		const h = await setupHost();
		const today = nowInTokyo().date;
		await h.fixtures.plugin.setting("customClosures", [{ date: today, label: "臨時休業" }]);
		const res = (await h.transport.invokeRoute("today")) as TodayShape & {
			isCustomClosure: boolean;
			closureLabel: string | null;
		};
		expect(res.isCustomClosure).toBe(true);
		expect(res.closureLabel).toBe("臨時休業");
		expect(res.isBusinessDay).toBe(false);
		expect(res.texts.status).toBe("本日は休業日です");
	});
});

describe("settings page", () => {
	it("saves the main form through ctx.settings", async () => {
		const h = await setupHost();
		const saved = await h.admin.submit("/settings", "save_settings", {
			weeklyClosedDays: ["0", "6"],
			openTime: "09:00",
			closeTime: "18:00",
			holidayClosed: true,
			textOpen: "営業中です",
			textBusinessDay: "営業日です",
			textClosed: "休業日です",
			textNextOpen: "次回営業日は{month}月{day}日（{weekday}）です",
			businessName: "テスト店",
			businessType: "Store",
			jsonLdEnabled: true,
		});
		expect(saved.toast?.type).toBe("success");
		expect(await h.inspect.setting("weeklyClosedDays")).toEqual([0, 6]);
		expect(await h.inspect.setting("openTime")).toBe("09:00");
		expect(await h.inspect.setting("closeTime")).toBe("18:00");
		expect(await h.inspect.setting("businessName")).toBe("テスト店");
	});

	it("rejects an unpaired opening/closing time", async () => {
		const h = await setupHost();
		const res = await h.admin.submit("/settings", "save_settings", {
			weeklyClosedDays: ["0"],
			openTime: "09:00",
			closeTime: "",
			holidayClosed: true,
			textOpen: "a",
			textBusinessDay: "b",
			textClosed: "c",
			textNextOpen: "d",
			businessName: "",
			businessType: "LocalBusiness",
			jsonLdEnabled: true,
		});
		expect(res.toast?.type).toBe("error");
		expect(await h.inspect.setting("openTime")).toBeNull();
	});

	it("adds, deduplicates and deletes custom closures", async () => {
		const h = await setupHost();
		const added = await h.admin.submit("/settings", "add_closure", {
			closureDate: "2027-01-02",
			closureLabel: "年末年始休業",
		});
		expect(added.toast?.type).toBe("success");
		expect(await h.inspect.setting("customClosures")).toEqual([
			{ date: "2027-01-02", label: "年末年始休業" },
		]);

		const dup = await h.admin.submit("/settings", "add_closure", {
			closureDate: "2027-01-02",
			closureLabel: "重複",
		});
		expect(dup.toast?.type).toBe("error");
		expect(await h.inspect.setting("customClosures")).toHaveLength(1);

		const bad = await h.admin.submit("/settings", "add_closure", {
			closureDate: "2027-02-30",
			closureLabel: "",
		});
		expect(bad.toast?.type).toBe("error");

		const deleted = await h.admin.act("/settings", "delete_closure", { value: "2027-01-02" });
		expect(deleted.toast?.type).toBe("success");
		expect(await h.inspect.setting("customClosures")).toEqual([]);
	});

	it("stores a large custom-closure list (100 entries) intact", async () => {
		const h = await setupHost();
		const base = "2027-01-01";
		const closures = Array.from({ length: 100 }, (_, i) => ({
			date: addDays(base, i),
			label: `休業 ${i}`,
		}));
		await h.fixtures.plugin.setting("customClosures", closures);
		const page = await h.admin.loadPage("/settings");
		expect(JSON.stringify(page.blocks)).toContain("2027-01-01");
		const stored = (await h.inspect.setting("customClosures")) as unknown[];
		expect(stored).toHaveLength(100);
	});
});

describe("dashboard widget", () => {
	it("renders today's status", async () => {
		const h = await setupHost();
		const widget = await h.admin.loadWidget("today");
		const json = JSON.stringify(widget.blocks);
		expect(json).toContain(nowInTokyo().date);
		expect(json).toContain("本日は");
	});
});

describe("page:metadata hook (JSON-LD)", () => {
	it("returns null while no business name is set", async () => {
		const h = await setupHost();
		const result = await h.transport.invokeHook("page:metadata", { page: {} });
		expect(result).toBeNull();
	});

	it("emits openingHoursSpecification for the open weekdays", async () => {
		const h = await setupHost();
		await h.fixtures.plugin.setting("businessName", "テスト店");
		await h.fixtures.plugin.setting("businessType", "Store");
		await h.fixtures.plugin.setting("openTime", "09:00");
		await h.fixtures.plugin.setting("closeTime", "18:00");
		await h.fixtures.plugin.setting("weeklyClosedDays", [0]);

		const result = (await h.transport.invokeHook("page:metadata", { page: {} })) as
			| Array<{ kind: string; id?: string; graph: Record<string, unknown> }>
			| null;
		expect(result).toHaveLength(1);
		expect(result?.[0]?.kind).toBe("jsonld");
		const graph = result?.[0]?.graph as {
			"@type": string;
			name: string;
			openingHoursSpecification: Array<{ dayOfWeek: string[]; opens: string; closes: string }>;
		};
		expect(graph["@type"]).toBe("Store");
		expect(graph.name).toBe("テスト店");
		const spec = graph.openingHoursSpecification[0];
		expect(spec?.opens).toBe("09:00");
		expect(spec?.closes).toBe("18:00");
		expect(spec?.dayOfWeek).toContain("Monday");
		expect(spec?.dayOfWeek).not.toContain("Sunday");
	});

	it("omits openingHoursSpecification when hours are unset, but lists closures", async () => {
		const h = await setupHost();
		const inTenDays = addDays(nowInTokyo().date, 10);
		await h.fixtures.plugin.setting("businessName", "テスト店");
		await h.fixtures.plugin.setting("customClosures", [{ date: inTenDays, label: "臨時休業" }]);

		const result = (await h.transport.invokeHook("page:metadata", { page: {} })) as
			| Array<{ graph: Record<string, unknown> }>
			| null;
		const graph = result?.[0]?.graph as {
			openingHoursSpecification?: unknown;
			specialOpeningHoursSpecification: Array<{ validFrom: string; isClosed: boolean }>;
		};
		expect(graph.openingHoursSpecification).toBeUndefined();
		const special = graph.specialOpeningHoursSpecification.find((x) => x.validFrom === inTenDays);
		expect(special?.isClosed).toBe(true);
	});
});
