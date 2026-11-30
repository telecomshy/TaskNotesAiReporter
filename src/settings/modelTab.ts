/**
 * 设置页「模型配置」Tab（#120）：TaskNotes 风格的原生 Setting 行。
 *
 * 页面结构：页面头 →「当前模型 + 思考」related pair →「供应商」section（一行一个）。
 * 供应商的连接 / 模型编辑在本目录的 providerModal；本模块只做页面接线。
 * 领域规则（count / 已配置 / 下拉分组 / 思考控件组合）仍由 modelTabModel /
 * thinkingCardModel 纯投影给出。
 */

import { Setting, type App } from "obsidian";
import type { ModelProvider } from "../types";
import type { Translator } from "../i18n";
import type { SettingsSnapshot } from "./owner";
import type { ProviderSettings } from "./providerSettings";
import {
	activeModelCardModel,
	providerRowModel,
} from "./modelTabModel";
import { thinkingCardModel, hasActiveModel } from "./thinkingCardModel";
import { runAndAnnounceThinkingTest } from "../ui/thinkingTestAction";
import { createIconButton, createLinkButton, createPageHeader, createSectionHeading } from "./layout";
import { openNewProviderModal, openProviderModal } from "./providerModal";
import { openConfirmModal } from "./confirmModal";

/** 「模型配置」Tab 的依赖面：模型 / 供应商相关；不含非供应商设置命令。 */
export interface ModelTabContext {
	app: App;
	settings: SettingsSnapshot;
	providers: ProviderSettings;
	t: Translator;
	refresh: () => void;
}

/** 渲染「模型配置」Tab；返回退订函数（selectable 变更时顶卡重绘，见 ADR-0029）。 */
export function renderModelTab(container: HTMLElement, ctx: ModelTabContext): () => void {
	const t = ctx.t;
	createPageHeader(container, t("settings.pageModelTitle"), t("settings.pageModelDesc"));

	// 当前模型 + 思考共用一个块：块内不画线，块后一条线。
	const pair = container.createDiv({ cls: "tah-related-pair" });
	const refreshPair = (): void => {
		pair.empty();
		renderActiveModelPair(pair, ctx);
	};
	refreshPair();

	// 单一失效入口（ADR-0029）：只有 selectable 改变可选模型集合。
	const unsubscribe = ctx.providers.subscribe((kind) => {
		if (kind === "selectable") refreshPair();
	});

	const section = createSectionHeading(container, t("model.providersHeading"));
	const addBtn = section.actions.createEl("button", {
		text: t("model.addProvider"),
		cls: "tah-add-provider-btn",
	});
	addBtn.addEventListener("click", () => openNewProviderModal(ctx));

	for (const provider of ctx.settings.providers) {
		renderProviderRow(container, provider, ctx);
	}

	return unsubscribe;
}

/** 顶部「当前模型 + 思考」两行：一行一个原生 Setting，不画内部分隔线。 */
function renderActiveModelPair(
	pair: HTMLElement,
	ctx: ModelTabContext
): void {
	const t = ctx.t;
	const info = ctx.providers.activeModelInfo();
	const model = activeModelCardModel(ctx.settings, info, t);

	const modelRow = new Setting(pair)
		.setName(t("model.currentModel"))
		.setClass("tah-row-centered tah-current-model-row");
	if (model.options.length === 0) {
		modelRow.setDesc(t("model.noModels"));
	} else {
		const select = modelRow.controlEl.createEl("select", { cls: "tah-model-select" });
		// 孤儿占位（裁决 7）：当前值不在选项里时补一个占位 option，让下拉如实呈现当前值。
		if (model.orphan) {
			const placeholder = select.createEl("option");
			placeholder.value = model.selected;
			placeholder.text = `${info.model} · ${t("model.activeModelUnavailable")}`;
		}
		for (const group of model.options) {
			const optgroup = select.createEl("optgroup");
			optgroup.label = group.providerName;
			for (const option of group.models) {
				const optionEl = optgroup.createEl("option");
				optionEl.value = option.value;
				optionEl.text = option.label;
			}
		}
		select.value = model.selected;
		select.addEventListener("change", () => {
			const value = select.value;
			const sepIndex = value.indexOf("::");
			if (sepIndex < 0) return;
			ctx.providers.selectActiveModel(value.slice(0, sepIndex), value.slice(sepIndex + 2));
			ctx.refresh();
		});
	}

	const view = thinkingCardModel(info);
	const thinkingRow = new Setting(pair)
		.setName(t("model.thinking"))
		.setDesc(hasActiveModel(info) ? t("model.thinkingDesc") : t("model.thinkingNeedModel"))
		.setClass("tah-row-centered tah-thinking-row");
	thinkingRow.addToggle((toggle) => {
		toggle
			.setValue(view.toggle.checked)
			.setDisabled(!view.toggle.enabled)
			.onChange((value) => {
				ctx.providers.setModelThinking(info.providerId, info.model, value ? "on" : "off");
				ctx.refresh();
			});
	});

	const badge = thinkingRow.controlEl.createSpan({
		cls: `tah-thinking-badge tah-thinking-badge-${view.badge.tone}`,
	});
	badge.createSpan({ cls: "tah-thinking-badge-dot" });
	badge.createSpan({ text: t(view.badge.key, view.badge.vars) });
	badge.setAttribute("title", t(view.footnote.key, view.footnote.vars));

	const startTest = (button: HTMLButtonElement, retest: boolean): void => {
		if (!hasActiveModel(info)) return;
		button.setAttribute("disabled", "true");
		button.setText(t("model.thinkingTestRunning"));
		void runAndAnnounceThinkingTest(
			{
				providers: ctx.providers,
				timeoutSeconds: ctx.settings.timeoutSeconds,
				t,
				onDone: ctx.refresh,
			},
			retest
		);
	};

	switch (view.test.kind) {
		case "run": {
			const testBtn = createLinkButton(
				thinkingRow.controlEl,
				t(view.test.labelKey),
				"tah-thinking-test-btn",
				() => startTest(testBtn, false)
			);
			testBtn.disabled = view.test.disabled;
			break;
		}
		case "retest": {
			const retestBtn = createLinkButton(
				thinkingRow.controlEl,
				t(view.test.labelKey),
				"tah-thinking-test-retest",
				() => startTest(retestBtn, true)
			);
			break;
		}
		case "done": {
			const done = thinkingRow.controlEl.createEl("button", {
				text: t(view.test.labelKey),
				cls: "tah-link-btn tah-link-btn-muted tah-thinking-test-done",
			});
			done.disabled = view.test.disabled;
			break;
		}
	}
}

/** 供应商行：名称、状态（已配置/未配置 · N 个模型）、右侧编辑；自定义额外垃圾桶。 */
function renderProviderRow(
	container: HTMLElement,
	provider: ModelProvider,
	ctx: ModelTabContext
): void {
	const t = ctx.t;
	const model = providerRowModel(provider, t);
	const status = model.configured ? t("model.configured") : t("model.notConfigured");
	const setting = new Setting(container)
		.setName(model.name)
		.setDesc(`${status} · ${t("model.modelCount", { count: model.count })}`)
		.setClass("tah-provider-row");

	setting.addButton((button) => {
		button.setButtonText(t("common.edit"));
		button.buttonEl.addClass("tah-edit-provider-btn");
		button.onClick(() => openProviderModal(ctx, provider.id));
	});

	if (model.deletable) {
		createIconButton(
			setting.controlEl,
			"trash-2",
			t("model.providerDelete"),
			"tah-delete-provider-btn",
			() =>
				openConfirmModal(ctx.app, {
					title: t("model.providerDeleteTitle"),
					body: t("model.providerDeleteConfirm", { name: model.name }),
					confirmLabel: t("common.delete"),
					cancelLabel: t("common.cancel"),
					onConfirm: () => {
						ctx.providers.removeProvider(provider.id);
						ctx.refresh();
					},
				})
		);
	}
}
