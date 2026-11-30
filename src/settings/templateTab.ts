/**
 * 设置页「模板」Tab（#120）：一行一个模板 + 原生编辑弹窗。
 *
 * 删除走共享确认弹窗；编辑弹窗下方提供「可用占位符（N）」文字链接，
 * 展开后按组显示 chip，点击插入到 textarea 光标处（纯函数在 core/templatePlaceholders）。
 */

import { Modal, Notice, Setting, setIcon, type App } from "obsidian";
import type { ReportTemplate } from "../types";
import type { Translator } from "../i18n";
import type { AppSettings } from "./appSettings";
import type { SettingsSnapshot } from "./owner";
import {
	TEMPLATE_PLACEHOLDER_COUNT,
	TEMPLATE_PLACEHOLDER_GROUPS,
	insertAtCursor,
} from "../core/templatePlaceholders";
import { createIconButton, createPageHeader } from "./layout";
import { openConfirmModal } from "./confirmModal";

/** 「模板」Tab 的依赖面：模板列表 + 模板命令 + 编辑弹窗所需的 app。 */
export interface TemplateTabContext {
	app: App;
	settings: SettingsSnapshot;
	appSettings: AppSettings;
	t: Translator;
	refresh: () => void;
}

/** 新建模板的默认名称：作为持久化数据，保持语言无关，不随界面语言变化。 */
const NEW_TEMPLATE_NAME = "新模板";

/** 预览折叠空白并截断到 96 个字符。 */
function preview(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > 96 ? `${flat.slice(0, 96)}…` : flat;
}

/** 渲染「模板」Tab。 */
export function renderTemplateTab(container: HTMLElement, ctx: TemplateTabContext): void {
	const t = ctx.t;
	const header = createPageHeader(
		container,
		t("settings.pageTemplateTitle"),
		t("settings.pageTemplateDesc")
	);
	const addBtn = header.actions.createEl("button", {
		text: t("template.add"),
		cls: "tah-add-template-btn",
	});
	addBtn.addEventListener("click", () => openTemplateEditor(ctx, null));

	const templates = ctx.settings.templates;
	if (templates.length === 0) {
		container.createEl("p", { text: t("template.empty"), cls: "tah-empty" });
	}
	for (const template of templates) {
		renderTemplateRow(container, template, ctx);
	}
}

function renderTemplateRow(
	container: HTMLElement,
	template: ReportTemplate,
	ctx: TemplateTabContext
): void {
	const t = ctx.t;
	const row = new Setting(container)
		.setName(template.name)
		.setDesc(preview(template.content))
		.setClass("tah-template-row");

	row.addButton((button) => {
		button.setButtonText(t("common.edit"));
		button.buttonEl.addClass("tah-edit-template-btn");
		button.onClick(() => openTemplateEditor(ctx, template));
	});

	createIconButton(
		row.controlEl,
		"trash-2",
		t("common.delete"),
		"tah-delete-template-btn",
		() =>
			openConfirmModal(ctx.app, {
				title: t("template.deleteTitle"),
				body: t("template.deleteConfirm", { name: template.name }),
				confirmLabel: t("common.delete"),
				cancelLabel: t("common.cancel"),
				onConfirm: () => {
					ctx.appSettings.removeTemplate(template.id);
					ctx.refresh();
				},
			})
	);
}

function openTemplateEditor(ctx: TemplateTabContext, template: ReportTemplate | null): void {
	new TemplateEditModal(ctx.app, ctx.t, template, (name, content) => {
		if (template) ctx.appSettings.updateTemplate(template.id, name, content);
		else ctx.appSettings.addTemplate(name, content);
		ctx.refresh();
	}).open();
}

/** 模板编辑弹窗（新建 / 编辑共用）。 */
class TemplateEditModal extends Modal {
	private nameInput!: HTMLInputElement;
	private contentInput!: HTMLTextAreaElement;

	constructor(
		app: App,
		private readonly t: Translator,
		private readonly template: ReportTemplate | null,
		private readonly onSave: (name: string, content: string) => void
	) {
		super(app);
	}

	onOpen(): void {
		const t = this.t;
		this.contentEl.empty();
		this.contentEl.addClass("tah-modal");
		this.modalEl.addClass("tah-settings-modal");
		this.modalEl.addClass("tah-template-modal");
		this.setTitle(t(this.template ? "template.editTitle" : "template.addTitle"));

		this.contentEl.createDiv({ text: t("template.name"), cls: "tah-form-label" });
		this.nameInput = this.contentEl.createEl("input", { type: "text" });
		this.nameInput.addClass("tah-full-input");
		this.nameInput.addClass("tah-template-name-input");
		this.nameInput.value = this.template?.name ?? NEW_TEMPLATE_NAME;
		this.nameInput.placeholder = t("template.namePlaceholder");

		this.contentEl.createDiv({ text: t("template.content"), cls: "tah-form-label" });
		this.renderPlaceholderPanel();

		this.contentInput = this.contentEl.createEl("textarea", {
			cls: "tah-template-content-input",
		});
		this.contentInput.value = this.template?.content ?? "";
		this.contentInput.rows = 12;
		this.contentInput.placeholder = t("template.modalContentPlaceholder");

		const actions = this.contentEl.createDiv({ cls: "tah-modal-actions" });
		const cancelBtn = actions.createEl("button", { text: t("common.cancel") });
		cancelBtn.addEventListener("click", () => this.close());
		const saveBtn = actions.createEl("button", { text: t("common.save"), cls: "mod-cta" });
		saveBtn.addEventListener("click", () => this.save());
	}

	onClose(): void {
		this.contentEl.empty();
	}

	/** 「可用占位符（N）」文字链接 + 默认收起的按组分 chip 面板。 */
	private renderPlaceholderPanel(): void {
		const t = this.t;
		const wrap = this.contentEl.createDiv({ cls: "tah-placeholder-disclosure" });
		const toggle = wrap.createEl("button", { cls: "tah-placeholder-toggle" });
		const icon = toggle.createSpan({
			cls: "tah-placeholder-toggle-icon",
			attr: { "aria-hidden": "true" },
		});
		setIcon(icon, "chevron-right");
		toggle.createSpan({
			text: t("template.placeholdersToggle", { count: TEMPLATE_PLACEHOLDER_COUNT }),
		});
		const panel = wrap.createDiv({ cls: "tah-placeholder-panel tah-hidden" });

		for (const group of TEMPLATE_PLACEHOLDER_GROUPS) {
			const groupEl = panel.createDiv({ cls: "tah-placeholder-group" });
			groupEl.createDiv({ text: t(group.titleKey), cls: "tah-placeholder-title" });
			const chips = groupEl.createDiv({ cls: "tah-placeholder-chips" });
			for (const item of group.items) {
				const chip = chips.createEl("button", {
					cls: "tah-placeholder-chip",
					attr: { title: item.code },
				});
				chip.createEl("code", { text: item.code });
				chip.createSpan({ text: t(item.labelKey) });
				chip.addEventListener("click", () => this.insert(item.code));
			}
		}
		panel.createEl("p", {
			text: t("template.placeholdersNote"),
			cls: "tah-hint tah-placeholder-note",
		});

		toggle.addEventListener("click", () => {
			const open = panel.hasClass("tah-hidden");
			panel.toggleClass("tah-hidden", !open);
			toggle.toggleClass("is-open", open);
		});
	}

	private insert(code: string): void {
		const result = insertAtCursor(
			this.contentInput.value,
			this.contentInput.selectionStart,
			this.contentInput.selectionEnd,
			code
		);
		this.contentInput.value = result.text;
		this.contentInput.focus();
		this.contentInput.setSelectionRange(result.cursor, result.cursor);
	}

	private save(): void {
		const name = this.nameInput.value.trim();
		if (!name) {
			new Notice(this.t("template.needName"));
			return;
		}
		this.onSave(name, this.contentInput.value);
		this.close();
	}
}
