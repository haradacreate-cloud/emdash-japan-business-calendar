/**
 * openingHours JSON-LD の生成（page:metadata フック用）。
 *
 * 出力条件：jsonLdEnabled かつ businessName が空でないこと。
 * 営業時間が未設定なら openingHoursSpecification 自体を出さない
 * （不正確な構造化データを出さないため）。
 * specialOpeningHoursSpecification は「今日から90日先まで」の祝日
 * （holidayClosed の場合のみ）と独自休業日を isClosed: true で列挙する。
 */
import {
	WEEKDAY_NAMES_EN,
	addDays,
	customClosureOn,
	holidayName,
	weekdayOf,
	type BusinessSettings,
} from "./business.js";

export const SPECIAL_RANGE_DAYS = 90;

export function buildOpeningHoursJsonLd(
	s: BusinessSettings,
	fromDate: string,
): Record<string, unknown> | null {
	if (!s.jsonLdEnabled || !s.businessName) return null;

	const graph: Record<string, unknown> = {
		"@context": "https://schema.org",
		"@type": s.businessType,
		name: s.businessName,
	};

	if (s.openTime && s.closeTime) {
		const openDays = [0, 1, 2, 3, 4, 5, 6]
			.filter((d) => !s.weeklyClosedDays.includes(d))
			.map((d) => WEEKDAY_NAMES_EN[d]);
		if (openDays.length > 0) {
			graph.openingHoursSpecification = [
				{
					"@type": "OpeningHoursSpecification",
					dayOfWeek: openDays,
					opens: s.openTime,
					closes: s.closeTime,
				},
			];
		}
	}

	const specials: Record<string, unknown>[] = [];
	for (let i = 0; i <= SPECIAL_RANGE_DAYS; i++) {
		const date = addDays(fromDate, i);
		const isHolidayClosure = s.holidayClosed && holidayName(date) !== null;
		const isCustom = customClosureOn(date, s) !== null;
		if (!isHolidayClosure && !isCustom) continue;
		specials.push({
			"@type": "OpeningHoursSpecification",
			validFrom: date,
			validThrough: date,
			dayOfWeek: WEEKDAY_NAMES_EN[weekdayOf(date)],
			isClosed: true,
		});
	}
	if (specials.length > 0) {
		graph.specialOpeningHoursSpecification = specials;
	}

	return graph;
}
