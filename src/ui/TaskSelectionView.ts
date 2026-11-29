/**
 * 生成报告主弹窗里的「选择任务」区：左栏筛选结果，右栏报告集合。
 *
 * 本类是渲染器 + 交互接线：选择规则由 selectionSession 拥有，重绘规则由 `render` 一处拥有（#96）。
 * 已加入的任务留在左栏筛选结果原位并带标记；右栏是唯一的移除入口。
 */

import { CalendarWidget } from "./Calendar";
import { calendarEffect } from "./calendarSelection";
import { renderTaskMeta } from "./taskMeta";
import {
	addAllAddable,
	addTask,
	chooseRange,
	clearJoined,
	createSelectionSession,
	frame,
	removeTask,
	resetDateFields,
	sameDateFieldSet,
	setQuery,
	switchTab,
	toggleDateField,
	toggleStatusClass,
	type LeftEmptyReason,
	type RangePick,
	type SelectionFrame,
	type SelectionSession,
	type SelectionTab,
} from "./selectionSession";
import { getMonthRange, getQuarterRange, getWeekRange, getYearRange } from "../core/dates";
import { dateFieldChipLabelKey, dateFieldLabelKey, RANGE_PRESET_CUSTOM_KEY, RANGE_PRESET_LABEL_KEYS, type UiLanguage, type Translator } from "../i18n";
import type { StatusFilterClass } from "../core/status";
import {
	DATE_FIELDS,
	RANGE_PRESETS,
	isRangePreset,
	type DateField,
	type DateRange,
	type RangePreset,
	type StatusDefinition,
	type TaskInfo,
} from "../types";

export interface TaskSelectionViewOptions {
	container: HTMLElement;
	/** 默认口径集（已值域收口）：打开时预勾，也是「恢复默认口径」的目标。 */
	dateFields: readonly DateField[];
	/** 默认区间：打开时预选（按时间页区间恒有值）。 */
	defaultRangePreset: RangePreset;
	/** 状态目录（与报告生成同一来源，ADR-0021）：chips 判定与禁用的依据。 */
	statuses: readonly StatusDefinition[];
	weekStartsOnMonday: boolean;
	t: Translator;
	lang: UiLanguage;
}

type MobilePane = "filter" | "joined";

export class TaskSelectionView {
	private session: SelectionSession | null = null;
	/** 上一帧：重绘规则的唯一依据（null = 首次装配）。 */
	private lastFrame: SelectionFrame | null = null;

	private readonly leftEl: HTMLElement;
	private readonly rightEl: HTMLElement;
	private readonly timeTabBtn: HTMLButtonElement;
	private readonly titleTabBtn: HTMLButtonElement;
	private readonly filterEl: HTMLElement;
	private readonly statusRowEl: HTMLElement;
	/** 状态筛选 chips（四档固定，跨页签恒定）：按下态经帧回显刷新。 */
	private readonly statusChips: Array<{
		el: HTMLButtonElement;
		statusClass: StatusFilterClass;
		hintKey: string;
	}>;
	private readonly leftListEl: HTMLElement;
	private readonly unknownHintEl: HTMLElement;
	private readonly rightListEl: HTMLElement;
	private readonly resultCountEl: HTMLElement;
	private readonly addAllBtn: HTMLButtonElement;
	private readonly rightTitleEl: HTMLElement;
	private readonly clearBtn: HTMLButtonElement;
	private readonly mobileFilterBtn: HTMLButtonElement;
	private readonly mobileJoinedBtn: HTMLButtonElement;

	/** 周期预设 → 区间：打开弹窗时一次算定，菜单与初值同源（跨周界也不漂移）。 */
	private readonly presetRanges: Record<RangePreset, DateRange>;
	/** 打开时的默认口径集（注入值的副本）：「恢复默认口径」的目标与初值都取这一份。 */
	private readonly defaultDateFields: readonly DateField[];
	/** 打开时的默认区间（来自设置的「默认区间」）。 */
	private readonly initialRange: DateRange;

	private rangeCardTitleEl: HTMLElement | null = null;
	private rangeValueEl: HTMLElement | null = null;
	private rangeInactiveEl: HTMLElement | null = null;
	private rangePresetSelect: HTMLSelectElement | null = null;
	private dateFieldChips: Array<{ el: HTMLButtonElement; field: DateField }> = [];
	private resetFieldsBtn: HTMLButtonElement | null = null;
	private parseLabelEl: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private clearSearchBtn: HTMLButtonElement | null = null;
	private calendar: CalendarWidget | null = null;
	private calendarContainer: HTMLElement | null = null;
	private mobilePane: MobilePane = "filter";

	constructor(private readonly options: TaskSelectionViewOptions) {
		const { container, t } = options;
		// 打开时快照：口径与区间都只认构造那一刻的设置（弹窗打开期间设置变化不热更新）。
		this.defaultDateFields = [...options.dateFields];
		// 周期菜单与初值共用同一锚点：打开时算定，避免跨周 / 跨月时下拉与大字互相撒谎。
		const anchor = new Date();
		this.presetRanges = {
			week: getWeekRange(anchor, options.weekStartsOnMonday),
			month: getMonthRange(anchor),
			quarter: getQuarterRange(anchor),
			year: getYearRange(anchor),
		};
		this.initialRange = this.presetRanges[options.defaultRangePreset];
		container.empty();
		container.addClass("tah-selection-body");

		const mobileTabs = container.createDiv({ cls: "tah-selection-mobile-tabs" });
		this.mobileFilterBtn = mobileTabs.createEl("button", {
			text: t("taskSelection.filterTab"),
			cls: "tah-tab-btn",
		});
		this.mobileJoinedBtn = mobileTabs.createEl("button", {
			text: t("taskSelection.joinedPane", { count: 0 }),
			cls: "tah-tab-btn",
		});
		this.mobileFilterBtn.addEventListener("click", () => this.setMobilePane("filter"));
		this.mobileJoinedBtn.addEventListener("click", () => this.setMobilePane("joined"));

		const layoutEl = container.createDiv({ cls: "tah-selection-layout" });

		this.leftEl = layoutEl.createDiv({ cls: "tah-selection-pane tah-selection-left" });
		const leftHeader = this.leftEl.createDiv({ cls: "tah-main-header" });
		leftHeader.createEl("h3", { text: t("taskSelection.title") });

		const tabBar = this.leftEl.createDiv({ cls: "tah-tab-bar tah-picker-tabs" });
		this.timeTabBtn = tabBar.createEl("button", {
			text: t("taskSelection.tabTime"),
			cls: "tah-tab-btn",
		});
		this.titleTabBtn = tabBar.createEl("button", {
			text: t("taskSelection.tabTitle"),
			cls: "tah-tab-btn",
		});
		this.timeTabBtn.addEventListener("click", () => this.changeTab("time"));
		this.titleTabBtn.addEventListener("click", () => this.changeTab("title"));

		// 状态筛选 chips 行：页签栏之下、各页专属筛选控件之上，跨页签恒定、切换不重建
		// （ADR-0021：位置本身表达「共享维度」的语义）。档位与折叠规则见 ADR-0015 / ADR-0027。
		this.statusRowEl = this.leftEl.createDiv({
			cls: "tah-status-row",
			attr: { role: "group", "aria-label": t("taskSelection.statusFilterGroup") },
		});
		const chipSpecs: Array<{
			statusClass: StatusFilterClass;
			labelKey: string;
			hintKey: string;
		}> = [
			{
				statusClass: "todo",
				labelKey: "taskSelection.statusFilterTodo",
				hintKey: "taskSelection.statusFilterTodoHint",
			},
			{
				statusClass: "in-progress",
				labelKey: "taskSelection.statusFilterInProgress",
				hintKey: "taskSelection.statusFilterInProgressHint",
			},
			{
				statusClass: "completed",
				labelKey: "taskSelection.statusFilterCompleted",
				hintKey: "taskSelection.statusFilterCompletedHint",
			},
			{
				statusClass: "cancelled",
				labelKey: "taskSelection.statusFilterCancelled",
				hintKey: "taskSelection.statusFilterCancelledHint",
			},
		];
		this.statusChips = chipSpecs.map((spec) => {
			const el = this.statusRowEl.createEl("button", {
				text: t(spec.labelKey),
				cls: "tah-status-chip",
			});
			el.addEventListener("click", () =>
				this.update((session) => toggleStatusClass(session, spec.statusClass))
			);
			return { el, statusClass: spec.statusClass, hintKey: spec.hintKey };
		});

		this.filterEl = this.leftEl.createDiv({ cls: "tah-picker-filter" });
		const actions = this.leftEl.createDiv({ cls: "tah-picker-actions tah-selection-actions" });
		this.resultCountEl = actions.createDiv({ cls: "tah-range-label" });
		this.addAllBtn = actions.createEl("button", {
			cls: "tah-secondary-btn",
			text: t("taskSelection.addAll", { count: 0 }),
		});
		this.addAllBtn.addEventListener("click", () => this.update(addAllAddable));
		this.leftListEl = this.leftEl.createDiv({ cls: "tah-task-list tah-selection-list" });
		// 「另有 N 条状态未知的任务未显示」提示条：列表底部的弱提示，仅在有任务被藏起时出现
		this.unknownHintEl = this.leftEl.createDiv({ cls: "tah-unknown-hint tah-hidden" });

		this.rightEl = layoutEl.createDiv({ cls: "tah-selection-pane tah-selection-right" });
		const rightHeader = this.rightEl.createDiv({ cls: "tah-main-header" });
		this.rightTitleEl = rightHeader.createEl("h3", {
			text: t("report.joinedTasks", { count: 0 }),
		});
		this.clearBtn = rightHeader.createEl("button", {
			text: t("report.clear"),
			cls: "tah-secondary-btn",
		});
		this.clearBtn.addEventListener("click", () => this.update(clearJoined));
		this.rightListEl = this.rightEl.createDiv({ cls: "tah-task-list tah-selection-list" });

		this.setMobilePane("filter");
	}

	/** 注入任务快照并回到初始状态（口径与区间取自打开时的设置快照）。 */
	setTasks(tasks: TaskInfo[]): void {
		this.session = createSelectionSession({
			tasks,
			dateFields: this.defaultDateFields,
			range: this.initialRange,
			statuses: this.options.statuses,
		});
		// 首帧无上一帧可比，按「首次装配」全量渲染；落帧后首个用户转移才走差量分支（#117）。
		this.renderFrame(frame(this.session), null);
	}

	/** 右栏当前集合，供生成报告读取。 */
	getJoinedTasks(): TaskInfo[] {
		return this.session ? frame(this.session).right.rows : [];
	}

	// ===== 状态推进 =====

	/**
	 * 所有转移的唯一入口：无操作不重绘；有变化则存帧、按上一帧派生重绘范围。
	 * 返回新帧（交互处需要，如重置日历）；无操作为 null。
	 */
	private apply(next: SelectionSession): SelectionFrame | null {
		if (!this.session || next === this.session) return null;
		this.session = next;
		const f = frame(next);
		this.renderFrame(f, this.lastFrame);
		return f;
	}	

	/**
	 * 落帧 + 重绘的唯一入口：存下新帧，再按 `prev` 派生本次重绘范围。
	 * `setTasks` 与 `apply` 都经这里，避免「渲染了但没落帧」再次漂移（#117）。
	 */
	private renderFrame(f: SelectionFrame, prev: SelectionFrame | null): void {
		this.lastFrame = f;
		this.render(f, prev);
	}

	private update(transition: (session: SelectionSession) => SelectionSession): void {
		if (!this.session) return;
		this.apply(transition(this.session));
	}

	private applyQuery(value: string): void {
		if (!this.session) return;
		if (this.searchInput) this.searchInput.value = value;
		this.apply(setQuery(this.session, value));
	}

	private changeTab(tab: SelectionTab): void {
		if (!this.session) return;
		this.apply(switchTab(this.session, tab));
	}

	private setMobilePane(pane: MobilePane): void {
		this.mobilePane = pane;
		this.leftEl.toggleClass("tah-selection-pane-hidden", pane !== "filter");
		this.rightEl.toggleClass("tah-selection-pane-hidden", pane !== "joined");
		this.mobileFilterBtn.toggleClass("tah-tab-active", pane === "filter");
		this.mobileJoinedBtn.toggleClass("tah-tab-active", pane === "joined");
	}

	// ===== 渲染 =====

	/**
	 * 唯一的重绘规则：切页签重建筛选区；时间页每帧回显区间卡片与口径胶囊
	 * （属性级更新，控件对象不重建）；标题页仅查询变化时更新解析提示；
	 * 状态 chips、动作区、未知提示条与两栏每帧刷新。
	 * 日历的**重置**不在此处——那是交互来源的知识，现由 `calendarEffect` 承载、
	 * 经 `applyRangePick` 一处执行（ADR-0023）。
	 */
	private render(f: SelectionFrame, prev: SelectionFrame | null): void {
		if (!prev || prev.filter.tab !== f.filter.tab) {
			this.renderFilter(f);
		} else if (f.filter.tab === "time") {
			this.updateRangeCard(f);
			this.updateDateFieldChips(f);
		} else if (prev.filter.query !== f.filter.query) {
			this.updateTitleMeta(f);
		}
		this.renderStatusChips(f);
		this.renderActions(f);
		this.renderLeftList(f);
		this.renderUnknownHint(f);
		this.renderRightList(f);
	}

	/**
	 * 状态筛选 chips：按下态来自帧回显（aria-pressed 与选中态一致），
	 * 禁用态来自状态目录（目录为空 → 四档禁用不隐藏，防布局跳动，ADR-0021）。
	 */
	private renderStatusChips(f: SelectionFrame): void {
		const disabled = this.options.statuses.length === 0;
		for (const chip of this.statusChips) {
			const selected = f.filter.statusClasses.includes(chip.statusClass);
			chip.el.toggleClass("tah-status-chip-selected", selected);
			chip.el.setAttr("aria-pressed", String(selected));
			chip.el.disabled = disabled;
			chip.el.toggleAttribute("aria-disabled", disabled);
			chip.el.setAttr(
				"title",
				disabled
					? this.options.t("taskSelection.statusFilterDisabled")
					: this.options.t(chip.hintKey)
			);
		}
	}

	/** 「另有 N 条状态未知的任务未显示」：N > 0 且选中任一档时出现的弱提示条。 */
	private renderUnknownHint(f: SelectionFrame): void {
		this.unknownHintEl.setText(
			this.options.t("taskSelection.unknownHidden", { count: f.counts.unknownHidden })
		);
		this.unknownHintEl.toggleClass("tah-hidden", f.counts.unknownHidden === 0);
	}

	private renderActions(f: SelectionFrame): void {
		const { matching, addable, joined } = f.counts;
		this.resultCountEl.setText(
			this.options.t("taskSelection.resultCount", { total: matching, addable })
		);
		this.addAllBtn.setText(this.options.t("taskSelection.addAll", { count: addable }));
		this.addAllBtn.disabled = addable === 0;
		this.rightTitleEl.setText(this.options.t("report.joinedTasks", { count: joined }));
		this.clearBtn.disabled = joined === 0;
		this.mobileJoinedBtn.setText(
			this.options.t("taskSelection.joinedPane", { count: joined })
		);
		this.timeTabBtn.toggleClass("tah-tab-active", f.filter.tab === "time");
		this.titleTabBtn.toggleClass("tah-tab-active", f.filter.tab === "title");
	}

	private renderLeftList(f: SelectionFrame): void {
		this.leftListEl.empty();

		if (f.left.empty) {
			this.leftListEl.createDiv({
				text: this.emptyText(f.left.empty),
				cls: "tah-empty",
			});
			return;
		}

		let actionIndex = 0;
		for (const row of f.left.rows) {
			const task = row.task;
			if (row.state === "joined") {
				// 已加入项留在筛选结果原位，只加标记；不可点、不可聚焦、无手型
				const item = this.leftListEl.createDiv({ cls: "tah-task-item tah-task-joined" });
				item.setAttr("title", this.options.t("taskSelection.joinedHint"));
				this.renderTaskInfo(item, task);
				item.createSpan({
					cls: "tah-task-joined-badge",
					text: this.options.t("taskSelection.joinedBadge"),
				});
				continue;
			}

			const index = actionIndex++;
			this.createActionRow(
				this.leftListEl,
				task,
				this.options.t("taskSelection.addAria", { title: task.title }),
				"＋",
				(refocus) => {
					this.update((session) => addTask(session, task));
					if (refocus) this.focusRowAt(this.leftListEl, index);
				}
			);
		}
	}

	private renderRightList(f: SelectionFrame): void {
		this.rightListEl.empty();

		const tasks = f.right.rows;
		if (tasks.length === 0) {
			this.rightListEl.createDiv({
				text: this.options.t("report.empty"),
				cls: "tah-empty",
			});
			return;
		}

		for (const [index, task] of tasks.entries()) {
			this.createActionRow(
				this.rightListEl,
				task,
				this.options.t("report.removeAria", { title: task.title }),
				"－",
				(refocus) => {
					this.update((session) => removeTask(session, task.id));
					if (refocus) this.focusRowAt(this.rightListEl, index);
				}
			);
		}
	}

	private renderTaskInfo(parent: HTMLElement, task: TaskInfo): void {
		const info = parent.createDiv({ cls: "tah-task-info" });
		info.createDiv({ cls: "tah-task-title", text: task.title });
		renderTaskMeta(info, task, this.options.t);
	}

	/** 可点击的任务行：点击 / Enter / Space 触发同一动作，行尾给出动作提示。 */
	private createActionRow(
		parent: HTMLElement,
		task: TaskInfo,
		ariaLabel: string,
		hintText: string,
		activate: (refocus: boolean) => void
	): void {
		const item = parent.createDiv({ cls: "tah-task-item tah-task-action" });
		item.setAttr("role", "button");
		item.setAttr("tabindex", "0");
		item.setAttr("aria-label", ariaLabel);

		item.addEventListener("click", () => activate(false));
		item.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" && event.key !== " ") return;
			event.preventDefault();
			activate(true);
		});

		this.renderTaskInfo(item, task);
		const hint = item.createSpan({ cls: "tah-task-action-hint", text: hintText });
		hint.setAttr("aria-hidden", "true");
	}

	/** 键盘触发后把焦点交给下一条可操作行；越界时取最后一条。 */
	private focusRowAt(listEl: HTMLElement, index: number): void {
		const rows = listEl.querySelectorAll<HTMLElement>(".tah-task-action");
		if (rows.length === 0) return;
		rows[Math.min(index, rows.length - 1)]?.focus();
	}

	private emptyText(reason: Exclude<LeftEmptyReason, null>): string {
		switch (reason) {
			case "no-range":
				return this.options.t("taskSelection.emptyPickRange");
			case "no-match":
				return this.options.t("taskSelection.emptyNoTasks");
		}
	}

	// ===== 筛选区 =====

	private renderFilter(f: SelectionFrame): void {
		this.filterEl.empty();
		this.calendar = null;
		this.calendarContainer = null;
		this.rangeCardTitleEl = null;
		this.rangeValueEl = null;
		this.rangeInactiveEl = null;
		this.rangePresetSelect = null;
		this.dateFieldChips = [];
		this.resetFieldsBtn = null;
		this.parseLabelEl = null;
		this.searchInput = null;
		this.clearSearchBtn = null;

		if (f.filter.tab === "time") this.renderTimeFilter(f);
		else this.renderTitleFilter(f);
	}

	/**
	 * 「按时间」页的区间卡片（#118 变体 E）：头 = 小标题 + 区间大字 + 周期下拉；
	 * 第二行 = 口径标签（独立一行）+ 五个胶囊 + 「恢复默认口径」；日历在卡片下方。
	 * 区间恒有值，没有「清除」；选「自定义」只把来源切到日历并保留当前区间。
	 */
	private renderTimeFilter(f: SelectionFrame): void {
		const t = this.options.t;

		const card = this.filterEl.createDiv({ cls: "tah-range-card" });

		const head = card.createDiv({ cls: "tah-range-card-head" });
		this.rangeCardTitleEl = head.createDiv({ cls: "tah-range-card-title" });
		this.rangeValueEl = head.createDiv({ cls: "tah-range-value" });
		this.rangeInactiveEl = head.createDiv({
			cls: "tah-range-inactive tah-hidden",
			text: t("taskSelection.rangeInactive"),
		});

		this.rangePresetSelect = head.createEl("select", {
			cls: "tah-range-preset-select",
			attr: { "aria-label": t("taskSelection.rangeCardTitle") },
		});
		for (const preset of RANGE_PRESETS) {
			this.rangePresetSelect.createEl("option", {
				text: t(RANGE_PRESET_LABEL_KEYS[preset]),
				attr: { value: preset },
			});
		}
		this.rangePresetSelect.createEl("option", {
			text: t(RANGE_PRESET_CUSTOM_KEY),
			attr: { value: "custom" },
		});
		this.rangePresetSelect.addEventListener("change", () => {
			if (this.rangePresetSelect) this.choosePresetFromSelect(this.rangePresetSelect.value);
		});

		// 口径标签独立一行；规则说明放悬停提示，不占行内宽度。
		const fields = card.createDiv({
			cls: "tah-range-fields",
			attr: { role: "group", "aria-label": t("taskSelection.rangeFieldsLabel") },
		});
		const label = fields.createSpan({
			cls: "tah-range-fields-label",
			text: t("taskSelection.rangeFieldsLabel"),
		});
		label.setAttr("title", t("taskSelection.rangeFieldsHint"));

		const chipsRow = fields.createDiv({ cls: "tah-range-chip-row" });
		this.dateFieldChips = DATE_FIELDS.map((field) => {
			const el = chipsRow.createEl("button", {
				text: t(dateFieldChipLabelKey(field)),
				cls: "tah-datefield-chip",
			});
			// 短标签之外，原始字段名留在悬停提示里（英文长标签靠它兜底）。
			el.setAttr("title", t(dateFieldLabelKey(field)));
			el.addEventListener("click", () =>
				this.update((session) => toggleDateField(session, field))
			);
			return { el, field };
		});
		this.resetFieldsBtn = chipsRow.createEl("button", {
			text: t("taskSelection.resetDefaultFields"),
			cls: "tah-range-reset-fields",
		});
		this.resetFieldsBtn.addEventListener("click", () => this.update(resetDateFields));

		this.updateRangeCard(f);
		this.updateDateFieldChips(f);

		this.calendarContainer = this.filterEl.createDiv({ cls: "tah-calendar-container" });
		this.calendarContainer.id = "tah-calendar-panel";
		// 自定义来源 = 日历是当前控件：切页签回来也保持展开，否则下拉值不变、无法再打开。
		this.setCalendarOpen(f.filter.rangeSource === "custom");
		this.renderCalendar(f.filter.calendarSeed);
	}

	/** 周期下拉的转移入口：预设直接换区间；「自定义」把来源切到日历并展开面板。 */
	private choosePresetFromSelect(value: string): void {
		if (value === "custom") {
			this.applyRangePick({ kind: "open-custom" });
			return;
		}
		if (isRangePreset(value)) {
			this.applyRangePick({ kind: "preset", range: this.presetRanges[value] });
		}
	}

	/**
	 * 所有区间动作的唯一入口（ADR-0023）：推进 session 后按 `calendarEffect` 处置日历。
	 * 无操作转移不动日历（既有契约：`apply` 返回 null 即跳过）。
	 * 自定义来源的日历保持展开：下拉是唯一入口，值不变时再选「自定义」不会触发 change；
	 * 收起后本次弹窗内只能先切到周期预设再切回自定义才能重开，故不随「选完区间」收起。
	 */
	private applyRangePick(pick: RangePick): void {
		if (!this.session) return;
		const f = this.apply(chooseRange(this.session, pick));
		if (!f) return;
		switch (calendarEffect(pick)) {
			case "rebuild":
				this.renderCalendar(f.filter.calendarSeed);
				this.setCalendarOpen(false);
				break;
			case "open":
				this.renderCalendar(f.filter.calendarSeed);
				this.setCalendarOpen(true);
				break;
			case "keep":
				break;
		}
	}

	/** 展开 / 收起自定义日期面板。 */
	private setCalendarOpen(open: boolean): void {
		this.calendarContainer?.toggleClass("tah-hidden", !open);
		this.calendarContainer?.setAttr("aria-hidden", String(!open));
	}

	/**
	 * 回显区间卡片头与周期下拉：口径为空时标题改为「未按日期筛选」、区间大字隐藏、
	 * 红字提示出现（区间仍有一值，只是对所有任务都不再生效）。
	 */
	private updateRangeCard(f: SelectionFrame): void {
		const t = this.options.t;
		const noFilter = f.filter.dateFields.length === 0;
		const range = f.filter.range;

		this.rangeCardTitleEl?.setText(
			noFilter ? t("taskSelection.rangeNoFilter") : t("taskSelection.rangeCardTitle")
		);
		if (this.rangeValueEl) {
			this.rangeValueEl.setText(
				range === null ? "" : t("taskSelection.rangeValue", { start: range.start, end: range.end })
			);
			this.rangeValueEl.toggleClass("tah-hidden", noFilter);
		}
		this.rangeInactiveEl?.toggleClass("tah-hidden", !noFilter);

		if (this.rangePresetSelect) {
			// 来源决定回显：自定义一律显示「自定义」（即便区间恰与某预设等值）。
			this.rangePresetSelect.value =
				f.filter.rangeSource === "custom" ? "custom" : this.presetForRange(range) ?? "custom";
		}
	}

	/** 回显口径胶囊的按下态与「恢复默认口径」的禁用态（当前集 = 默认集时禁用）。 */
	private updateDateFieldChips(f: SelectionFrame): void {
		const selected = f.filter.dateFields;
		for (const chip of this.dateFieldChips) {
			const on = selected.includes(chip.field);
			chip.el.toggleClass("tah-datefield-chip-selected", on);
			chip.el.setAttr("aria-pressed", String(on));
		}
		if (this.resetFieldsBtn) {
			const same = sameDateFieldSet(selected, this.defaultDateFields);
			this.resetFieldsBtn.disabled = same;
			this.resetFieldsBtn.toggleAttribute("aria-disabled", same);
		}
	}

	/** 区间对应的周期预设；与任一当前预设都不等值时返回 null（回显落到「自定义」）。 */
	private presetForRange(range: DateRange | null): RangePreset | null {
		if (range === null) return null;
		for (const preset of RANGE_PRESETS) {
			if (sameRange(range, this.presetRanges[preset])) return preset;
		}
		return null;
	}

	private renderCalendar(initialRange: DateRange | null): void {
		if (!this.calendarContainer || !this.session) return;
		this.calendarContainer.empty();
		this.calendar = new CalendarWidget(
			this.calendarContainer,
			this.options.weekStartsOnMonday,
			this.options.t,
			this.options.lang,
			initialRange,
			(range) => {
				if (!range) return;
				// 日历内点击走 keep：不重建——两次点击的起点由组件自己保留。
				this.applyRangePick({ kind: "custom", range });
			}
		);
		this.calendar.render();
	}

	private renderTitleFilter(f: SelectionFrame): void {
		const t = this.options.t;

		const searchRow = this.filterEl.createDiv({ cls: "tah-search-row" });
		this.searchInput = searchRow.createEl("input", {
			type: "text",
			placeholder: t("taskSelection.searchPlaceholder"),
			cls: "tah-search-input",
		});
		this.searchInput.value = f.filter.query;
		this.searchInput.addEventListener("input", () => {
			if (this.searchInput) this.applyQuery(this.searchInput.value);
		});

		this.clearSearchBtn = searchRow.createEl("button", {
			cls: "tah-search-clear",
			text: "×",
			attr: { "aria-label": t("taskSelection.clearSearch") },
		});
		this.clearSearchBtn.setAttr("title", t("taskSelection.clearSearch"));
		this.clearSearchBtn.addEventListener("click", () => {
			this.applyQuery("");
			this.searchInput?.focus();
		});

		this.parseLabelEl = this.filterEl.createDiv({ cls: "tah-parse-label tah-range-label" });
		this.updateTitleMeta(f);
	}

	private updateTitleMeta(f: SelectionFrame): void {
		const query = f.filter.parsedQuery;
		const t = this.options.t;
		const parts: string[] = [];
		if (query.keywords.length > 0)
			parts.push(t("taskSelection.parseKeywords", { value: query.keywords.join(" ") }));
		if (query.tags.length > 0)
			parts.push(t("taskSelection.parseTags", { value: query.tags.map((tag) => `#${tag}`).join(" ") }));
		if (query.contexts.length > 0)
			parts.push(
				t("taskSelection.parseContexts", { value: query.contexts.map((c) => `@${c}`).join(" ") })
			);
		if (this.parseLabelEl) {
			this.parseLabelEl.setText(parts.length > 0 ? parts.join("  ·  ") : "");
			this.parseLabelEl.toggleClass("tah-hidden", parts.length === 0);
		}
		if (this.clearSearchBtn) {
			this.clearSearchBtn.toggleClass("tah-hidden", f.filter.query === "");
		}
	}
}

/**
 * 两个区间是否等价（都 null 也算相同）；用于把会话区间映射回周期下拉。
 */
function sameRange(a: DateRange | null, b: DateRange | null): boolean {
	if (a === null || b === null) return a === b;
	return a.start === b.start && a.end === b.end;
}
