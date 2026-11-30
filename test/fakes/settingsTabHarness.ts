/**
 * 设置页的测试脚手架（#120）：真实 TaskNotesAIHelperSettingTab + FakeEl 假 DOM。
 * 用 stub 的 PluginSettingTab 提供 containerEl，用真实门面接线；只搭环境，不替测试写断言。
 */

import type { App } from "obsidian";
import type TaskNotesAIHelperPlugin from "../../main";
import { TaskNotesAIHelperSettingTab } from "../../src/settings";
import { createSettingsOwner } from "../../src/settings/owner";
import { createProviderSettings, type ProviderSettings } from "../../src/settings/providerSettings";
import { createAppSettings, type AppSettings } from "../../src/settings/appSettings";
import { BUNDLES, createTranslator, type Translator } from "../../src/i18n";
import {
	DEFAULT_SETTINGS,
	type TaskNotesAIHelperSettings,
} from "../../src/types";
import { FakeEl } from "./dom";

export interface SettingsTabHarnessOptions {
	/** 在 owner 创建前改写状态（供应商 / 模板等）。 */
	mutate?: (state: TaskNotesAIHelperSettings) => void;
	/** 密钥名 → 密钥值。 */
	secrets?: Record<string, string>;
}

export interface SettingsTabHarness {
	tab: TaskNotesAIHelperSettingTab;
	root: FakeEl;
	state: TaskNotesAIHelperSettings;
	providers: ProviderSettings;
	appSettings: AppSettings;
	t: Translator;
}

/** 渲染一次设置页，返回页签实例与根元素。 */
export function renderSettingsTabHarness(options: SettingsTabHarnessOptions = {}): SettingsTabHarness {
	const state = structuredClone(DEFAULT_SETTINGS);
	options.mutate?.(state);
	const secrets = options.secrets ?? {};
	const owner = createSettingsOwner(state, {
		save: async () => {},
		getSecret: (id) => secrets[id] ?? null,
	});
	const providers = createProviderSettings({ owner, onSaveError: () => {} });
	const appSettings = createAppSettings({ owner, onSaveError: () => {} });
	const t = createTranslator(BUNDLES.zh);
	const plugin = {
		settings: owner.get(),
		providers,
		appSettings,
		t,
		applyLanguage: () => {},
	};
	const app = {
		secretStorage: {
			on: () => ({}),
			offref: () => {},
		},
	};
	const tab = new TaskNotesAIHelperSettingTab(
		app as unknown as App,
		plugin as unknown as TaskNotesAIHelperPlugin
	);
	tab.display();
	return { tab, root: tab.containerEl as unknown as FakeEl, state, providers, appSettings, t };
}
