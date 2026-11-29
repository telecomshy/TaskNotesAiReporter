/**
 * 「选择任务」视图的特征测试（#115 / #118）：真实 TaskSelectionView + FakeEl，经界面事件驱动。
 *
 * 只钉「视图自己决定的事」：重绘范围、日历生命周期、焦点恢复、移动端 pane、空态与提示回显，
 * 以及 #118 的区间卡片 / 口径胶囊 / 复位按钮 / 周期下拉。组合规则（计数口径、加入全部集合、
 * 三维筛选叠加、区间恒有值）归 selectionSession.test.ts。
 *
 * 时钟：每个用例在构造视图前钉到 2024-03-15 12:00 本地，结束重置——
 * 周期的区间与日历初始月都在构造 / 渲染时按 `new Date()` 现算。
 */

import { test, mock } from "node:test";
import assert from "node:assert/strict";
import type { DateField, RangePreset, TaskInfo } from "../src/types";
import { FakeEl } from "./fakes/dom";
import {
	renderTaskSelectionHarness,
	type TaskSelectionHarness,
	type TaskSelectionHarnessOptions,
} from "./fakes/taskSelectionHarness";
import { makeTask } from "./fakes/task";

const FIXED_NOW = new Date(2024, 2, 15, 12, 0, 0).getTime();

const dateFields: DateField[] = ["due"];

/** 2024 年 3 月：a / b 命中，c 在 4 月。 */
const marchTasks: TaskInfo[] = [
	makeTask({ id: "a", title: "Alpha", due: "2024-03-05" }),
	makeTask({ id: "b", title: "Beta", due: "2024-03-10" }),
	makeTask({ id: "c", title: "Gamma", due: "2024-04-01" }),
];

function withFixedClock<T>(fn: () => T): T {
	mock.timers.enable({ apis: ["Date"], now: FIXED_NOW });
	try {
		return fn();
	} finally {
		mock.timers.reset();
	}
}

/** 多数用例用「本月」作为默认区间：固定时钟下 3 月恰好命中 a / b。 */
function harness(
	tasks: TaskInfo[] = marchTasks,
	over: Partial<TaskSelectionHarnessOptions> = {}
): TaskSelectionHarness {
	return renderTaskSelectionHarness({
		tasks,
		dateFields,
		defaultRangePreset: "month",
		...over,
	});
}

// ===== DOM 读法（只用 FakeEl 支持的类选择器） =====

function all(root: FakeEl, cls: string): FakeEl[] {
	return root.querySelectorAll(`.${cls}`);
}

/** 断言恰有一个，返回它。 */
function one(root: FakeEl, cls: string): FakeEl {
	const found = all(root, cls);
	assert.equal(found.length, 1, `期望恰有一个 .${cls}`);
	return found[0];
}

function first(root: FakeEl, cls: string): FakeEl {
	const found = all(root, cls)[0];
	assert.ok(found, `未找到 .${cls}`);
	return found;
}

function pane(root: FakeEl, side: "left" | "right"): FakeEl {
	return one(root, `tah-selection-${side}`);
}

function taskList(root: FakeEl, side: "left" | "right"): FakeEl {
	return one(pane(root, side), "tah-selection-list");
}

function actionRows(root: FakeEl, side: "left" | "right"): FakeEl[] {
	return taskList(root, side).querySelectorAll(".tah-task-action");
}

function joinedRows(root: FakeEl, side: "left" | "right"): FakeEl[] {
	return taskList(root, side).querySelectorAll(".tah-task-joined");
}

function rowTitle(row: FakeEl): string {
	return first(row, "tah-task-title").text;
}

function badgeOf(row: FakeEl): string | null {
	const found = row.querySelectorAll(".tah-task-joined-badge")[0];
	return found ? found.text : null;
}

function emptyText(root: FakeEl, side: "left" | "right"): string {
	return first(taskList(root, side), "tah-empty").text;
}

function rightTitle(root: FakeEl): string {
	const headers = all(pane(root, "right"), "tah-main-header");
	return headers[0].byTag("h3")[0].text;
}

function tabs(root: FakeEl): FakeEl[] {
	return one(root, "tah-picker-tabs").children;
}

function chips(root: FakeEl): FakeEl[] {
	return all(root, "tah-status-chip");
}

function dateChips(root: FakeEl): FakeEl[] {
	return all(root, "tah-datefield-chip");
}

function dateChip(root: FakeEl, label: string): FakeEl {
	const found = dateChips(root).find((el) => el.text === label);
	assert.ok(found, `未找到口径胶囊「${label}」`);
	return found;
}

function mobileButtons(root: FakeEl): FakeEl[] {
	return one(root, "tah-selection-mobile-tabs").children;
}

function rangeSelect(root: FakeEl): FakeEl {
	return one(root, "tah-range-preset-select");
}

function selectPreset(root: FakeEl, value: RangePreset | "custom"): void {
	const select = rangeSelect(root);
	select.value = value;
	select.fire("change");
}

function rangeCard(root: FakeEl): FakeEl {
	return one(root, "tah-range-card");
}

function rangeCardTitle(root: FakeEl): string {
	return one(root, "tah-range-card-title").text;
}

function rangeValueEl(root: FakeEl): FakeEl {
	return one(root, "tah-range-value");
}

function rangeValue(root: FakeEl): string {
	return rangeValueEl(root).text;
}

function inactiveHint(root: FakeEl): FakeEl {
	return one(root, "tah-range-inactive");
}

function resetButton(root: FakeEl): FakeEl {
	return one(root, "tah-range-reset-fields");
}

function actions(root: FakeEl): FakeEl {
	return one(root, "tah-selection-actions");
}

function resultCount(root: FakeEl): string {
	return one(actions(root), "tah-range-label").text;
}

function addAllButton(root: FakeEl): FakeEl {
	return one(actions(root), "tah-secondary-btn");
}

function clearJoinedButton(root: FakeEl): FakeEl {
	return one(pane(root, "right"), "tah-secondary-btn");
}

function unknownHint(root: FakeEl): FakeEl {
	return one(root, "tah-unknown-hint");
}

function calendarContainer(root: FakeEl): FakeEl {
	return one(root, "tah-calendar-container");
}

function calendarHidden(root: FakeEl): boolean {
	return calendarContainer(root).hasClass("tah-hidden");
}

function selectedCells(root: FakeEl): FakeEl[] {
	return all(root, "tah-calendar-selected");
}

/** 日历网格：每次 `CalendarWidget.render()` 都是新对象（容器本身复用）。 */
function calendarGrid(root: FakeEl): FakeEl {
	return first(root, "tah-calendar-grid");
}

function dayCell(root: FakeEl, day: string): FakeEl {
	const found = all(root, "tah-calendar-cell")
		.filter((cell) => !cell.classes.has("tah-calendar-empty"))
		.find((cell) => cell.text === day);
	assert.ok(found, `未找到日历上的 ${day} 日`);
	return found;
}

function click(el: FakeEl): void {
	el.fire("click");
}

function pressKey(el: FakeEl, key: string): void {
	el.fire("keydown", { key, preventDefault() {} });
}

// ===== (a) 初值与移动端 pane =====

test("初值：时间页、默认区间与口径、口径胶囊按下态、恢复默认禁用、移动端停在筛选栏", () =>
	withFixedClock(() => {
		const h = harness();
		const root = h.root;

		const [timeTab, titleTab] = tabs(root);
		assert.equal(timeTab.text, h.t("taskSelection.tabTime"));
		assert.equal(titleTab.text, h.t("taskSelection.tabTitle"));
		assert.ok(timeTab.hasClass("tah-tab-active"));
		assert.ok(!titleTab.hasClass("tah-tab-active"));

		const statusChips = chips(root);
		assert.equal(statusChips.length, 4);
		for (const chip of statusChips) {
			assert.equal(chip.getAttribute("aria-pressed"), "false");
			assert.equal(chip.disabled, false);
		}

		assert.ok(mobileButtons(root)[0].hasClass("tah-tab-active"));
		assert.ok(!mobileButtons(root)[1].hasClass("tah-tab-active"));
		assert.ok(!pane(root, "left").hasClass("tah-selection-pane-hidden"));
		assert.ok(pane(root, "right").hasClass("tah-selection-pane-hidden"));

		// 区间卡片：默认区间来自设置（本月），口径来自设置（due）
		assert.equal(rangeCardTitle(root), h.t("taskSelection.rangeCardTitle"));
		assert.equal(rangeValue(root), h.t("taskSelection.rangeValue", { start: "2024-03-01", end: "2024-03-31" }));
		assert.equal(rangeSelect(root).value, "month");
		assert.ok(rangeValueEl(root).hasClass("tah-hidden") === false);
		assert.ok(inactiveHint(root).hasClass("tah-hidden"));

		const fieldChips = dateChips(root);
		assert.equal(fieldChips.length, 5);
		for (const chip of fieldChips) {
			const on = chip.text === h.t("taskSelection.dateChipDue");
			assert.equal(chip.getAttribute("aria-pressed"), String(on));
			assert.equal(chip.hasClass("tah-datefield-chip-selected"), on);
		}
		assert.equal(resetButton(root).disabled, true);
		assert.equal(resetButton(root).text, h.t("taskSelection.resetDefaultFields"));

		assert.deepEqual(actionRows(root, "left").map(rowTitle), ["Alpha", "Beta"]);
		assert.equal(emptyText(root, "right"), h.t("report.empty"));

		assert.equal(calendarHidden(root), true);
		assert.equal(resultCount(root), h.t("taskSelection.resultCount", { total: 2, addable: 2 }));
		assert.equal(addAllButton(root).disabled, false);
		assert.equal(rightTitle(root), h.t("report.joinedTasks", { count: 0 }));
		assert.equal(clearJoinedButton(root).disabled, true);
	}));

test("关闭再打开：口径与区间回到设置默认（本次改动不残留）", () =>
	withFixedClock(() => {
		const first = harness();
		click(dateChip(first.root, first.t("taskSelection.dateChipModified")));
		selectPreset(first.root, "year");
		assert.equal(rangeSelect(first.root).value, "year");

		const second = harness();
		assert.equal(rangeSelect(second.root).value, "month");
		assert.equal(
			rangeValue(second.root),
			second.t("taskSelection.rangeValue", { start: "2024-03-01", end: "2024-03-31" })
		);
		assert.equal(
			dateChip(second.root, second.t("taskSelection.dateChipDue")).getAttribute("aria-pressed"),
			"true"
		);
		assert.equal(
			dateChip(second.root, second.t("taskSelection.dateChipModified")).getAttribute("aria-pressed"),
			"false"
		);
		assert.equal(resetButton(second.root).disabled, true);
	}));

test("打开时快照：调用方后续改动数组不影响本次默认口径", () =>
	withFixedClock(() => {
		const fields: DateField[] = ["due"];
		const h = renderTaskSelectionHarness({
			tasks: marchTasks,
			dateFields: fields,
			defaultRangePreset: "month",
		});
		// 模拟设置在弹窗打开期间被改：视图只认打开时的副本
		fields.push("dateModified");

		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipModified")).getAttribute("aria-pressed"),
			"false"
		);
		click(dateChip(h.root, h.t("taskSelection.dateChipDue")));
		click(resetButton(h.root));
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipDue")).getAttribute("aria-pressed"),
			"true"
		);
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipModified")).getAttribute("aria-pressed"),
			"false"
		);
		assert.equal(resetButton(h.root).disabled, true);
	}));

test("默认区间为本周：打开即落在本周，列表按该区间过滤", () =>
	withFixedClock(() => {
		const h = harness(marchTasks, { defaultRangePreset: "week" });
		assert.equal(rangeSelect(h.root).value, "week");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-11", end: "2024-03-17" })
		);
		// a / b 在 3 月上旬、c 在 4 月：本周一条都不命中
		assert.equal(actionRows(h.root, "left").length, 0);
		assert.equal(emptyText(h.root, "left"), h.t("taskSelection.emptyNoTasks"));
	}));

test("状态目录为空：四档 chip 禁用但不隐藏", () =>
	withFixedClock(() => {
		const h = harness(marchTasks, { statuses: [] });
		const statusChips = chips(h.root);
		assert.equal(statusChips.length, 4);
		for (const chip of statusChips) {
			assert.equal(chip.disabled, true);
			assert.equal(chip.getAttribute("aria-disabled"), "");
			assert.equal(chip.getAttribute("title"), h.t("taskSelection.statusFilterDisabled"));
		}
	}));

test("移动端页签：切到「已选」只换 pane 显隐与按下态", () =>
	withFixedClock(() => {
		const h = harness();
		click(mobileButtons(h.root)[1]);
		assert.ok(pane(h.root, "left").hasClass("tah-selection-pane-hidden"));
		assert.ok(!pane(h.root, "right").hasClass("tah-selection-pane-hidden"));
		assert.ok(!mobileButtons(h.root)[0].hasClass("tah-tab-active"));
		assert.ok(mobileButtons(h.root)[1].hasClass("tah-tab-active"));

		click(mobileButtons(h.root)[0]);
		assert.ok(!pane(h.root, "left").hasClass("tah-selection-pane-hidden"));
		assert.ok(pane(h.root, "right").hasClass("tah-selection-pane-hidden"));
	}));

// ===== (b) 转移经界面 =====

test("周期下拉：切本月 / 本季 / 本年，区间大字、下拉回显与列表同步", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "quarter");
		assert.equal(rangeSelect(h.root).value, "quarter");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-01-01", end: "2024-03-31" })
		);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);

		selectPreset(h.root, "year");
		assert.equal(rangeSelect(h.root).value, "year");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-01-01", end: "2024-12-31" })
		);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta", "Gamma"]);
		assert.equal(resultCount(h.root), h.t("taskSelection.resultCount", { total: 3, addable: 3 }));

		selectPreset(h.root, "week");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-11", end: "2024-03-17" })
		);
		assert.equal(actionRows(h.root, "left").length, 0);
	}));

test("口径胶囊：点掉「到期」→ 全关时列出全部任务并显示「未按日期筛选」", () =>
	withFixedClock(() => {
		const h = harness([
			...marchTasks,
			makeTask({ id: "x", title: "No dates" }),
			makeTask({ id: "z", title: "Archived", archived: true }),
		]);
		click(dateChip(h.root, h.t("taskSelection.dateChipDue")));

		assert.deepEqual(
			dateChips(h.root).map((chip) => chip.getAttribute("aria-pressed")),
			["false", "false", "false", "false", "false"]
		);
		assert.equal(resetButton(h.root).disabled, false);
		assert.equal(rangeCardTitle(h.root), h.t("taskSelection.rangeNoFilter"));
		assert.ok(rangeValueEl(h.root).hasClass("tah-hidden"));
		assert.ok(!inactiveHint(h.root).hasClass("tah-hidden"));
		assert.equal(inactiveHint(h.root).text, h.t("taskSelection.rangeInactive"));

		// 口径全关 = 不按日期筛：列出全部非归档任务（含无日期者）
		assert.deepEqual(
			actionRows(h.root, "left").map(rowTitle),
			["Alpha", "Beta", "Gamma", "No dates"]
		);
		assert.equal(resultCount(h.root), h.t("taskSelection.resultCount", { total: 4, addable: 4 }));
	}));

test("口径胶囊：切到「修改」即时收窄列表；恢复默认口径复位胶囊且不动区间", () =>
	withFixedClock(() => {
		const modified = makeTask({
			id: "m",
			title: "Modified",
			dateModified: "2024-03-12",
		});
		const h = harness([...marchTasks, modified]);

		click(dateChip(h.root, h.t("taskSelection.dateChipModified")));
		click(dateChip(h.root, h.t("taskSelection.dateChipDue")));
		assert.deepEqual(
			actionRows(h.root, "left").map(rowTitle),
			["Modified"]
		);
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipModified")).getAttribute("aria-pressed"),
			"true"
		);
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipDue")).getAttribute("aria-pressed"),
			"false"
		);
		assert.equal(resetButton(h.root).disabled, false);

		// 恢复默认只复位口径：区间仍是本月
		click(resetButton(h.root));
		assert.equal(rangeSelect(h.root).value, "month");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-01", end: "2024-03-31" })
		);
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipDue")).getAttribute("aria-pressed"),
			"true"
		);
		assert.equal(
			dateChip(h.root, h.t("taskSelection.dateChipModified")).getAttribute("aria-pressed"),
			"false"
		);
		assert.equal(resetButton(h.root).disabled, true);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
	}));

test("改区间不顺手复位口径", () =>
	withFixedClock(() => {
		const h = harness();
		click(dateChip(h.root, h.t("taskSelection.dateChipScheduled")));
		const scheduledBefore = dateChip(h.root, h.t("taskSelection.dateChipScheduled"));
		selectPreset(h.root, "quarter");
		assert.strictEqual(
			dateChip(h.root, h.t("taskSelection.dateChipScheduled")),
			scheduledBefore,
			"口径胶囊不因区间变化而重建"
		);
		assert.equal(scheduledBefore.getAttribute("aria-pressed"), "true");
	}));

test("加入 / 加入全部 / 移除 / 清空：标记、两栏与计数同步", () =>
	withFixedClock(() => {
		const h = harness();

		click(actionRows(h.root, "left")[0]);
		assert.deepEqual(joinedRows(h.root, "left").map(rowTitle), ["Alpha"]);
		assert.equal(badgeOf(joinedRows(h.root, "left")[0]), h.t("taskSelection.joinedBadge"));
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Beta"]);
		assert.equal(resultCount(h.root), h.t("taskSelection.resultCount", { total: 2, addable: 1 }));
		assert.equal(addAllButton(h.root).text, h.t("taskSelection.addAll", { count: 1 }));
		assert.deepEqual(actionRows(h.root, "right").map(rowTitle), ["Alpha"]);
		assert.equal(rightTitle(h.root), h.t("report.joinedTasks", { count: 1 }));
		assert.equal(clearJoinedButton(h.root).disabled, false);
		assert.deepEqual(h.joinedIds(), ["a"]);

		click(addAllButton(h.root));
		assert.deepEqual(joinedRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
		assert.equal(actionRows(h.root, "left").length, 0);
		assert.equal(addAllButton(h.root).disabled, true);
		assert.equal(addAllButton(h.root).text, h.t("taskSelection.addAll", { count: 0 }));
		assert.deepEqual(actionRows(h.root, "right").map(rowTitle), ["Alpha", "Beta"]);
		assert.deepEqual(h.joinedIds(), ["a", "b"]);

		click(actionRows(h.root, "right")[1]);
		assert.deepEqual(actionRows(h.root, "right").map(rowTitle), ["Alpha"]);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Beta"]);
		assert.deepEqual(joinedRows(h.root, "left").map(rowTitle), ["Alpha"]);
		assert.deepEqual(h.joinedIds(), ["a"]);

		click(clearJoinedButton(h.root));
		assert.equal(emptyText(h.root, "right"), h.t("report.empty"));
		assert.equal(rightTitle(h.root), h.t("report.joinedTasks", { count: 0 }));
		assert.equal(clearJoinedButton(h.root).disabled, true);
		assert.equal(joinedRows(h.root, "left").length, 0);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
		assert.deepEqual(h.joinedIds(), []);
	}));

test("标题页：区间卡片消失（标题搜索用不上日期），切回时间页恢复区间", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "quarter");
		click(tabs(h.root)[1]);

		assert.equal(all(h.root, "tah-range-card").length, 0);
		assert.equal(all(h.root, "tah-range-preset-select").length, 0);
		assert.equal(all(h.root, "tah-datefield-chip").length, 0);
		const input = first(h.root, "tah-search-input");
		assert.equal(input.value, "");
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta", "Gamma"]);

		input.value = "Alpha";
		input.fire("input");
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha"]);
		assert.equal(
			one(h.root, "tah-parse-label").text,
			h.t("taskSelection.parseKeywords", { value: "alpha" })
		);
		assert.ok(!one(h.root, "tah-parse-label").hasClass("tah-hidden"));
		assert.ok(!one(h.root, "tah-search-clear").hasClass("tah-hidden"));

		click(one(h.root, "tah-search-clear"));
		assert.equal(input.value, "");
		assert.equal(actionRows(h.root, "left").length, 3);
		assert.ok(one(h.root, "tah-parse-label").hasClass("tah-hidden"));

		click(tabs(h.root)[0]);
		assert.equal(rangeSelect(h.root).value, "quarter");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-01-01", end: "2024-03-31" })
		);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
	}));

// ===== (c) 重绘决策 =====

test("setTasks 后首个转移不重建筛选区（日历按 calendarEffect 重建）", () =>
	withFixedClock(() => {
		const h = harness();
		const selectBefore = rangeSelect(h.root);
		const cardBefore = rangeCard(h.root);
		const containerBefore = calendarContainer(h.root);
		const gridBefore = calendarGrid(h.root);

		selectPreset(h.root, "quarter");

		// 首帧在 setTasks 时已落帧，首个转移按差量重绘：筛选区控件对象身份不变。
		assert.strictEqual(rangeSelect(h.root), selectBefore);
		assert.strictEqual(rangeCard(h.root), cardBefore);
		assert.strictEqual(calendarContainer(h.root), containerBefore);
		// 日历仍按 calendarEffect 的 rebuild 处置重建一次（ADR-0023），并非 renderFilter 重跑。
		assert.notStrictEqual(calendarGrid(h.root), gridBefore);
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-01-01", end: "2024-03-31" })
		);
	}));

test("切页签重建区间卡片，区间与按下态随会话恢复", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "quarter");
		const selectBefore = rangeSelect(h.root);

		click(tabs(h.root)[1]);
		assert.equal(all(h.root, "tah-range-card").length, 0);
		assert.equal(first(h.root, "tah-search-input").value, "");

		click(tabs(h.root)[0]);
		assert.notStrictEqual(rangeSelect(h.root), selectBefore);
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-01-01", end: "2024-03-31" })
		);
		assert.equal(rangeSelect(h.root).value, "quarter");
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
	}));

test("改标题查询只刷新解析提示，搜索框与筛选区不重建", () =>
	withFixedClock(() => {
		const h = harness();
		click(tabs(h.root)[1]);

		const input = first(h.root, "tah-search-input");
		const parseLabel = one(h.root, "tah-parse-label");
		const alphaRow = actionRows(h.root, "left")[0];

		input.value = "Alpha";
		input.fire("input");

		assert.strictEqual(first(h.root, "tah-search-input"), input);
		assert.strictEqual(one(h.root, "tah-parse-label"), parseLabel);
		assert.equal(
			parseLabel.text,
			h.t("taskSelection.parseKeywords", { value: "alpha" })
		);
		assert.notStrictEqual(actionRows(h.root, "left")[0], alphaRow);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha"]);
	}));

test("状态 chips 不重建，两栏行与列表内容每帧重建", () =>
	withFixedClock(() => {
		const h = harness();
		click(tabs(h.root)[1]);

		const chip = chips(h.root)[0];
		const alphaRow = actionRows(h.root, "left")[0];
		click(alphaRow);
		assert.strictEqual(chips(h.root)[0], chip);
		assert.ok(!actionRows(h.root, "left").includes(alphaRow));
		assert.deepEqual(joinedRows(h.root, "left").map(rowTitle), ["Alpha"]);

		const rightRow = actionRows(h.root, "right")[0];
		click(chip);
		assert.strictEqual(chips(h.root)[0], chip);
		assert.equal(chip.getAttribute("aria-pressed"), "true");
		assert.notStrictEqual(actionRows(h.root, "right")[0], rightRow);
	}));

// ===== (d) 焦点恢复 =====

test("键盘加入后焦点交给下一条可操作行", () =>
	withFixedClock(() => {
		const h = harness();
		pressKey(actionRows(h.root, "left")[0], "Enter");

		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Beta"]);
		assert.equal(actionRows(h.root, "left")[0].focused, true);
		assert.deepEqual(h.joinedIds(), ["a"]);
	}));

test("空格键与回车键走同一焦点路径", () =>
	withFixedClock(() => {
		const h = harness();
		pressKey(actionRows(h.root, "left")[0], " ");

		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Beta"]);
		assert.equal(actionRows(h.root, "left")[0].focused, true);
	}));

test("鼠标点击加入不抢焦点", () =>
	withFixedClock(() => {
		const h = harness();
		click(actionRows(h.root, "left")[0]);

		assert.ok(actionRows(h.root, "left").every((row) => !row.focused));
	}));

test("焦点下标越界时钳到最后一条可操作行", () =>
	withFixedClock(() => {
		const h = harness();
		click(tabs(h.root)[1]);
		const rows = actionRows(h.root, "left");
		assert.equal(rows.length, 3);
		pressKey(rows[2], "Enter");

		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
		assert.equal(actionRows(h.root, "left")[1].focused, true);
	}));

// ===== (e) 日历生命周期与自定义区间 =====

test("选「自定义」：保留当前区间作为日历初值，面板展开，下拉显示「自定义」", () =>
	withFixedClock(() => {
		const h = harness();
		const gridBefore = calendarGrid(h.root);
		selectPreset(h.root, "custom");

		assert.equal(calendarHidden(h.root), false);
		assert.notStrictEqual(calendarGrid(h.root), gridBefore, "日历按当前区间重建");
		assert.equal(rangeSelect(h.root).value, "custom");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-01", end: "2024-03-31" })
		);
		// 当前区间即 3 月：日历上整月都被选中
		assert.ok(selectedCells(h.root).length > 0);
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta"]);
	}));

test("日历内单击保持展开，自定义来源被回显", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "custom");
		click(dayCell(h.root, "5"));

		assert.equal(calendarHidden(h.root), false);
		assert.equal(rangeSelect(h.root).value, "custom");
		assert.equal(selectedCells(h.root).length, 1);
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-05", end: "2024-03-05" })
		);
	}));

test("两次点击选完区间：回显区间且日历保持展开（自定义来源没有别的开启入口）", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "custom");
		click(dayCell(h.root, "5"));
		click(dayCell(h.root, "10"));

		assert.equal(calendarHidden(h.root), false);
		assert.equal(rangeSelect(h.root).value, "custom");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-05", end: "2024-03-10" })
		);
		assert.equal(
			resultCount(h.root),
			h.t("taskSelection.resultCount", { total: 2, addable: 2 })
		);
	}));

test("切到标题页再回来：自定义来源的日历仍展开", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "custom");
		click(dayCell(h.root, "5"));

		click(tabs(h.root)[1]);
		assert.equal(all(h.root, "tah-range-card").length, 0);

		click(tabs(h.root)[0]);
		assert.equal(rangeSelect(h.root).value, "custom");
		assert.equal(calendarHidden(h.root), false);
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-05", end: "2024-03-05" })
		);
	}));

test("从自定义选回周期预设：面板收起、下拉回显预设", () =>
	withFixedClock(() => {
		const h = harness();
		selectPreset(h.root, "custom");
		click(dayCell(h.root, "5"));
		assert.equal(calendarHidden(h.root), false);

		selectPreset(h.root, "week");
		assert.equal(calendarHidden(h.root), true);
		assert.equal(rangeSelect(h.root).value, "week");
		assert.equal(
			rangeValue(h.root),
			h.t("taskSelection.rangeValue", { start: "2024-03-11", end: "2024-03-17" })
		);
	}));

// ===== (f) 空态与未知提示 =====

test("标题页无命中：空态说「没有任务」而不是「未选区间」", () =>
	withFixedClock(() => {
		const h = harness();
		click(tabs(h.root)[1]);
		const input = first(h.root, "tah-search-input");
		input.value = "zzz";
		input.fire("input");

		assert.equal(emptyText(h.root, "left"), h.t("taskSelection.emptyNoTasks"));
		assert.ok(!one(h.root, "tah-parse-label").hasClass("tah-hidden"));
	}));

test("状态筛选：chip 按下态与「另有 N 条状态未知」提示一起回显", () =>
	withFixedClock(() => {
		const h = harness([
			...marchTasks,
			makeTask({ id: "d", title: "Delta", status: "mystery", due: "2024-03-01" }),
		]);
		click(tabs(h.root)[1]);
		assert.equal(actionRows(h.root, "left").length, 4);

		const todoChip = chips(h.root)[0];
		click(todoChip);
		assert.strictEqual(chips(h.root)[0], todoChip);
		assert.equal(todoChip.getAttribute("aria-pressed"), "true");
		assert.deepEqual(actionRows(h.root, "left").map(rowTitle), ["Alpha", "Beta", "Gamma"]);
		assert.equal(
			unknownHint(h.root).text,
			h.t("taskSelection.unknownHidden", { count: 1 })
		);
		assert.ok(!unknownHint(h.root).hasClass("tah-hidden"));

		click(todoChip);
		assert.equal(todoChip.getAttribute("aria-pressed"), "false");
		assert.equal(actionRows(h.root, "left").length, 4);
		assert.ok(unknownHint(h.root).hasClass("tah-hidden"));
	}));
