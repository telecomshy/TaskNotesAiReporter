/**
 * 供应商编辑弹窗（#120）：单模态两视图——连接 + 模型列表 / 单个模型表单。
 *
 * 主页面一行一个供应商，右侧「编辑」打开本弹窗；新增供应商先建本地草稿，
 * 点「保存」才调用 `addProvider` 并写入字段（取消不落库）。删除供应商不在本弹窗，
 * 由供应商行的垃圾桶触发共享确认弹窗。
 *
 * 视图只与 `ProviderSettings` 门面对话（ADR-0012）；领域规则（保护当前模型、
 * 名称唯一、模型去重）在命令层。
 */

import { Modal, Notice, Setting, type App } from "obsidian";
import { apiStyleOf } from "../core/apiStyle";
import type { Translator } from "../i18n";
import type { ApiStyle, ModelProvider } from "../types";
import { makeId } from "./values";
import {
	addManualModelRow,
	enabledModels,
	isModelStale,
	modelRows,
	providerHasModelId,
	setEnabledModels,
	type ModelParams,
	type ModelRowView,
} from "./providerModels";
import { isActiveModel, type ProviderSettings } from "./providerSettings";
import type { SettingsSnapshot } from "./owner";
import { isProviderNameTaken, nextCustomProviderName } from "./providerNames";
import { attachSecretControl } from "./secretControl";
import { createIconButton, createSectionHeading } from "./layout";
import { runFetchModelsFlow, type FetchModelsSlice } from "./fetchModels";
import { openModelPicker } from "./modelPicker";
import { connectionTestRequest } from "./connectionTest";
import { chatCompletion } from "../ai/client";
import { describeAIError } from "../ai/errorMessage";

/** 供应商弹窗的依赖面：设置快照 + 供应商命令 + 弹窗所需的 app。 */
export interface ProviderModalContext {
	app: App;
	settings: SettingsSnapshot;
	providers: ProviderSettings;
	t: Translator;
	refresh: () => void;
}

/** 打开已有供应商的编辑弹窗。 */
export function openProviderModal(ctx: ProviderModalContext, providerId: string): void {
	new ProviderModal(ctx, providerId, null).open();
}

/** 打开「新建供应商」草稿弹窗：保存前不写入设置。 */
export function openNewProviderModal(ctx: ProviderModalContext): void {
	const draft: ModelProvider = {
		id: makeId("custom"),
		name: nextCustomProviderName(ctx.settings.providers),
		type: "custom",
		baseUrl: "",
		apiKeySecretId: "",
		models: [],
		authType: "bearer",
		customModels: [],
	};
	new ProviderModal(ctx, null, draft).open();
}

type ProviderModalView = "provider" | "model";

class ProviderModal extends Modal {
	private view: ProviderModalView = "provider";
	/** 正在编辑的自定义模型行 id；null＝新增模型。 */
	private editingRowId: string | null = null;
	/** 新供应商草稿的名称 / 地址输入框：保存时直接读当前值，避免依赖 blur 的 change 事件。 */
	private draftNameInput: HTMLInputElement | null = null;
	private draftUrlInput: HTMLInputElement | null = null;

	constructor(
		private readonly ctx: ProviderModalContext,
		private readonly providerId: string | null,
		private readonly draft: ModelProvider | null
	) {
		super(ctx.app);
	}

	private get isNew(): boolean {
		return this.draft !== null;
	}

	private get provider(): ModelProvider | null {
		if (this.draft) return this.draft;
		return this.ctx.settings.providers.find((p) => p.id === this.providerId) ?? null;
	}

	onOpen(): void {
		this.contentEl.empty();
		this.contentEl.addClass("tah-modal");
		this.modalEl.addClass("tah-settings-modal");
		this.modalEl.addClass("tah-provider-modal");
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private render(): void {
		const provider = this.provider;
		if (!provider) {
			this.close();
			return;
		}
		this.contentEl.empty();
		if (this.view === "model") this.renderModelView(provider);
		else this.renderProviderView(provider);
	}

	// ===== 供应商视图（连接 + 模型） =====

	private renderProviderView(provider: ModelProvider): void {
		const t = this.ctx.t;
		this.setTitle(
			this.isNew ? t("model.newProvider") : `${t("model.editProvider")} · ${provider.name}`
		);

		createSectionHeading(this.contentEl, t("model.connection"));
		if (provider.type === "custom") this.renderCustomConnection(provider);
		else this.renderPresetConnection(provider);

		const modelsHeading = createSectionHeading(
			this.contentEl,
			t("model.models"),
			t("model.modelsDesc")
		);
		const fetchBtn = modelsHeading.actions.createEl("button", {
			text: t("model.fetchModels"),
			cls: "tah-fetch-models-btn",
		});
		fetchBtn.addEventListener("click", () => void this.fetchModels(provider));
		const addBtn = modelsHeading.actions.createEl("button", {
			text: t("model.addModel"),
			cls: "tah-add-model-btn",
		});
		addBtn.addEventListener("click", () => this.openModelForm(null));

		if (provider.type === "preset") {
			const models = enabledModels(provider);
			if (models.length === 0) this.renderEmptyModels(t("model.noModelsPreset"));
			for (const modelId of models) this.renderPresetModelRow(provider, modelId);
		} else {
			const rows = modelRows(provider);
			if (rows.length === 0) this.renderEmptyModels(t("model.noModelsCustom"));
			for (const row of rows) this.renderCustomModelRow(provider, row);
		}

		this.renderProviderFooter();
	}

	private renderCustomConnection(provider: ModelProvider): void {
		const t = this.ctx.t;
		const nameRow = new Setting(this.contentEl)
			.setName(t("model.providerName"))
			.setClass("tah-provider-name-row");
		nameRow.addText((text) => {
			text.setPlaceholder(t("model.providerNamePlaceholder")).setValue(provider.name);
			if (this.isNew) this.draftNameInput = text.inputEl;
			text.inputEl.addEventListener("change", () => {
				this.applyName(text.inputEl.value, text.inputEl, provider);
			});
		});

		const style = apiStyleOf(provider);
		const styleRow = new Setting(this.contentEl)
			.setName(t("model.apiStyle"))
			.setDesc(t("model.apiStyleDesc"))
			.setClass("tah-provider-style-row");
		styleRow.addDropdown((dropdown) =>
			dropdown
				.addOption("openai", t("model.apiStyleOpenai"))
				.addOption("anthropic", t("model.apiStyleAnthropic"))
				.setValue(style)
				.onChange((value) => {
					if (this.isNew && this.draft) this.draft.apiStyle = value as ApiStyle;
					else this.ctx.providers.setProviderApiStyle(provider.id, value as ApiStyle);
					this.render();
					this.ctx.refresh();
				})
		);

		const urlRow = new Setting(this.contentEl)
			.setName(t("model.apiUrl"))
			.setClass("tah-provider-url-row");
		if (style === "anthropic") urlRow.setDesc(t("model.apiStyleHint"));
		urlRow.addText((text) => {
			text.setPlaceholder(t("model.apiUrlPlaceholder")).setValue(provider.baseUrl);
			if (this.isNew) this.draftUrlInput = text.inputEl;
			text.inputEl.addEventListener("change", () => {
				const value = text.inputEl.value.trim();
				if (this.isNew && this.draft) this.draft.baseUrl = value;
				else this.ctx.providers.setProviderBaseUrl(provider.id, value);
				text.inputEl.value = value;
				this.ctx.refresh();
			});
		});

		// 认证方式 + API 密钥共用一个块：块内不画线，块后一条线。
		const authPair = this.contentEl.createDiv({ cls: "tah-related-pair" });
		const authRow = new Setting(authPair)
			.setName(t("model.authType"))
			.setClass("tah-provider-auth-row");
		authRow.addDropdown((dropdown) =>
			dropdown
				.addOption("bearer", style === "anthropic" ? t("model.authApiKeyHeader") : t("model.authBearer"))
				.addOption("none", t("model.authNone"))
				.setValue(provider.authType)
				.onChange((value) => {
					const authType = value as ModelProvider["authType"];
					if (this.isNew && this.draft) {
						this.draft.authType = authType;
						if (authType === "none") this.draft.apiKeySecretId = "";
					} else {
						this.ctx.providers.setAuthType(provider.id, authType);
						this.ctx.refresh();
					}
					this.render();
				})
		);
		if (provider.authType !== "none") {
			const secretRow = new Setting(authPair)
				.setName(t("model.apiKeyLabel"))
				.setClass("tah-provider-secret-row");
			this.attachSecret(secretRow, provider);
		}
	}

	private renderPresetConnection(provider: ModelProvider): void {
		const t = this.ctx.t;
		const urlRow = new Setting(this.contentEl)
			.setName(t("model.apiUrl"))
			.setDesc(t("model.apiUrlFixed"))
			.setClass("tah-provider-url-row");
		urlRow.controlEl.createSpan({ text: provider.baseUrl, cls: "tah-readonly" });

		const secretRow = new Setting(this.contentEl)
			.setName(t("model.apiKeyLabel"))
			.setClass("tah-provider-secret-row");
		this.attachSecret(secretRow, provider);
	}

	private attachSecret(setting: Setting, provider: ModelProvider): void {
		const host = setting.controlEl.createDiv();
		attachSecretControl(
			{ app: this.ctx.app, providers: this.ctx.providers, t: this.ctx.t },
			host,
			provider.apiKeySecretId,
			(value) => {
				if (this.isNew && this.draft) {
					this.draft.apiKeySecretId = value;
					return;
				}
				this.ctx.providers.setSecretId(provider.id, value);
				// 清空密钥名可能连带清空启用集（#90）：弹窗内的模型列表随之刷新。
				this.ctx.refresh();
				this.render();
			}
		);
	}

	private applyName(value: string, input: HTMLInputElement, provider: ModelProvider): void {
		const t = this.ctx.t;
		const name = value.trim();
		const fallback = () => {
			input.value = provider.name;
		};
		if (name === "") {
			new Notice(t("model.nameEmpty"));
			fallback();
			return;
		}
		if (isProviderNameTaken(this.ctx.settings.providers, name, this.isNew ? undefined : provider.id)) {
			new Notice(t("model.nameDuplicate"));
			fallback();
			return;
		}
		if (this.isNew && this.draft) {
			this.draft.name = name;
			input.value = name;
			return;
		}
		this.ctx.providers.setProviderName(provider.id, name);
		input.value = provider.name;
		this.setTitle(`${t("model.editProvider")} · ${provider.name}`);
		this.ctx.refresh();
	}

	// ===== 模型行 =====

	private renderEmptyModels(text: string): void {
		new Setting(this.contentEl).setName(text).setClass("tah-empty-model-row");
	}

	private renderPresetModelRow(provider: ModelProvider, modelId: string): void {
		const t = this.ctx.t;
		const row = new Setting(this.contentEl).setName(modelId).setClass("tah-provider-model-row");
		if (isModelStale(provider, modelId)) {
			row.controlEl.createSpan({ cls: "tah-stale-badge", text: t("model.staleBadge") });
		}
		row.addButton((button) => {
			button.setButtonText(t("model.test"));
			button.buttonEl.addClass("tah-test-model-btn");
			button.onClick(() => this.testModel(provider, modelId, {}));
		});
	}

	private renderCustomModelRow(provider: ModelProvider, rowData: ModelRowView): void {
		const t = this.ctx.t;
		const active = isActiveModel(
			this.ctx.settings.activeProviderId,
			this.ctx.settings.activeModel,
			provider.id,
			rowData.modelId
		);
		const row = new Setting(this.contentEl)
			.setName(rowData.modelId || t("model.modelUnnamed"))
			.setDesc(this.describeParams(rowData.params))
			.setClass("tah-provider-model-row");
		if (active) {
			row.controlEl.createSpan({ cls: "tah-active-badge", text: t("model.activeBadge") });
		}
		if (isModelStale(provider, rowData.modelId)) {
			row.controlEl.createSpan({ cls: "tah-stale-badge", text: t("model.staleBadge") });
		}
		row.addButton((button) => {
			button.setButtonText(t("model.test"));
			button.buttonEl.addClass("tah-test-model-btn");
			button.onClick(() => this.testModel(provider, rowData.modelId, rowData.params));
		});
		row.addButton((button) => {
			button.setButtonText(t("common.edit"));
			button.buttonEl.addClass("tah-edit-model-btn");
			button.onClick(() => this.openModelForm(rowData.rowId));
		});
		const deleteButton = createIconButton(
			row.controlEl,
			"trash-2",
			t("common.delete"),
			"tah-delete-model-btn",
			() => this.deleteModel(provider, rowData)
		);
		deleteButton.addClass("tah-model-delete-btn");
	}

	private describeParams(params: ModelParams): string {
		const t = this.ctx.t;
		const parts: string[] = [];
		if (params.contextLength !== undefined) {
			parts.push(`${t("model.contextLength")} ${params.contextLength}`);
		}
		if (params.maxTokens !== undefined) {
			parts.push(`${t("model.maxTokens")} ${params.maxTokens}`);
		}
		return parts.length > 0 ? parts.join(" · ") : t("model.paramsNotSet");
	}

	private deleteModel(provider: ModelProvider, row: ModelRowView): void {
		if (this.isNew && this.draft) {
			this.draft.customModels = (this.draft.customModels ?? []).filter(
				(candidate) => candidate.id !== row.rowId
			);
			this.render();
			return;
		}
		if (this.ctx.providers.isModelProtected(provider.id, row.modelId)) {
			new Notice(this.ctx.t("model.protectActiveModel"));
			return;
		}
		this.ctx.providers.removeModel(provider.id, row.rowId);
		this.ctx.refresh();
		this.render();
	}

	private testModel(provider: ModelProvider, modelId: string, params: ModelParams): void {
		const t = this.ctx.t;
		const id = modelId.trim();
		if (!provider.baseUrl.trim()) {
			new Notice(t("model.testNeedUrl"));
			return;
		}
		if (!id) {
			new Notice(t("model.testNeedModel"));
			return;
		}
		new Notice(t("model.testing"));
		const request = connectionTestRequest({
			provider,
			modelId: id,
			maxTokens: params.maxTokens,
			apiKey:
				provider.authType === "bearer"
					? this.ctx.providers.secretValue(provider.apiKeySecretId)
					: "",
			globals: {
				temperature: this.ctx.settings.temperature,
				maxTokens: this.ctx.settings.maxTokens,
				timeoutSeconds: this.ctx.settings.timeoutSeconds,
			},
		});
		void chatCompletion(request)
			.then(() => {
				new Notice(t("model.testPassed", { model: id }));
			})
			.catch((error) => {
				new Notice(t("model.testFailed", { error: describeAIError(error, t) }));
			});
	}

	// ===== 获取模型列表 =====

	private async fetchModels(provider: ModelProvider): Promise<void> {
		const t = this.ctx.t;
		const draft = this.draft;
		// 草稿供应商不在 settings 里：清单只写本地草稿，挑选也只改草稿。
		const slice: FetchModelsSlice = draft
			? {
					secretValue: (secretId) => this.ctx.providers.secretValue(secretId),
					refreshModelCatalog: (_providerId, models) => {
						draft.modelCatalog = [...models];
					},
				}
			: this.ctx.providers;
		const outcome = await runFetchModelsFlow(
			slice,
			provider,
			this.ctx.settings.timeoutSeconds,
			undefined,
			() => new Notice(t("model.fetching", { name: provider.name }))
		);
		switch (outcome.kind) {
			case "need-url":
				new Notice(t("model.testNeedUrl"));
				return;
			case "need-key":
				new Notice(t("model.fetchNeedKey"));
				return;
			case "secret-missing":
				new Notice(t("model.fetchSecretMissing"));
				return;
			case "failed":
				new Notice(t("model.fetchFailed", { error: describeAIError(outcome.error, t) }));
				return;
			case "failed-no-model-list":
				new Notice(
					`${t("model.fetchFailed", { error: describeAIError(outcome.error, t) })}\n${t("model.fetchFailedNoModelList")}`
				);
				return;
			case "empty":
				new Notice(t("model.fetchEmpty", { name: provider.name }));
				if (!draft) this.ctx.refresh();
				this.render();
				return;
			case "fetched":
				openModelPicker(
					{
						app: this.ctx.app,
						providers: draft
							? {
									isModelProtected: () => false,
									applyPickedModels: (_providerId, picked) => setEnabledModels(draft, picked),
								}
							: this.ctx.providers,
						t,
						refresh: () => {
							if (!draft) this.ctx.refresh();
							this.render();
						},
					},
					provider
				);
				return;
		}
		// 穷尽性守卫：新增结局时这里编译失败，逼视图补上映射。
		const exhaustive: never = outcome;
		void exhaustive;
	}

	// ===== 模型表单视图 =====

	private openModelForm(rowId: string | null): void {
		this.view = "model";
		this.editingRowId = rowId;
		this.render();
	}

	private renderModelView(provider: ModelProvider): void {
		const t = this.ctx.t;
		const editing =
			this.editingRowId === null
				? null
				: modelRows(provider).find((row) => row.rowId === this.editingRowId) ?? null;
		this.setTitle(editing ? t("model.editModel") : t("model.newModel"));

		const backRow = this.contentEl.createDiv({ cls: "tah-modal-back-row" });
		createIconButton(backRow, "arrow-left", t("common.back"), "tah-modal-back", () => {
			this.view = "provider";
			this.editingRowId = null;
			this.render();
		});

		let idInput: HTMLInputElement;
		let contextInput: HTMLInputElement | null = null;
		let maxInput: HTMLInputElement | null = null;

		new Setting(this.contentEl)
			.setName(t("model.modelId"))
			.setClass("tah-model-id-row")
			.addText((text) => {
				text
					.setPlaceholder(t("model.modelIdPlaceholder"))
					.setValue(editing?.modelId ?? "");
				idInput = text.inputEl;
			});

		if (provider.type === "custom") {
			new Setting(this.contentEl)
				.setName(t("model.contextLength"))
				.setDesc(t("model.paramDesc"))
				.setClass("tah-model-context-row")
				.addText((text) => {
					text
						.setPlaceholder("204800")
						.setValue(editing?.params.contextLength?.toString() ?? "");
					contextInput = text.inputEl;
				});
			new Setting(this.contentEl)
				.setName(t("model.maxTokens"))
				.setDesc(t("model.paramDesc"))
				.setClass("tah-model-max-row")
				.addText((text) => {
					text
						.setPlaceholder("65535")
						.setValue(editing?.params.maxTokens?.toString() ?? "");
					maxInput = text.inputEl;
				});
		}

		const actions = this.contentEl.createDiv({ cls: "tah-modal-actions" });
		const cancelBtn = actions.createEl("button", { text: t("common.cancel") });
		cancelBtn.addEventListener("click", () => {
			this.view = "provider";
			this.editingRowId = null;
			this.render();
		});
		const saveBtn = actions.createEl("button", {
			text: t("common.save"),
			cls: "mod-cta",
		});
		saveBtn.addEventListener("click", () => {
			this.saveModel(provider, idInput.value, contextInput?.value, maxInput?.value);
		});
	}

	private saveModel(
		provider: ModelProvider,
		rawId: string,
		contextValue: string | undefined,
		maxValue: string | undefined
	): void {
		const t = this.ctx.t;
		const id = rawId.trim();
		if (!id) {
			new Notice(t("model.modelNeedId"));
			return;
		}
		const duplicate = this.modelIdExists(provider, id, this.editingRowId);
		if (duplicate) {
			new Notice(t("model.modelDuplicate"));
			return;
		}
		const params: ModelParams = {
			contextLength: parseIntSafe(contextValue),
			maxTokens: parseIntSafe(maxValue),
		};

		if (this.isNew && this.draft) {
			this.saveDraftModel(id, params);
		} else if (provider.type === "custom" && this.editingRowId) {
			this.ctx.providers.renameModel(provider.id, this.editingRowId, id);
			this.ctx.providers.setModelParams(provider.id, this.editingRowId, params);
			this.ctx.refresh();
		} else {
			// 预设的手动添加只追加模型 ID（不引入重命名 / 删除语义）。
			this.ctx.providers.addManualModel(
				provider.id,
				id,
				provider.type === "custom" ? params : undefined
			);
			this.ctx.refresh();
		}

		this.view = "provider";
		this.editingRowId = null;
		this.render();
	}

	private modelIdExists(provider: ModelProvider, id: string, exceptRowId: string | null): boolean {
		return providerHasModelId(provider, id, exceptRowId ?? undefined);
	}

	private saveDraftModel(id: string, params: ModelParams): void {
		if (!this.draft) return;
		if (!this.draft.customModels) this.draft.customModels = [];
		const editing = this.editingRowId
			? this.draft.customModels.find((row) => row.id === this.editingRowId)
			: null;
		if (editing) {
			editing.modelId = id;
			editing.contextLength = params.contextLength;
			editing.maxTokens = params.maxTokens;
			return;
		}
		addManualModelRow(this.draft, id, params);
	}

	// ===== 底部按钮 =====

	private renderProviderFooter(): void {
		const t = this.ctx.t;
		const actions = this.contentEl.createDiv({ cls: "tah-modal-actions" });
		if (this.isNew) {
			const cancelBtn = actions.createEl("button", { text: t("common.cancel") });
			cancelBtn.addEventListener("click", () => this.close());
			const saveBtn = actions.createEl("button", {
				text: t("common.save"),
				cls: "mod-cta tah-save-provider-btn",
			});
			saveBtn.addEventListener("click", () => this.saveNewProvider());
			return;
		}
		const doneBtn = actions.createEl("button", { text: t("common.done"), cls: "mod-cta" });
		doneBtn.addEventListener("click", () => this.close());
	}

	private saveNewProvider(): void {
		const t = this.ctx.t;
		const draft = this.draft;
		if (!draft) return;
		const name = (this.draftNameInput?.value ?? draft.name).trim();
		if (name === "") {
			new Notice(t("model.nameEmpty"));
			return;
		}
		if (isProviderNameTaken(this.ctx.settings.providers, name)) {
			new Notice(t("model.nameDuplicate"));
			return;
		}
		draft.name = name;
		draft.baseUrl = (this.draftUrlInput?.value ?? draft.baseUrl).trim();

		this.ctx.providers.addProvider();
		const created = this.ctx.settings.providers[this.ctx.settings.providers.length - 1];
		if (!created) {
			this.close();
			return;
		}
		this.ctx.providers.setProviderName(created.id, name);
		this.ctx.providers.setProviderApiStyle(created.id, apiStyleOf(draft));
		this.ctx.providers.setProviderBaseUrl(created.id, draft.baseUrl);
		this.ctx.providers.setAuthType(created.id, draft.authType);
		this.ctx.providers.setSecretId(created.id, draft.apiKeySecretId);
		for (const row of draft.customModels ?? []) {
			this.ctx.providers.addManualModel(created.id, row.modelId, {
				contextLength: row.contextLength,
				maxTokens: row.maxTokens,
			});
		}
		this.close();
		this.ctx.refresh();
	}
}

/** 正整数解析；非法 / 空值返回 undefined（＝使用全局默认）。 */
function parseIntSafe(value: string | undefined): number | undefined {
	if (value === undefined) return undefined;
	const n = parseInt(value, 10);
	return Number.isFinite(n) && n > 0 ? n : undefined;
}
