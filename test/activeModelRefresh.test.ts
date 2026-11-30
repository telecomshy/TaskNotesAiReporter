/**
 * 回归（#107 / #120）：自定义供应商在供应商弹窗里改变「可选模型集合」后，
 * 顶部「当前模型」下拉自动、立即重绘（不切 Tab、不新增「保存」）。
 * 断言界面可见行为：下拉里有哪些 option、值是什么；「是否发生重绘」用元素实例恒等作代理。
 *
 * 用真实 renderModelTab + FakeEl 假 DOM + stub Setting/Modal，环境由
 * test/fakes/modelTabHarness.ts 共用搭建。
 * 运行：node --import tsx --import ./test/fakes/obsidian-shim.mjs --test test/activeModelRefresh.test.ts
 */

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { ModelConfig, ModelProvider } from "../src/types";
import { FakeEl } from "./fakes/dom";
import { renderModelTabHarness, type ModelTabHarness } from "./fakes/modelTabHarness";
import { Modal, SecretComponent } from "./fakes/obsidian-stub";

const PROVIDER_ID = "custom-1";
const SECRET_NAME = "tnar-custom-secret";
const BASE_URL = "https://gateway.example/v1";

interface Scenario {
	baseUrl?: string;
	secretId?: string;
	rows?: ModelConfig[];
	activeModel?: string;
	/** 模型清单；缺省＝从未拉取（不标失效）。 */
	modelCatalog?: string[];
}

function makeHarness(scenario: Scenario = {}): ModelTabHarness {
	const provider: ModelProvider = {
		id: PROVIDER_ID,
		name: "自定义供应商",
		type: "custom",
		baseUrl: scenario.baseUrl ?? BASE_URL,
		apiKeySecretId: scenario.secretId ?? SECRET_NAME,
		models: [],
		authType: "bearer",
		customModels: scenario.rows ?? [],
		modelCatalog: scenario.modelCatalog,
	};
	return renderModelTabHarness({
		provider,
		activeModel: scenario.activeModel ?? "",
	});
}

/** 顶部下拉的全部 option 元素。 */
function optionEls(root: FakeEl): FakeEl[] {
	const select = root.querySelector(".tah-model-select");
	return select ? select.byTag("option") : [];
}

/** 顶部「选择模型」下拉的全部 option 值（含分组与孤儿占位）。 */
function optionValues(root: FakeEl): string[] {
	return optionEls(root).map((option) => option.value);
}

/** 「选择模型」下拉的 option 值编码 `providerId::model`：测试侧只在这里写一次。 */
function optionValue(modelId: string): string {
	return `${PROVIDER_ID}::${modelId}`;
}

/** 顶部下拉每个 option 的显示文本（含「· 已失效」后缀）。 */
function optionTexts(root: FakeEl): string[] {
	return optionEls(root).map((option) => option.text);
}

/** 最后打开的 Modal（供应商弹窗）。 */
function lastModal(): Modal {
	const modal = Modal.opened[Modal.opened.length - 1];
	assert.ok(modal, "应打开供应商弹窗");
	return modal;
}

/** 打开唯一供应商的编辑弹窗。 */
function openProviderEditor(root: FakeEl): Modal {
	const edit = root.querySelector(".tah-edit-provider-btn");
	assert.ok(edit, "供应商行应有编辑按钮");
	edit.fire("click");
	return lastModal();
}

/** 在供应商弹窗里点「+ 添加模型」，填入 ID 后保存。 */
function addModel(root: FakeEl, id: string): void {
	const modal = openProviderEditor(root);
	const add = modal.contentEl.querySelector(".tah-add-model-btn");
	assert.ok(add, "应有「+ 添加模型」按钮");
	add.fire("click");
	const nameInput = modal.contentEl.querySelector(".tah-model-id-row")!.byTag("input")[0];
	assert.ok(nameInput, "模型表单应有模型 ID 输入框");
	nameInput.value = id;
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");
}

/** 在供应商弹窗里点第一行的「编辑」，返回模型表单里的 ID 输入框。 */
function openFirstModelForm(root: FakeEl): { modal: Modal; idInput: FakeEl } {
	const modal = openProviderEditor(root);
	const edit = modal.contentEl.querySelectorAll(".tah-edit-model-btn")[0];
	assert.ok(edit, "自定义模型行应有编辑按钮");
	edit.fire("click");
	const idInput = modal.contentEl.querySelector(".tah-model-id-row")!.byTag("input")[0];
	assert.ok(idInput, "模型表单应有模型 ID 输入框");
	return { modal, idInput };
}

beforeEach(() => {
	SecretComponent.instances.length = 0;
	Modal.opened.length = 0;
});

// ===== 触发点：模型行新增 / 改名 / 删除 =====

test("添加模型：不切 Tab，下拉立刻包含该模型（US1 / US14）", () => {
	const h = makeHarness({ rows: [] });
	assert.equal(optionValues(h.root).length, 0, "初始没有可选模型");

	addModel(h.root, "gw-model");

	assert.deepEqual(optionValues(h.root), [optionValue("gw-model")]);
});

test("空清单的自定义供应商：添加模型后下拉不标「已失效」（#109）", () => {
	const h = makeHarness({ rows: [], modelCatalog: [] });
	addModel(h.root, "gw-model");
	assert.deepEqual(optionTexts(h.root), ["gw-model"], "空清单不应给手工模型加「已失效」后缀");
});

test("改名模型：旧值不在下拉、新值在下拉（US2）", () => {
	const h = makeHarness({ rows: [{ id: "mc-1", modelId: "old-model" }] });
	const { modal, idInput } = openFirstModelForm(h.root);
	idInput.value = "new-model";
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");

	const values = optionValues(h.root);
	assert.ok(values.includes(optionValue("new-model")), "新值应进入下拉");
	assert.ok(!values.includes(optionValue("old-model")), "旧值应离开下拉");
});

test("删除模型行：下拉立刻不再列出它（US3）", () => {
	const h = makeHarness({
		rows: [
			{ id: "mc-1", modelId: "keep-model" },
			{ id: "mc-2", modelId: "drop-model" },
		],
	});
	const modal = openProviderEditor(h.root);
	const delBtns = modal.contentEl.querySelectorAll(".tah-delete-model-btn");
	const delBtn = delBtns[delBtns.length - 1];
	assert.ok(delBtn, "应有删除按钮");
	delBtn.fire("click");

	const values = optionValues(h.root);
	assert.ok(values.includes(optionValue("keep-model")));
	assert.ok(!values.includes(optionValue("drop-model")), "删除的行不应仍可被选");
});

// ===== 触发点：凭据 / 地址 / 认证方式 / 方言 =====

test("清空自定义供应商密钥：该供应商整组从下拉消失（US5）", () => {
	const h = makeHarness({
		rows: [{ id: "mc-1", modelId: "gw-model" }],
		activeModel: "gw-model",
	});
	assert.ok(h.root.querySelector(".tah-model-select"), "配置齐备时可由下拉选择");

	openProviderEditor(h.root);
	const secret = SecretComponent.instances[SecretComponent.instances.length - 1];
	assert.ok(secret, "未找到密钥控件");
	secret.trigger("");

	assert.equal(h.root.querySelector(".tah-model-select"), null, "唯一供应商不可选后，下拉消失");
	assert.equal(optionValues(h.root).length, 0, "该供应商的模型不再出现在下拉里");
});

test("改 API 地址：供应商从不可选变为可选后，下拉立刻出现（US4）", () => {
	const h = makeHarness({
		baseUrl: "",
		rows: [{ id: "mc-1", modelId: "gw-model" }],
	});
	assert.equal(optionValues(h.root).length, 0, "地址为空时不可选");

	const modal = openProviderEditor(h.root);
	const urlInput = modal.contentEl.querySelector(".tah-provider-url-row")!.byTag("input")[0];
	assert.ok(urlInput, "应有 API 地址输入框");
	urlInput.value = BASE_URL;
	urlInput.fire("change");

	assert.ok(optionValues(h.root).includes(optionValue("gw-model")));
});

test("从「密钥」切到「无认证」：无密钥也可选后下拉立刻出现（US6）", () => {
	const h = makeHarness({
		secretId: "",
		rows: [{ id: "mc-1", modelId: "gw-model" }],
	});
	assert.equal(optionValues(h.root).length, 0, "要求密钥但未选密钥时不可选");

	const modal = openProviderEditor(h.root);
	const authSelect = modal.contentEl.querySelector(".tah-provider-auth-row")!.byTag("select")[0];
	assert.ok(authSelect, "应有认证方式下拉");
	authSelect.value = "none";
	authSelect.fire("change");

	assert.ok(optionValues(h.root).includes(optionValue("gw-model")));
});

test("切换「接口方言」同样触发顶部重绘（US7）", () => {
	const h = makeHarness({ rows: [{ id: "mc-1", modelId: "gw-model" }] });
	const selectBefore = h.root.querySelector(".tah-model-select");
	assert.ok(selectBefore, "配置齐备时应有下拉");

	const modal = openProviderEditor(h.root);
	const styleSelect = modal.contentEl.querySelector(".tah-provider-style-row")!.byTag("select")[0];
	assert.ok(styleSelect, "应有接口方言下拉");
	styleSelect.value = "anthropic";
	styleSelect.fire("change");

	const selectAfter = h.root.querySelector(".tah-model-select");
	assert.ok(selectAfter, "方言切换后下拉仍存在");
	assert.notEqual(selectAfter, selectBefore, "切换方言后顶部卡应重绘");
	assert.equal(h.provider.apiStyle, "anthropic", "方言写入状态");
});

// ===== 不改变可选集合的编辑：下拉内容不变 =====

test("编辑模型参数：模型 ID 不变时下拉内容与当前值不受影响", () => {
	const h = makeHarness({ rows: [{ id: "mc-1", modelId: "gw-model" }], activeModel: "gw-model" });
	const { modal } = openFirstModelForm(h.root);
	const contextInput = modal.contentEl.querySelector(".tah-model-context-row")!.byTag("input")[0];
	assert.ok(contextInput, "应有上下文长度输入框");
	contextInput.value = "204800";
	modal.contentEl.querySelector(".tah-modal-actions")!.querySelector(".mod-cta")!.fire("click");

	assert.deepEqual(optionValues(h.root), [optionValue("gw-model")]);
	assert.equal(h.state.activeModel, "gw-model");
	assert.equal(h.provider.customModels?.[0].contextLength, 204800, "参数写入模型行");
});

// ===== 回归网：重绘后的下拉仍是选择的唯一入口 =====

test("重绘后的「选择模型」下拉仍可正常选中（US13 / 回归网）", () => {
	const h = makeHarness({ rows: [{ id: "mc-1", modelId: "gw-model" }] });
	const select = h.root.querySelector(".tah-model-select");
	assert.ok(select);

	select!.value = optionValue("gw-model");
	select!.fire("change");

	assert.equal(h.state.activeProviderId, PROVIDER_ID);
	assert.equal(h.state.activeModel, "gw-model");
});

// ===== 生命周期（#108）：退订后旧顶卡不许再被重绘 =====

test("dispose 后旧顶部卡不再被重绘（生命周期）", () => {
	const h = makeHarness({ rows: [{ id: "mc-1", modelId: "gw-model" }] });
	const selectBefore = h.root.querySelector(".tah-model-select");
	assert.ok(selectBefore);

	h.dispose();
	h.ctx.providers.renameModel(PROVIDER_ID, "mc-1", "renamed-model");

	assert.equal(
		h.root.querySelector(".tah-model-select"),
		selectBefore,
		"退订后不应重建顶卡（仍是同一元素实例）"
	);
	assert.ok(
		!optionValues(h.root).includes(optionValue("renamed-model")),
		"旧下拉不应反映退订后的模型改名"
	);
});
