/**
 * 回归（#90 / #120）：「获取模型列表」的手动按钮是获取模型的唯一入口——
 * 打开设置页 / 密钥变更不再有任何自动拉取；未配置（密钥名为空）的预设供应商无启用模型。
 *
 * #120 起密钥与「获取模型列表」都在供应商弹窗里：测试先点供应商行的「编辑」，
 * 再驱动弹窗内的接线。网络层用 obsidian-stub 记录。
 * 运行：node --import tsx --import ./test/fakes/obsidian-shim.mjs --test test/fetchGate.test.ts
 */

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { ModelProvider } from "../src/types";
import { FakeEl } from "./fakes/dom";
import { renderModelTabHarness, type ModelTabHarness } from "./fakes/modelTabHarness";
import { Modal, SecretComponent, notices, requests, resetRequests } from "./fakes/obsidian-stub";

const PROVIDER_ID = "kimi";
const SECRET_NAME = "tnar-kimi-abc";
const BASE_URL = "https://api.moonshot.cn/v1";
const MODELS = ["kimi-latest", "moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"];

interface Scenario {
	/** 状态名（断言失败时的可读标签）。 */
	name: string;
	/** 设置里的密钥名（空串＝未配置）。 */
	secretId: string;
	/** SecretStorage 内容：密钥名 → 密钥值。 */
	secrets: Record<string, string>;
	/** 初始启用模型（未配置时应为空；有值用于验证清空联动）。 */
	models?: string[];
	/** 覆盖默认（Kimi 预设）供应商的字段，用于自定义 / 方言变体。 */
	providerOverrides?: Partial<ModelProvider>;
}

function makeHarness(scenario: Scenario): ModelTabHarness {
	const models = scenario.models ?? MODELS;
	const provider: ModelProvider = {
		id: PROVIDER_ID,
		name: "Kimi（月之暗面）",
		type: "preset",
		baseUrl: BASE_URL,
		models: [...models],
		authType: "bearer",
		apiKeySecretId: scenario.secretId,
		modelCatalog: [...MODELS],
		...scenario.providerOverrides,
	};
	return renderModelTabHarness({ provider, secrets: scenario.secrets });
}

/** 等可能的异步链走完。 */
async function flush(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 5));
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

function fetchButton(modal: Modal): FakeEl {
	const btn = modal.contentEl.querySelector(".tah-fetch-models-btn");
	assert.ok(btn, "弹窗内应有「获取模型列表」按钮");
	return btn;
}

/** 供应商弹窗内的模型行名称。 */
function modelRowTexts(modal: Modal): string[] {
	return modal.contentEl
		.querySelectorAll(".tah-provider-model-row")
		.map((row) => row.querySelector(".setting-item-name")?.text ?? "");
}

function pickerOpened(): boolean {
	return Modal.opened.some((modal) => modal.modalEl.hasClass("tah-model-picker"));
}

function resetFakes(): void {
	notices.length = 0;
	SecretComponent.instances.length = 0;
	Modal.opened.length = 0;
	resetRequests();
}

beforeEach(resetFakes);

// ===== 唯一入口：打开设置页 / 密钥变更不自动拉取 =====

test("打开设置页（渲染）不自动拉取：任何密钥状态下网络层零请求", async () => {
	const scenarios: Scenario[] = [
		{ name: "未配置（密钥名为空）", secretId: "", secrets: {} },
		{ name: "密钥名与密钥值齐备", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-live" } },
		{ name: "密钥名已选、密钥值缺失", secretId: SECRET_NAME, secrets: {} },
	];
	for (const scenario of scenarios) {
		resetFakes();
		makeHarness(scenario);
		await flush();
		assert.equal(requests.length, 0, `${scenario.name}：渲染不应发起拉取请求`);
	}
});

test("密钥变更不自动拉取：改选 / 清空密钥名均不发起请求", async () => {
	const h = makeHarness({ name: "未配置", secretId: "", secrets: { [SECRET_NAME]: "sk-live" } });
	await flush();
	openProviderEditor(h.root);
	const secret = SecretComponent.instances[SecretComponent.instances.length - 1];
	assert.ok(secret, "未找到密钥控件");

	secret.trigger(SECRET_NAME);
	await flush();
	assert.equal(requests.length, 0, "改选密钥名不应发起拉取请求");

	secret.trigger("");
	await flush();
	assert.equal(requests.length, 0, "清空密钥名不应发起拉取请求");
});

// ===== 手动「获取模型列表」：守卫与成功路径不变 =====

test("手动按钮把结局映射为提示：未配置时零请求", async () => {
	const h = makeHarness({ name: "未配置", secretId: "", secrets: {} });
	await flush();
	const modal = openProviderEditor(h.root);
	fetchButton(modal).fire("click");
	await flush();
	assert.ok(notices.includes("请先选择 API 密钥"), `实际提示：${JSON.stringify(notices)}`);
	assert.equal(requests.length, 0);
});

test("手动按钮把结局映射为挑选框：成功时一条请求并弹框", async () => {
	resetRequests({ status: 200, json: { data: MODELS.map((id) => ({ id })) } });
	const h = makeHarness({ name: "齐备", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-live" } });
	await flush();
	const modal = openProviderEditor(h.root);
	fetchButton(modal).fire("click");
	await flush();
	assert.equal(requests.length, 1);
	assert.equal(requests[0].url, `${BASE_URL}/models`);
	assert.equal(requests[0].headers.Authorization, "Bearer sk-live");
	assert.ok(pickerOpened(), "手动拉取成功后弹出挑选对话框");
});

// ===== 供应商行的模型行仅展示（#91）：选择唯一入口是「选择模型」下拉 =====

test("点击供应商弹窗里的模型行不改「当前模型」（仅做列表展示）", async () => {
	const h = makeHarness({ name: "已配置", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-live" } });
	await flush();
	const modal = openProviderEditor(h.root);
	const row = modal.contentEl.querySelector(".tah-provider-model-row");
	assert.ok(row, "应有模型行");
	row.fire("click");
	await flush();
	assert.equal(h.state.activeModel, "", "点击模型行不应选中模型");
	assert.equal(h.state.activeProviderId, PROVIDER_ID, "「当前模型」的供应商不应被模型行点击改动");
});

test("「选择模型」下拉是选择的唯一入口：change 即选中", async () => {
	const h = makeHarness({ name: "已配置", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-live" } });
	await flush();
	const select = h.root.querySelector(".tah-model-select");
	assert.ok(select, "应有「选择模型」下拉");
	select.value = `${PROVIDER_ID}::${MODELS[1]}`;
	select.fire("change");
	await flush();
	assert.equal(h.state.activeProviderId, PROVIDER_ID);
	assert.equal(h.state.activeModel, MODELS[1], "下拉 change 应选中该模型");
});

test("模型列表为空（如 Kimi For Coding 密钥）：提示「密钥下无可用模型」，不弹挑选框", async () => {
	resetRequests({ status: 200, json: { object: "list", data: [] } });
	const h = makeHarness({ name: "齐备", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-coding" } });
	await flush();
	const modal = openProviderEditor(h.root);
	fetchButton(modal).fire("click");
	await flush();

	assert.equal(requests.length, 1);
	assert.equal(pickerOpened(), false, "空列表不弹挑选框");
	assert.ok(
		notices.some((n) => n.includes("没有可用模型") && n.includes("Kimi")),
		`应提示「该密钥下没有可用模型」并带供应商名，实际：${JSON.stringify(notices)}`
	);
});

// ===== 失败提示（#116）：404 分类由流程给出，视图只按结局映射 =====

test("404 的视图呈现：自定义 Anthropic 追加手填兜底，Anthropic 预设只报失败", async () => {
	const cases = [
		{
			name: "自定义 Anthropic 供应商",
			providerOverrides: {
				type: "custom",
				name: "自定义 Anthropic",
				baseUrl: "https://gateway.example/v1",
				apiStyle: "anthropic",
				customModels: [{ id: "mc-1", modelId: "claude-sonnet-4-5" }],
			} as Partial<ModelProvider>,
			expectNoModelListHint: true,
		},
		{
			name: "Anthropic 预设",
			providerOverrides: {
				id: "anthropic",
				name: "Anthropic",
				apiStyle: "anthropic",
			} as Partial<ModelProvider>,
			expectNoModelListHint: false,
		},
	];
	for (const testCase of cases) {
		resetFakes();
		resetRequests({ status: 404, json: { error: { message: "Not Found" } } });
		const h = makeHarness({
			name: testCase.name,
			secretId: SECRET_NAME,
			secrets: { [SECRET_NAME]: "sk-live" },
			models: [],
			providerOverrides: testCase.providerOverrides,
		});
		await flush();
		const modal = openProviderEditor(h.root);
		fetchButton(modal).fire("click");
		await flush();

		assert.equal(requests.length, 1, `${testCase.name}：一次拉取请求`);
		assert.equal(pickerOpened(), false, `${testCase.name}：失败不弹挑选框`);
		const notice = notices[notices.length - 1] ?? "";
		assert.ok(notice.includes("获取失败"), `${testCase.name}：应含失败详情，实际：${JSON.stringify(notices)}`);
		assert.equal(
			notice.includes("手动添加模型 ID"),
			testCase.expectNoModelListHint,
			`${testCase.name}：手填兜底提示是否符合边界，实际：${JSON.stringify(notices)}`
		);
	}
});

// ===== 未配置 ⇒ 无启用模型（清空联动在 UI 层可见） =====

test("清空密钥名：弹窗内立即不再显示启用模型", async () => {
	const h = makeHarness({ name: "已配置", secretId: SECRET_NAME, secrets: { [SECRET_NAME]: "sk-live" } });
	await flush();
	const modal = openProviderEditor(h.root);
	assert.equal(modelRowTexts(modal).length, MODELS.length, "已配置时显示启用模型");

	const secret = SecretComponent.instances[SecretComponent.instances.length - 1];
	assert.ok(secret, "未找到密钥控件");
	secret.trigger("");
	await flush();

	assert.deepEqual(modelRowTexts(modal), [], "清空密钥名后应无启用模型");
	assert.deepEqual(h.provider.models, [], "启用集被清空");
});
