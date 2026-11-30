/**
 * 设置页「常规」Tab（#120）：页面头 + 三个 section 的原生 Setting 行。
 * 设置项与行为保持不变（报告目录 / 报告语言 / 日期口径 / 默认区间 / 周起始 / 界面语言）。
 */

import { Setting } from "obsidian";
import { DATE_FIELDS, DEFAULT_SETTINGS, RANGE_PRESETS } from "../types";
import {
	RANGE_PRESET_LABEL_KEYS,
	dateFieldLabelKey,
	type Translator,
} from "../i18n";
import type { AppSettings } from "./appSettings";
import type { SettingsSnapshot } from "./owner";
import { createPageHeader, createSectionHeading } from "./layout";

/** 「常规」Tab 的依赖面：非供应商设置命令与界面语言应用。 */
export interface GeneralTabContext {
	settings: SettingsSnapshot;
	appSettings: AppSettings;
	t: Translator;
	applyLanguage: () => void;
	refresh: () => void;
}

/** 渲染「常规」Tab。 */
export function renderGeneralTab(container: HTMLElement, ctx: GeneralTabContext): void {
	const t = ctx.t;
	createPageHeader(container, t("settings.pageGeneralTitle"), t("settings.pageGeneralDesc"));

	createSectionHeading(container, t("settings.sectionReport"));
	new Setting(container)
		.setName(t("settings.reportFolderName"))
		.setDesc(t("settings.reportFolderDesc"))
		.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.reportFolder)
				.setValue(ctx.settings.reportFolder)
				.onChange((value) => {
					ctx.appSettings.setReportFolder(value);
				})
		);

	new Setting(container)
		.setName(t("settings.reportLanguageName"))
		.setDesc(t("settings.reportLanguageDesc"))
		.addText((text) =>
			text
				.setPlaceholder(t("settings.reportLanguagePlaceholder"))
				.setValue(ctx.settings.language)
				.onChange((value) => {
					ctx.appSettings.setReportLanguage(value);
				})
		);

	createSectionHeading(container, t("settings.sectionDates"), t("settings.dateFieldsDesc"));
	// 日期口径逐项来自模型层清单（见 #81）：加一个口径 = 清单一项 + 双语两个文案键。
	for (const field of DATE_FIELDS) {
		new Setting(container)
			.setName(t(dateFieldLabelKey(field)))
			.addToggle((toggle) =>
				toggle
					.setValue(ctx.settings.dateFields.includes(field))
					.onChange((value) => {
						ctx.appSettings.toggleDateField(field, value);
					})
			);
	}

	// 「默认区间」（#118 / ADR-0037）：只提供四个周期，不提供「自定义」——绝对日期不宜当默认。
	new Setting(container)
		.setName(t("settings.defaultRangeName"))
		.setDesc(t("settings.defaultRangeDesc"))
		.addDropdown((dropdown) => {
			for (const preset of RANGE_PRESETS) {
				dropdown.addOption(preset, t(RANGE_PRESET_LABEL_KEYS[preset]));
			}
			dropdown.setValue(ctx.settings.defaultRangePreset).onChange((value) => {
				ctx.appSettings.setDefaultRangePreset(value);
			});
		});

	new Setting(container)
		.setName(t("settings.weekStartsMondayName"))
		.setDesc(t("settings.weekStartsMondayDesc"))
		.addToggle((toggle) =>
			toggle
				.setValue(ctx.settings.weekStartsOnMonday)
				.onChange((value) => {
					ctx.appSettings.setWeekStartsOnMonday(value);
				})
		);

	createSectionHeading(container, t("settings.sectionInterface"));
	// 界面语言：默认「自动」跟随 Obsidian；切换后立即重建翻译器并刷新设置页。
	new Setting(container)
		.setName(t("settings.uiLanguageName"))
		.setDesc(t("settings.uiLanguageDesc"))
		.addDropdown((dropdown) =>
			dropdown
				.addOption("auto", t("settings.uiLanguageAuto"))
				.addOption("zh", t("settings.uiLanguageZh"))
				.addOption("en", t("settings.uiLanguageEn"))
				.setValue(ctx.settings.uiLanguage)
				.onChange((value) => {
					ctx.appSettings.setUiLanguage(value);
					ctx.applyLanguage();
					ctx.refresh();
				})
		);
}
