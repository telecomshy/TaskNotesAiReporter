/**
 * 设置业务逻辑：从原始数据归一化生成设置、解析当前生效的 AI 配置。
 * 与纯类型（src/types.ts）分离，仅依赖 Obsidian 无关的纯逻辑，可单元测试。
 */

import {
	DEFAULT_SETTINGS,
	PRESET_PROVIDERS,
	type LearnedCapability,
	type ModelProvider,
	type ReportTemplate,
	type TaskNotesAIHelperSettings,
	type ThinkingParam,
	type ThinkingSetting,
} from "../types";
import type { PendingSecret } from "./secrets";
import {
	parseLearnedSource,
	normalizeThinkingSetting,
	thinkingOffCandidates,
} from "../core/thinking";
import { coerceApiStyle } from "../core/apiStyle";
import {
	adoptLegacyCustomModels,
	initializeModelCatalog,
	setEnabledModels,
} from "./providerModels";
import {
	coerceRangePreset,
	coerceReportLanguage,
	coerceSelectedTemplateId,
	coerceTemplates,
	coerceUiLanguage,
	coerceWeekStartsOnMonday,
} from "./values";
import { uniquifyProviderNames } from "./providerNames";
import { orderProvidersInPlace } from "./providerOrder";

export type { TaskNotesAIHelperSettings } from "../types";

/** 归一化结果：设置本身 + 待导入 SecretStorage 的旧版明文密钥。 */
export interface NormalizedSettings {
	settings: TaskNotesAIHelperSettings;
	/** 旧版明文密钥；由边界（main.ts）导入 SecretStorage 后即不再保留。 */
	pendingSecrets: PendingSecret[];
}

/** 旧版中文默认示例模板；仅当用户从未改动过它时，一次性迁移为当前英文默认版。 */
const LEGACY_DEFAULT_TEMPLATE = {
	id: "tpl_weekly_example",
	name: "周报（示例）",
	content:
		"请根据以下任务数据，生成一份工作周报。\n\n报告时间范围：{{range}}\n\n要求：\n- 客观基于给定任务数据，不编造不存在的任务或事实。\n- 语言精炼、条理清晰，适合向上汇报。\n- 使用 Markdown 格式。\n\n任务数据如下：\n{{tasks}}",
};

/** 旧版单一模型配置（用于迁移） */
interface LegacySettings {
	baseUrl?: string;
	apiKey?: string;
	model?: string;
}

/**
 * 从加载的原始数据生成最终设置：处理旧版单一模型配置的迁移。
 */
export function normalizeSettings(raw: unknown): NormalizedSettings {
	const data = (raw ?? {}) as Omit<Partial<TaskNotesAIHelperSettings>, "providers"> &
		LegacySettings & { providers?: unknown[] };
	const settings: TaskNotesAIHelperSettings = { ...DEFAULT_SETTINGS };
	const pendingSecrets: PendingSecret[] = [];

	// 常规字段：载入**不改写用户既有数据**，只在缺失 / 非法时按值域回退。
	// #46 列举的「载入与变更共用」规则只有三项：报告语言空回退、界面语言归一、
	// 所选模板必须存在。目录空白 / 日期口径过滤 / 生成参数校验属**变更侧**规则；
	// 若在载入套用会改写用户 data.json，构成 #44 禁止的第三处用户可见变更。
	if (typeof data.temperature === "number") settings.temperature = data.temperature;
	if (typeof data.maxTokens === "number") settings.maxTokens = data.maxTokens;
	if (typeof data.timeoutSeconds === "number") settings.timeoutSeconds = data.timeoutSeconds;
	if (typeof data.reportFolder === "string") settings.reportFolder = data.reportFolder;
	// 日期口径：**空数组是合法值**（= 自动筛选关闭），不再被静默改回默认（#46 的用户可见修正）。
	// 数组内容原样保留——过滤非法项是变更侧规则，载入不做。
	if (Array.isArray(data.dateFields)) settings.dateFields = data.dateFields.slice();
	// 默认区间（#118 / ADR-0037）：**单选枚举没有"无效档"**，非法值兜底为 week。
	// 这与 dateFields「载入原样保留」刻意不同：列表能表达空集，枚举不能，兜底才不会让
	// 界面对着一个没有合法取值的下拉。载入本身不因兜底落盘（值已是默认时不改写）。
	settings.defaultRangePreset = coerceRangePreset(data.defaultRangePreset);
	const weekStartsOnMonday = coerceWeekStartsOnMonday(data.weekStartsOnMonday);
	if (weekStartsOnMonday !== null) settings.weekStartsOnMonday = weekStartsOnMonday;
	settings.language = coerceReportLanguage(data.language);
	settings.uiLanguage = coerceUiLanguage(data.uiLanguage);
	const templates = coerceTemplates(data.templates);
	if (templates !== null) settings.templates = templates;

	settings.templates = migrateExampleTemplate(settings.templates);

	// 上次选择的模板 ID：仅在模板存在时保留，否则回退为不选模板
	settings.selectedTemplateId = coerceSelectedTemplateId(settings.templates, data.selectedTemplateId);

	// 供应商：优先使用新结构；否则用预设（不含固定 custom）
	if (Array.isArray(data.providers) && data.providers.length > 0) {
		// 兼容旧结构：补齐 type/authType 字段
		settings.providers = data.providers
			// 过滤掉空的、纯占位的自定义供应商（旧版默认列表遗留的 "custom" 空壳）。
			// 只有点击「+ 添加模型供应商」并填写了配置的 custom 供应商才应保留。
			.filter((p) => {
				const providerRaw = p as Record<string, unknown>;
				const t = (providerRaw.type as string | undefined) ?? "custom";
				if (t !== "custom") return true; // 预设供应商始终保留
				const baseUrl = (providerRaw.baseUrl as string | undefined) ?? "";
				const secretId = (providerRaw.apiKeySecretId as string | undefined) ?? "";
				const legacyKey = (providerRaw.apiKey as string | undefined) ?? "";
				const models = Array.isArray(providerRaw.models) ? (providerRaw.models as string[]) : [];
				return (
					baseUrl.trim() !== "" ||
					secretId.trim() !== "" ||
					legacyKey.trim() !== "" ||
					models.length > 0
				);
			})
			.map((p) => {
				const providerRaw = p as Record<string, unknown>;
				const type = (providerRaw.type as "preset" | "custom" | undefined) ?? "custom";
				const authType = (providerRaw.authType as "none" | "bearer" | undefined) ?? "bearer";
				const provider = {
					...providerRaw,
					...readApiKeySecretId(providerRaw),
					type,
					authType,
				} as unknown as ModelProvider & { apiKey?: string };
				// 「接口方言」（#105）：合法值原样保留；缺失 / 非法**不发明缺省**（读取侧回落
				// OpenAI 兼容）——载入不改写用户既有数据（#44）。
				const apiStyle = coerceApiStyle(providerRaw.apiStyle);
				if (apiStyle) provider.apiStyle = apiStyle;
				else delete provider.apiStyle;
				// 「思考」两档（#88）：每值经 core/thinking 归一（存量 auto→on）、非法值剔除；
				// 无合法条目即整块不发明（读取侧缺省＝关，见 ADR-0024 / ADR-0026）。
				const thinkingByModel = normalizeThinkingByModel(providerRaw.thinkingByModel);
				if (thinkingByModel) provider.thinkingByModel = thinkingByModel;
				else delete provider.thinkingByModel;
				// 「习得能力」（#89 / #112）：条目逐个校验，非法剔除；「中断」本就不落条目。
				// 缺来源的存量条目原样保留（不补章、不写盘），读取侧按来源不明呈现「习得过期」。
				const learnedByModel = normalizeLearnedByModel(providerRaw.learnedByModel, provider.id);
				if (learnedByModel) provider.learnedByModel = learnedByModel;
				else delete provider.learnedByModel;
				const legacy = providerRaw.apiKey;
				delete provider.apiKey; // 不再持久化明文密钥
				if (typeof legacy === "string" && legacy.trim() !== "" && typeof provider.id === "string") {
					pendingSecrets.push({ providerId: provider.id, plaintext: legacy });
				}
				// 迁移：旧版自定义供应商用 models 字符串数组（供应商级 contextLength/maxTokens 也已废弃），
				// 转为 customModels 每模型配置（写入即 trim，见 providerModels），保持常规配置下拉与卡片模型行可用。
				// 「已是数组则不重复迁移」的守卫读**原始记录**（同 #14 的 catalogRaw 口径），不摸构造出的 provider。
				if (type === "custom" && !Array.isArray(providerRaw.customModels)) {
					const legacyModels = Array.isArray(providerRaw.models) ? (providerRaw.models as string[]) : [];
					adoptLegacyCustomModels(provider, legacyModels);
				}
				// #87 迁移（幂等）：模型清单缺失时初值＝启用集（存量模型并入清单）；
				// 已有清单只做非法值清洗，不并入启用集（否则「已失效」跨载入存活不了）。
				initializeModelCatalog(provider, providerRaw.modelCatalog);
				return provider;
			});
		// 内置预设补齐（#105）：老用户升级后自动看到新预设卡，既有配置与当前模型不受影响。
		backfillPresetProviders(settings.providers);
	} else {
		settings.providers = PRESET_PROVIDERS.map((p) => ({
			...p,
			apiKeySecretId: "",
			authType: "bearer" as const,
		}));
		// 旧版单一模型配置迁移：匹配预设供应商，否则创建新的自定义供应商
		if (data.baseUrl || data.apiKey || data.model) {
			const legacyBase = normalizeBaseUrl(data.baseUrl ?? "");
			const matched = settings.providers.find((p) => {
				const presetBase = normalizeBaseUrl(p.baseUrl);
				return (
					presetBase !== "" &&
					legacyBase !== "" &&
					presetBase.toLowerCase() === legacyBase.toLowerCase()
				);
			});

			if (matched) {
				if (data.apiKey) pendingSecrets.push({ providerId: matched.id, plaintext: data.apiKey });
				// 旧版单模型启用集经 providerModels 写回（coerce 即 trim）；
				// 「当前模型」与启用集同源取值，一并 trim 对齐，避免载入后悬空。
				if (data.model) {
					setEnabledModels(matched, [data.model]);
				}
				settings.activeProviderId = matched.id;
				settings.activeModel = (data.model ?? "").trim();
			} else {
				// 不匹配预设，创建新的自定义供应商；模型行铸造委托 providerModels（写入即 trim）
				const customId = `custom_${Date.now().toString(36)}`;
				const legacyProvider: ModelProvider = {
					id: customId,
					name: "自定义",
					type: "custom",
					baseUrl: data.baseUrl ?? "",
					apiKeySecretId: "",
					models: data.model ? [data.model.trim()] : [],
					authType: "bearer",
					customModels: [],
				};
				if (data.model) adoptLegacyCustomModels(legacyProvider, [data.model]);
				if (data.apiKey) pendingSecrets.push({ providerId: customId, plaintext: data.apiKey });
				settings.providers.push(legacyProvider);
				settings.activeProviderId = customId;
				settings.activeModel = (data.model ?? "").trim();
			}
		}
		// #87 迁移：旧版单模型路径无「模型清单」可考，清单初值＝启用集（存量模型并入清单）。
		for (const p of settings.providers) initializeModelCatalog(p, undefined);
	}

	// 供应商显示顺序（#120 后续）：内置在前、自定义在后；OpenAI / Anthropic 置顶。
	// 只归内存里的顺序，不因此强制落盘；重名归一化按最终显示顺序处理。
	orderProvidersInPlace(settings.providers);
	uniquifyProviderNames(settings.providers);

	// 选用的供应商与模型
	if (typeof data.activeProviderId === "string") {
		settings.activeProviderId = data.activeProviderId;
	}
	if (typeof data.activeModel === "string") {
		// activeModel 与「启用模型」同域：读面统一按 trim 后的模型 id（#99）。
		// 存量数据里带空白的当前模型若不在此对齐，载入后会因读侧 trim 而悬空（no-model）。
		settings.activeModel = data.activeModel.trim();
	}

	// 保证 activeProviderId 存在于 providers
	if (!settings.providers.some((p) => p.id === settings.activeProviderId)) {
		settings.activeProviderId = settings.providers[0]?.id ?? "";
	}

	return { settings, pendingSecrets };
}

/**
 * 内置预设补齐（#105）：按 id 追加**缺失**的内置预设——只追加、不覆盖既有项、不移动既有相对顺序
 * （先追加到列表末尾，随后由 `orderProvidersInPlace` 归一到显示顺序）。幂等；
 * **不因补齐触发落盘**（载入本身的写入只由密钥迁移与清理决定）。
 * 全新安装直接由 `DEFAULT_SETTINGS` 获得同一组预设，故两条路径的预设集一致。
 */
function backfillPresetProviders(providers: ModelProvider[]): void {
	for (const preset of PRESET_PROVIDERS) {
		if (providers.some((p) => p.id === preset.id)) continue;
		providers.push({ ...preset, apiKeySecretId: "", authType: "bearer" });
	}
}

/** 从原始供应商读取密钥名（新结构）；旧版明文由 normalizeSettings 收集进 pendingSecrets。 */
function readApiKeySecretId(
	providerRaw: Record<string, unknown>
): Pick<ModelProvider, "apiKeySecretId"> {
	return {
		apiKeySecretId:
			typeof providerRaw.apiKeySecretId === "string" ? providerRaw.apiKeySecretId : "",
	};
}

/**
 * 归一「思考」两档映射（#88 迁移）：每值经 core/thinking 归一——存量「自动」迁移为「开」，
 * 非法值剔除；无合法条目返回 undefined（＝不发明，读取侧缺省关）。迁移幂等。
 */
function normalizeThinkingByModel(raw: unknown): Record<string, ThinkingSetting> | undefined {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
	const out: Record<string, ThinkingSetting> = {};
	for (const [model, value] of Object.entries(raw as Record<string, unknown>)) {
		const setting = normalizeThinkingSetting(value);
		if (setting !== undefined) out[model] = setting;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 归一「习得能力」映射（#89 / #112）：条目须有合法判定（三档落档值，「中断」不落条目）与
 * 非空测试时间戳，且「可关」条目必须带可解析的关参数；其余情形视为脏数据剔除。
 * 无合法条目返回 undefined（＝不发明，读取侧＝未知，测试入口保持可点）。归一幂等。
 *
 * 来源（#112）：结构可读则原样归一；缺失 / 不可读**原样保留为来源不明**（不发明、不写盘）。
 * `switchable` 条目的关参数名若不属于其**自称来源**的候选清单 → 内部矛盾的脏数据剔除。
 */
function normalizeLearnedByModel(
	raw: unknown,
	providerId: string
): Record<string, LearnedCapability> | undefined {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
	const out: Record<string, LearnedCapability> = {};
	for (const [model, value] of Object.entries(raw as Record<string, unknown>)) {
		const entry = normalizeLearnedCapability(value, providerId);
		if (entry !== undefined) out[model] = entry;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

/** 单条习得能力归一；非法返回 undefined。「可关」条目缺关参数视为脏数据剔除。 */
function normalizeLearnedCapability(
	value: unknown,
	providerId: string
): LearnedCapability | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const raw = value as Record<string, unknown>;
	const verdict = raw.verdict;
	if (verdict !== "not-detected" && verdict !== "switchable" && verdict !== "not-switchable") {
		return undefined;
	}
	if (typeof raw.testedAt !== "string" || raw.testedAt === "") return undefined;
	const off = normalizeThinkingParam(raw.off);
	if (verdict === "switchable" && !off) return undefined;
	// 来源：可读才带上；缺失 / 不可读保持「来源不明」（不补章，ADR-0033）。
	const source = parseLearnedSource(raw.source);
	if (off && source) {
		const candidates = thinkingOffCandidates(
			source.apiStyle,
			providerId,
			source.apiStyle === "openai" ? source.protocol : undefined
		);
		if (!candidates.some((candidate) => candidate.name === off.name)) {
			return undefined; // 参数与自称来源矛盾：脏数据，剔除
		}
	}
	const entry: LearnedCapability = { verdict, testedAt: raw.testedAt };
	if (off) entry.off = off;
	if (typeof raw.triedFields === "number" && Number.isFinite(raw.triedFields)) {
		entry.triedFields = raw.triedFields;
	}
	if (source) entry.source = source;
	return entry;
}

/** 关参数归一：须为非空名字的键值对；非法返回 undefined。 */
function normalizeThinkingParam(value: unknown): ThinkingParam | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const raw = value as Record<string, unknown>;
	if (typeof raw.name !== "string" || raw.name === "") return undefined;
	return { name: raw.name, value: raw.value };
}

/** 把未被用户改动的旧中文示例模板迁移为当前英文默认版；改过的模板原样保留。 */
function migrateExampleTemplate(templates: ReportTemplate[]): ReportTemplate[] {
	const fresh = DEFAULT_SETTINGS.templates.find((t) => t.id === LEGACY_DEFAULT_TEMPLATE.id);
	if (!fresh) return templates;
	return templates.map((t) =>
		t.id === LEGACY_DEFAULT_TEMPLATE.id &&
		t.name === LEGACY_DEFAULT_TEMPLATE.name &&
		t.content === LEGACY_DEFAULT_TEMPLATE.content
			? { ...t, name: fresh.name, content: fresh.content }
			: t
	);
}

/** 规范化 base URL（去掉末尾斜杠与 /v1 版本段），用于供应商匹配 */
function normalizeBaseUrl(url: string): string {
	return url
		.trim()
		.replace(/\/+$/, "")
		.replace(/\/v\d+(\.\d+)*$/i, "");
}
