#!/usr/bin/env node
/**
 * 祝日データ生成スクリプト（開発側専用。プラグインのランタイムには含めない）
 *
 * 内閣府「国民の祝日」公式CSV（syukujitsu.csv）から、対象年の行だけを抽出して
 * src/data/holidays.json（{ "YYYY-MM-DD": "祝日名" } のフラットなマップ）を生成する。
 *
 * 使い方:
 *   node tools/generate-holidays.mjs [年 ...] [--csv <path>] [--check]
 *
 *   年        対象年（省略時は Asia/Tokyo の当年＋翌年）
 *   --csv     取得済みCSVのパス（省略時は内閣府サイトから取得）
 *   --check   holiday_jp の公開JSONと突き合わせて差分があれば警告する（任意）
 *
 * 振替休日・国民の休日は内閣府CSVに独立した行として含まれているため（名称は
 * どちらも「休日」と表記される）、ここでも計算はせず、CSVの行をそのまま取り込む。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CSV_URL = "https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv";
const CROSS_CHECK_URL = "https://holidays-jp.github.io/api/v1/date.json";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(rootDir, "src", "data", "holidays.json");

function tokyoYear(offset = 0) {
	const year = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Tokyo",
		year: "numeric",
	}).format(new Date());
	return Number(year) + offset;
}

function parseArgs(argv) {
	const years = [];
	let csvPath = null;
	let check = false;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--csv") {
			csvPath = argv[++i];
		} else if (arg === "--check") {
			check = true;
		} else if (/^\d{4}$/.test(arg)) {
			years.push(Number(arg));
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}
	if (years.length === 0) years.push(tokyoYear(0), tokyoYear(1));
	return { years: [...new Set(years)].sort(), csvPath, check };
}

async function loadCsvText(csvPath) {
	if (csvPath) {
		const buf = await readFile(csvPath);
		return new TextDecoder("shift_jis").decode(buf);
	}
	const res = await fetch(CSV_URL);
	if (!res.ok) throw new Error(`Failed to fetch Cabinet Office CSV: HTTP ${res.status}`);
	const buf = await res.arrayBuffer();
	return new TextDecoder("shift_jis").decode(buf);
}

function parseCsv(text) {
	const rows = [];
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		const [datePart, name] = trimmed.split(",");
		const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(datePart?.trim() ?? "");
		if (!m || !name) continue; // ヘッダ行など
		const [, y, mo, d] = m;
		const date = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
		rows.push({ date, name: name.trim() });
	}
	return rows;
}

async function crossCheck(holidays, years) {
	try {
		const res = await fetch(CROSS_CHECK_URL);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const reference = await res.json();
		let diffs = 0;
		for (const year of years) {
			const prefix = `${year}-`;
			const mine = Object.keys(holidays).filter((d) => d.startsWith(prefix));
			const theirs = Object.keys(reference).filter((d) => d.startsWith(prefix));
			for (const d of new Set([...mine, ...theirs])) {
				if (holidays[d] !== reference[d]) {
					console.warn(
						`  [check] 差分 ${d}: 内閣府=${holidays[d] ?? "(なし)"} / holiday_jp=${reference[d] ?? "(なし)"}`,
					);
					diffs++;
				}
			}
		}
		console.log(
			diffs === 0
				? "  [check] holiday_jp との差分はありませんでした。"
				: `  [check] holiday_jp との差分が ${diffs} 件あります（内閣府CSVを正としてください）。`,
		);
	} catch (error) {
		console.warn(`  [check] 突き合わせをスキップしました: ${error.message}`);
	}
}

async function main() {
	const { years, csvPath, check } = parseArgs(process.argv.slice(2));
	const text = await loadCsvText(csvPath);
	const rows = parseCsv(text);

	const holidays = {};
	for (const row of rows) {
		if (years.includes(Number(row.date.slice(0, 4)))) {
			holidays[row.date] = row.name;
		}
	}
	const sorted = Object.fromEntries(
		Object.entries(holidays).sort(([a], [b]) => (a < b ? -1 : 1)),
	);

	await writeFile(outPath, `${JSON.stringify(sorted, null, "\t")}\n`, "utf8");
	console.log(`Wrote ${outPath}`);

	for (const year of years) {
		const entries = Object.entries(sorted).filter(([d]) => d.startsWith(`${year}-`));
		// 内閣府CSVでは振替休日・国民の休日はどちらも名称「休日」で収録される。
		const kyujitsu = entries.filter(([, n]) => n === "休日");
		console.log(
			`${year}: ${entries.length} 件（「休日」表記＝振替休日・国民の休日 ${kyujitsu.length} 件: ${kyujitsu.map(([d]) => d).join(", ") || "なし"}）`,
		);
	}
	if (check) await crossCheck(sorted, years);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
