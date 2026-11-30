/**
 * 设置页视图接线（#120）：三 tab 与页面头、当前模型 + 思考、供应商行 / 草稿弹窗、
 * 模板行 / 删除确认 / 占位符面板。只断言视图自己决定的事（ADR-0036）；
 * 领域不变量（addManualModel / 名称唯一化 / 占位符插入）在各自纯函数测试里。
 *
 * 运行：node --import tsx --import ./test/fakes/obsidian-shim.mjs --test test/settingsTab.test.ts
 */

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ModelProvider } from "../src/types";
import { FakeEl } from "./fakes/dom";
import { renderSettingsTabHarness, type SettingsTabHarness } from "./fakes/settingsTabHarness";
import { Modal, SecretComponent, notices, resetRequests } from "./fakes/obsidian-stub";

function customProvider(id: string, name: string, models: string[] = ["m1"]): ModelProvider {
	return {
		id,
		name,
		type: "custom",
		baseUrl: "https://gateway.example/v1",
		apiKeySecretId: "secret",
		models: [],
		authType: "bearer",
		customModels: models.map((modelId, index) => ({ id: `${id}-row-${index}`, modelId })),
	};
}

function clickTab(h: SettingsTabHarness, index: number): void {
	const tabs = h.root.querySelectorAll(".tah-tab-btn");
	assert.equal(tabs.length, 3);
	tabs[index].fire("click");
}

function content(h: SettingsTabHarness): FakeEl {
	return h.root.querySelector(".tah-tab-content")!;
}

function lastModal(): Modal {
	const modal = Modal.opened[Modal.opened.length - 1];
	assert.ok(modal, "应打开弹窗");
	return modal;
}

function modalButton(modal: Modal, index: number): FakeEl {
	const buttons = modal.contentEl.querySelector(".tah-modal-actions")!.byTag("button");
	assert.ok(buttons[index], `弹窗应有第 ${index + 1} 个按钮`);
	return buttons[index];
}

/** 在供应商弹窗里点「+ 添加模型」，填入 ID 后保存。 */
function addDraftModel(modal: Modal, id: string): void {
	modal.contentEl.querySelector(".tah-add-model-btn")!.fire("click");
	const idInput = modal.contentEl.querySelector(".tah-model-id-row")!.byTag("input")[0];
	idInput.value = id;
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");
}

beforeEach(() => {
	Modal.opened.length = 0;
	SecretComponent.instances.length = 0;
	notices.length = 0;
	resetRequests();
});

// ===== 三 tab 外壳 =====

test("三个中性胶囊 tab + 文档链接；每个 tab 有页面标题与说明", () => {
	const h = renderSettingsTabHarness();

	const tabs = h.root.querySelectorAll(".tah-tab-btn");
	assert.deepEqual(
		tabs.map((tab) => tab.text),
		["模型", "模板", "常规"]
	);
	const docs = h.root.querySelector(".tah-docs-link")!;
	assert.equal(docs.text, "文档 ↗");
	assert.equal(docs.getAttribute("href"), "https://github.com/telecomshy/TaskNotesAiReporter#setup");
	assert.equal(docs.getAttribute("target"), "_blank");

	assert.equal(content(h).querySelector(".tah-page-title")!.text, "模型配置");
	assert.equal(
		content(h).querySelector(".tah-page-desc")!.text,
		"选择生成报告使用的模型，配置供应商与思考。"
	);

	clickTab(h, 1);
	assert.equal(content(h).querySelector(".tah-page-title")!.text, "报告模板");
	assert.equal(content(h).querySelector(".tah-page-desc")!.text, "管理可复用的报告生成指令。");
	assert.ok(content(h).querySelector(".tah-add-template-btn"));

	clickTab(h, 2);
	assert.equal(content(h).querySelector(".tah-page-title")!.text, "常规配置");
	assert.equal(content(h).querySelector(".tah-page-desc")!.text, "报告输出、日期口径与界面语言。");
	const sections = content(h).querySelectorAll(".tah-section-title").map((el) => el.text);
	assert.deepEqual(sections, ["报告", "日期口径", "界面"]);
});

// ===== 模型 tab：当前模型 + 思考、供应商行 =====

test("当前模型 + 思考共用一个 related pair；供应商一行一个且预设没有垃圾桶", () => {
	const h = renderSettingsTabHarness({
		mutate: (state) => {
			const deepseek = state.providers.find((p) => p.id === "deepseek")!;
			deepseek.apiKeySecretId = "secret";
			deepseek.models = ["m1"];
			deepseek.modelCatalog = ["m1"];
			state.activeProviderId = "deepseek";
			state.activeModel = "m1";
		},
	});

	const pair = content(h).querySelector(".tah-related-pair");
	assert.ok(pair, "当前模型与思考应在一个 related pair 里");
	assert.equal(pair!.querySelectorAll(".tah-current-model-row").length, 1);
	assert.equal(pair!.querySelectorAll(".tah-thinking-row").length, 1);
	assert.ok(pair!.querySelector(".tah-model-select"), "有可选模型时应有当前模型下拉");
	assert.ok(pair!.querySelector(".checkbox-container"), "思考行应是原生 toggle");
	assert.equal(
		pair!.querySelector(".tah-thinking-badge")!.children[1]?.text,
		"内置能力表",
		"能力徽标按显示矩阵呈现"
	);

	const rows = content(h).querySelectorAll(".tah-provider-row");
	assert.equal(rows.length, 6, "默认 6 个预设供应商各占一行");
	assert.equal(content(h).querySelectorAll(".tah-edit-provider-btn").length, 6);
	assert.equal(content(h).querySelectorAll(".tah-delete-provider-btn").length, 0, "预设没有垃圾桶");
});

test("自定义供应商额外有垃圾桶；点击走确认弹窗，确认后才删除", () => {
	const h = renderSettingsTabHarness({
		mutate: (state) => {
			state.providers = [
				customProvider("a", "供应商 A"),
				customProvider("b", "供应商 B"),
			];
			state.activeProviderId = "b";
			state.activeModel = "m1";
		},
	});

	assert.equal(content(h).querySelectorAll(".tah-delete-provider-btn").length, 2);
	const del = content(h).querySelectorAll(".tah-delete-provider-btn")[1];
	del.fire("click");
	const confirm = lastModal();
	assert.ok(confirm.contentEl.querySelector(".tah-confirm-delete"), "应出现危险确认按钮");
	confirm.contentEl.querySelector(".tah-confirm-delete")!.fire("click");

	assert.equal(h.state.providers.length, 1, "确认后才删除");
	assert.equal(h.state.providers[0].name, "供应商 A");
});

// ===== 新增供应商：草稿不落库，保存才出现 =====

test("新增供应商：取消不落库；保存才调用 addProvider 并写入字段与模型", () => {
	const h = renderSettingsTabHarness();
	const before = h.state.providers.length;

	content(h).querySelector(".tah-add-provider-btn")!.fire("click");
	const draft = lastModal();
	assert.equal(h.state.providers.length, before, "打开草稿弹窗不新增供应商");
	assert.ok(draft.contentEl.querySelector(".tah-fetch-models-btn"), "草稿也有「获取模型列表」按钮");
	modalButton(draft, 0).fire("click");
	assert.equal(h.state.providers.length, before, "取消后仍不新增");

	content(h).querySelector(".tah-add-provider-btn")!.fire("click");
	const modal = lastModal();
	const nameInput = modal.contentEl.querySelector(".tah-provider-name-row")!.byTag("input")[0];
	nameInput.value = "我的供应商";
	nameInput.fire("change");
	const urlInput = modal.contentEl.querySelector(".tah-provider-url-row")!.byTag("input")[0];
	urlInput.value = "https://mine.example/v1";
	urlInput.fire("change");

	modal.contentEl.querySelector(".tah-add-model-btn")!.fire("click");
	const idInput = modal.contentEl.querySelector(".tah-model-id-row")!.byTag("input")[0];
	idInput.value = "mine-model";
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");

	modal.contentEl.querySelector(".tah-save-provider-btn")!.fire("click");

	assert.equal(h.state.providers.length, before + 1);
	const created = h.state.providers[h.state.providers.length - 1];
	assert.equal(created.name, "我的供应商");
	assert.equal(created.baseUrl, "https://mine.example/v1");
	assert.deepEqual(created.customModels?.map((row) => row.modelId), ["mine-model"]);
	assert.ok(
		content(h)
			.querySelectorAll(".tah-provider-row")
			.some((row) => row.querySelector(".setting-item-name")?.text === "我的供应商"),
		"保存后列表出现新供应商行"
	);
});

test("新增供应商草稿：删除模型行只改本地草稿，保存后不提交该模型", () => {
	const h = renderSettingsTabHarness();
	const before = h.state.providers.length;

	content(h).querySelector(".tah-add-provider-btn")!.fire("click");
	const modal = lastModal();
	addDraftModel(modal, "keep-model");
	addDraftModel(modal, "drop-model");
	assert.equal(
		modal.contentEl.querySelectorAll(".tah-delete-model-btn").length,
		2,
		"草稿模型行也有删除按钮"
	);

	modal.contentEl.querySelectorAll(".tah-delete-model-btn")[1].fire("click");
	const names = modal.contentEl
		.querySelectorAll(".tah-provider-model-row")
		.map((row) => row.querySelector(".setting-item-name")?.text);
	assert.deepEqual(names, ["keep-model"], "删除后草稿列表只剩一行");
	assert.equal(h.state.providers.length, before, "删除草稿模型不写设置");

	modal.contentEl.querySelector(".tah-save-provider-btn")!.fire("click");
	const created = h.state.providers[h.state.providers.length - 1];
	assert.deepEqual(created.customModels?.map((row) => row.modelId), ["keep-model"]);
});

test("新增供应商草稿：获取模型列表只写本地草稿，挑选后保存一并提交", async () => {
	const h = renderSettingsTabHarness({ secrets: { "draft-secret": "sk-live" } });
	content(h).querySelector(".tah-add-provider-btn")!.fire("click");
	const providerModal = lastModal();

	const urlInput = providerModal.contentEl.querySelector(".tah-provider-url-row")!.byTag("input")[0];
	urlInput.value = "https://draft.example/v1";
	urlInput.fire("change");
	const secret = SecretComponent.instances[SecretComponent.instances.length - 1];
	assert.ok(secret, "草稿应有密钥控件");
	secret.trigger("draft-secret");

	resetRequests({ status: 200, json: { data: [{ id: "m1" }, { id: "m2" }] } });
	providerModal.contentEl.querySelector(".tah-fetch-models-btn")!.fire("click");
	// runFetchModelsFlow 是异步的：等微任务链走完后再驱动挑选框。
	await new Promise((resolve) => setTimeout(resolve, 5));

	const picker = lastModal();
	assert.notEqual(picker, providerModal, "拉取成功后弹出挑选框");
	const checkbox = picker.contentEl.querySelectorAll(".tah-model-picker-row")[0].byTag("input")[0];
	checkbox.checked = true;
	checkbox.fire("change");
	picker.contentEl.querySelector(".tah-model-picker-confirm")!.fire("click");

	const names = providerModal.contentEl
		.querySelectorAll(".tah-provider-model-row")
		.map((row) => row.querySelector(".setting-item-name")?.text);
	assert.deepEqual(names, ["m1"], "挑选结果写进草稿列表");

	providerModal.contentEl.querySelector(".tah-save-provider-btn")!.fire("click");
	const created = h.state.providers[h.state.providers.length - 1];
	assert.deepEqual(created.customModels?.map((row) => row.modelId), ["m1"]);
});

test("供应商改名命中已有名称：Toast 提示并回退输入", () => {
	const h = renderSettingsTabHarness({
		mutate: (state) => {
			state.providers = [
				customProvider("a", "供应商 A"),
				customProvider("b", "供应商 B"),
			];
			state.activeProviderId = "a";
		},
	});

	content(h).querySelectorAll(".tah-edit-provider-btn")[1].fire("click");
	const modal = lastModal();
	const nameInput = modal.contentEl.querySelector(".tah-provider-name-row")!.byTag("input")[0];
	nameInput.value = "供应商 A";
	nameInput.fire("change");

	assert.ok(notices.includes("供应商名称不能重复"), `实际提示：${JSON.stringify(notices)}`);
	assert.equal(nameInput.value, "供应商 B", "输入回退到旧名称");
	assert.equal(h.state.providers.find((p) => p.id === "b")!.name, "供应商 B");

	nameInput.value = "供应商 C";
	nameInput.fire("change");
	assert.equal(h.state.providers.find((p) => p.id === "b")!.name, "供应商 C");
});

// ===== 模板 tab：行、删除确认、编辑弹窗 =====

test("模板新增：弹窗保存后列表出现该行", () => {
	const h = renderSettingsTabHarness({ mutate: (state) => void (state.templates = []) });
	clickTab(h, 1);
	assert.ok(content(h).querySelector(".tah-empty"), "空态提示");

	content(h).querySelector(".tah-add-template-btn")!.fire("click");
	const modal = lastModal();
	const nameInput = modal.contentEl.querySelector(".tah-template-name-input")!;
	nameInput.value = "周报";
	const contentInput = modal.contentEl.querySelector(".tah-template-content-input")!;
	contentInput.value = "{{tasks}}";
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");

	assert.equal(h.state.templates.length, 1);
	assert.equal(h.state.templates[0].name, "周报");
	assert.equal(content(h).querySelector(".tah-template-row")!.querySelector(".setting-item-name")!.text, "周报");
});

test("模板删除：取消不删；确认才删", () => {
	const h = renderSettingsTabHarness({
		mutate: (state) => {
			state.templates = [
				{ id: "tpl_a", name: "模板 A", content: "a" },
				{ id: "tpl_b", name: "模板 B", content: "b" },
			];
		},
	});
	clickTab(h, 1);
	content(h).querySelectorAll(".tah-delete-template-btn")[0].fire("click");
	const cancel = lastModal();
	cancel.contentEl.querySelector(".tah-confirm-cancel")!.fire("click");
	assert.equal(h.state.templates.length, 2, "取消不删");

	content(h).querySelectorAll(".tah-delete-template-btn")[0].fire("click");
	const confirm = lastModal();
	confirm.contentEl.querySelector(".tah-confirm-delete")!.fire("click");
	assert.deepEqual(
		h.state.templates.map((t) => t.name),
		["模板 B"],
		"确认后才删除"
	);
});

test("占位符面板默认折叠依赖的全局 tah-hidden 规则存在", () => {
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
	const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
	assert.match(
		css,
		/\.tah-hidden\.tah-hidden\s*\{[^}]*display:\s*none/,
		"重写设置页样式时不得删掉全局隐藏规则"
	);
});

test("模板编辑弹窗：占位符面板默认收起，展开后 15 个 chip 可插入光标处", () => {
	const h = renderSettingsTabHarness({
		mutate: (state) => {
			state.templates = [{ id: "tpl_a", name: "模板 A", content: "" }];
		},
	});
	clickTab(h, 1);
	content(h).querySelector(".tah-edit-template-btn")!.fire("click");
	const modal = lastModal();

	const panel = modal.contentEl.querySelector(".tah-placeholder-panel")!;
	assert.ok(panel.hasClass("tah-hidden"), "默认收起");
	assert.equal(modal.contentEl.querySelectorAll(".tah-placeholder-chip").length, 15);

	const toggle = modal.contentEl.querySelector(".tah-placeholder-toggle")!;
	assert.ok(
		toggle.querySelector(".tah-placeholder-toggle-icon"),
		"折叠箭头放在文字前面"
	);
	toggle.fire("click");
	assert.ok(!panel.hasClass("tah-hidden"), "点击后展开");
	assert.ok(toggle.hasClass("is-open"), "展开后箭头转为朝下");

	const textarea = modal.contentEl.querySelector(".tah-template-content-input")!;
	textarea.value = "abc";
	textarea.selectionStart = 1;
	textarea.selectionEnd = 1;
	const rangeChip = modal.contentEl
		.querySelectorAll(".tah-placeholder-chip")
		.find((chip) => chip.children[0]?.text === "{{range}}");
	assert.ok(rangeChip, "应有 {{range}} chip");
	rangeChip!.fire("click");

	assert.equal(textarea.value, "a{{range}}bc");
	assert.equal(textarea.selectionStart, 1 + "{{range}}".length, "光标落在插入内容之后");
	assert.equal(textarea.selectionEnd, textarea.selectionStart);
});
