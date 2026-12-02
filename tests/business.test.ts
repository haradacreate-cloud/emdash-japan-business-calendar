import { describe, expect, it } from "vitest";

import {
	addDays,
	customClosureOn,
	holidayDataRange,
	holidayName,
	isBusinessDay,
	isInHolidayRange,
	isOpenAt,
	isValidDateString,
	nextHoliday,
	nextOpenDate,
	nowInTokyo,
	weekdayOf,
	type BusinessSettings,
} from "../src/lib/business";
import { buildTodayResponse } from "../src/lib/texts";
import { DEFAULT_SETTINGS } from "../src/lib/settings";

function settings(overrides: Partial<BusinessSettings> = {}): BusinessSettings {
	return { ...DEFAULT_SETTINGS, ...overrides };
}

describe("date arithmetic", () => {
	it("adds days across month, year and leap-day boundaries", () => {
		expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // leap year
		expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
		expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
	});

	it("computes weekdays (0 = Sunday)", () => {
		expect(weekdayOf("2027-01-01")).toBe(5); // Friday
		expect(weekdayOf("2026-09-20")).toBe(0); // Sunday
		expect(weekdayOf("2026-09-22")).toBe(2); // Tuesday
	});

	it("validates date strings strictly", () => {
		expect(isValidDateString("2028-02-29")).toBe(true);
		expect(isValidDateString("2026-02-29")).toBe(false); // 2026 is not a leap year
		expect(isValidDateString("2026-13-01")).toBe(false);
		expect(isValidDateString("2026/01/01")).toBe(false);
		expect(isValidDateString("2026-1-1")).toBe(false);
	});

	it("derives Tokyo date/time from an instant", () => {
		// 2026-12-31 16:30 UTC = 2027-01-01 01:30 JST
		expect(nowInTokyo(new Date("2026-12-31T16:30:00Z"))).toEqual({
			date: "2027-01-01",
			time: "01:30",
		});
		// 2026-12-31 14:59 UTC = 2026-12-31 23:59 JST
		expect(nowInTokyo(new Date("2026-12-31T14:59:00Z"))).toEqual({
			date: "2026-12-31",
			time: "23:59",
		});
	});
});

describe("bundled holiday data (Cabinet Office CSV)", () => {
	it("covers 2026-01-01 through 2027-12-31", () => {
		expect(holidayDataRange()).toEqual({ from: "2026-01-01", to: "2027-12-31" });
		expect(isInHolidayRange("2026-06-15")).toBe(true);
		expect(isInHolidayRange("2028-01-01")).toBe(false);
		expect(isInHolidayRange("2025-12-31")).toBe(false);
	});

	it("returns holiday names verbatim from the CSV", () => {
		expect(holidayName("2027-01-01")).toBe("元日");
		expect(holidayName("2027-01-11")).toBe("成人の日");
		// 振替休日・国民の休日は内閣府CSVで「休日」と表記される
		expect(holidayName("2026-05-06")).toBe("休日"); // 憲法記念日の振替休日
		expect(holidayName("2026-09-22")).toBe("休日"); // 国民の休日
		expect(holidayName("2027-03-22")).toBe("休日"); // 春分の日の振替休日
		expect(holidayName("2026-01-02")).toBeNull();
		expect(holidayName("2028-01-01")).toBeNull(); // out of range
	});

	it("finds the next holiday strictly after a date", () => {
		expect(nextHoliday("2026-12-25")).toEqual({ date: "2027-01-01", name: "元日" });
		expect(nextHoliday("2027-01-01")).toEqual({ date: "2027-01-11", name: "成人の日" });
		expect(nextHoliday("2027-12-31")).toBeNull();
	});
});

describe("isBusinessDay", () => {
	it("closes on weekly closing days", () => {
		const s = settings(); // Sundays closed
		expect(isBusinessDay("2026-09-20", s)).toBe(false); // Sunday
		expect(isBusinessDay("2026-09-19", s)).toBe(true); // Saturday
		const satSun = settings({ weeklyClosedDays: [0, 6] });
		expect(isBusinessDay("2026-09-19", satSun)).toBe(false);
	});

	it("closes on public holidays when holidayClosed is on", () => {
		const s = settings();
		expect(isBusinessDay("2026-09-21", s)).toBe(false); // 敬老の日 (Mon)
		expect(isBusinessDay("2026-09-22", s)).toBe(false); // 国民の休日 (Tue)
		expect(isBusinessDay("2026-09-23", s)).toBe(false); // 秋分の日 (Wed)
		expect(isBusinessDay("2026-09-24", s)).toBe(true); // Thursday
		expect(isBusinessDay("2026-05-06", s)).toBe(false); // 振替休日 (Wed)
	});

	it("stays open on holidays when holidayClosed is off", () => {
		const s = settings({ holidayClosed: false });
		expect(isBusinessDay("2026-09-22", s)).toBe(true);
		expect(isBusinessDay("2027-01-01", s)).toBe(true); // Friday
	});

	it("closes on custom closing days and exposes their label", () => {
		const s = settings({
			customClosures: [{ date: "2026-09-24", label: "臨時休業" }],
		});
		expect(isBusinessDay("2026-09-24", s)).toBe(false);
		expect(customClosureOn("2026-09-24", s)?.label).toBe("臨時休業");
		expect(customClosureOn("2026-09-25", s)).toBeNull();
	});
});

describe("isOpenAt", () => {
	const s = settings({ openTime: "09:00", closeTime: "18:00" });
	const day = "2026-09-24"; // Thursday, business day

	it("is open inside the hours, including the opening instant", () => {
		expect(isOpenAt(day, "09:00", s)).toBe(true);
		expect(isOpenAt(day, "17:59", s)).toBe(true);
	});

	it("is closed before opening and at/after closing", () => {
		expect(isOpenAt(day, "08:59", s)).toBe(false);
		expect(isOpenAt(day, "18:00", s)).toBe(false);
	});

	it("is closed all day on a closing day", () => {
		expect(isOpenAt("2026-09-20", "10:00", s)).toBe(false); // Sunday
	});

	it("returns null when hours are not set", () => {
		expect(isOpenAt(day, "10:00", settings())).toBeNull();
		expect(isOpenAt(day, "10:00", settings({ openTime: "09:00" }))).toBeNull();
	});
});

describe("nextOpenDate", () => {
	it("skips a New Year closure stretch", () => {
		const s = settings({
			customClosures: [
				{ date: "2026-12-31", label: "年末年始休業" },
				{ date: "2027-01-01", label: "年末年始休業" },
				{ date: "2027-01-02", label: "年末年始休業" },
				{ date: "2027-01-03", label: "年末年始休業" },
			],
		});
		// 12/31 closure, 1/1 holiday+closure, 1/2 closure, 1/3 Sunday+closure
		expect(nextOpenDate("2026-12-30", s)).toBe("2027-01-04");
	});

	it("returns null when every weekday is a closing day", () => {
		const s = settings({ weeklyClosedDays: [0, 1, 2, 3, 4, 5, 6] });
		expect(nextOpenDate("2026-09-24", s)).toBeNull();
	});
});

describe("buildTodayResponse", () => {
	it("matches the design example for 2027-01-01 (元日, Friday)", () => {
		const s = settings({ openTime: "09:00", closeTime: "18:00" });
		// 2027-01-01 03:00 UTC = 12:00 JST
		const res = buildTodayResponse(s, new Date("2027-01-01T03:00:00Z"));
		expect(res.date).toBe("2027-01-01");
		expect(res.weekday).toBe(5);
		expect(res.weekdayLabel).toBe("金");
		expect(res.isHoliday).toBe(true);
		expect(res.holidayName).toBe("元日");
		expect(res.isBusinessDay).toBe(false);
		expect(res.isOpenNow).toBe(false);
		expect(res.businessHours).toEqual({ open: "09:00", close: "18:00" });
		expect(res.nextOpenDate).toBe("2027-01-02");
		expect(res.nextHoliday).toEqual({ date: "2027-01-11", name: "成人の日" });
		expect(res.texts.status).toBe("本日は休業日です");
		expect(res.texts.nextOpen).toBe("次回営業日は1月2日（土）です");
		expect(res.holidayData).toEqual({ available: true, from: "2026-01-01", to: "2027-12-31" });
	});

	it("reports isHoliday as null (unknown) outside the data range", () => {
		const s = settings({ openTime: "09:00", closeTime: "18:00" });
		// 2028-06-15 03:00 UTC = 12:00 JST, Thursday
		const res = buildTodayResponse(s, new Date("2028-06-15T03:00:00Z"));
		expect(res.date).toBe("2028-06-15");
		expect(res.isHoliday).toBeNull();
		expect(res.holidayData.available).toBe(false);
		expect(res.nextHoliday).toBeNull();
	});
});
