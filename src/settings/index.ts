/**
 * 设置页主入口：Tab 栏 + 内容分派。
 * 各 Tab 的具体渲染逻辑拆分为：
 *  - modelTab.ts      「模型配置」Tab
 *  - templateTab.ts   「模板配置」Tab
 *  - generalTab.ts    「常规配置」Tab
 */

import { PluginSettingTab, type App, type EventRef } from "obsidian";
import type TaskNotesAIHelperPlugin from "../../main";
import { renderModelTab } from "./modelTab";
import { renderGeneralTab } from "./generalTab";
import { renderTemplateTab } from "./templateTab";

type TabName = "model" | "general" | "template";

/** README 的配置说明章节（文档链接目标）。 */
const DOCS_URL = "https://github.com/telecomshy/TaskNotesAiReporter#setup";

export class TaskNotesAIHelperSettingTab extends PluginSettingTab {
	private currentTab: TabName = "model";
	/** 密钥存储变化订阅（每次 display 重新绑定，见 ADR-0008）。 */
	private secretRef: EventRef | null = null;
	/** 「模型配置」Tab 的顶卡重绘退订（#108；重画前 / 收起时调用）。 */
	private modelTabDispose: (() => void) | null = null;

	constructor(
		app: App,
		private plugin: TaskNotesAIHelperPlugin
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		this.disposeModelTab();
		containerEl.empty();
		containerEl.addClass("tah-settings");

		// Tab 栏（TaskNotes 风格的中性胶囊；文档链接靠右）
		const tabBar = containerEl.createDiv({ cls: "tah-tab-bar" });
		const modelTabBtn = tabBar.createEl("button", { text: this.plugin.t("settings.tabModel") });
		const templateTabBtn = tabBar.createEl("button", {
			text: this.plugin.t("settings.tabTemplate"),
		});
		const generalTabBtn = tabBar.createEl("button", {
			text: this.plugin.t("settings.tabGeneral"),
		});
		modelTabBtn.addClass("tah-tab-btn");
		templateTabBtn.addClass("tah-tab-btn");
		generalTabBtn.addClass("tah-tab-btn");
		const docsLink = tabBar.createEl("a", {
			cls: "tah-docs-link",
			text: `${this.plugin.t("settings.docs")} ↗`,
			attr: { href: DOCS_URL, target: "_blank", rel: "noopener" },
		});

		const content = containerEl.createDiv({ cls: "tah-tab-content" });

		const refresh = () => {
			// 先退订旧顶卡（#108），再清空重建：旧宿主的回调不许落到已丢弃的 DOM。
			this.disposeModelTab();
			// 语言可能已切换：同步 Tab 文案与文档链接
			modelTabBtn.setText(this.plugin.t("settings.tabModel"));
			templateTabBtn.setText(this.plugin.t("settings.tabTemplate"));
			generalTabBtn.setText(this.plugin.t("settings.tabGeneral"));
			docsLink.setText(`${this.plugin.t("settings.docs")} ↗`);

			modelTabBtn.toggleClass("tah-tab-active", this.currentTab === "model");
			generalTabBtn.toggleClass("tah-tab-active", this.currentTab === "general");
			templateTabBtn.toggleClass("tah-tab-active", this.currentTab === "template");

			content.empty();
			// 切片按当前 tab 现场构造（#98）：界面语言切换后 t 是最新的，且每个 tab 只拿到自己的依赖。
			if (this.currentTab === "model") {
				this.modelTabDispose = renderModelTab(content, {
					app: this.app,
					settings: this.plugin.settings,
					providers: this.plugin.providers,
					t: this.plugin.t,
					refresh,
				});
			} else if (this.currentTab === "template") {
				renderTemplateTab(content, {
					app: this.app,
					settings: this.plugin.settings,
					appSettings: this.plugin.appSettings,
					t: this.plugin.t,
					refresh,
				});
			} else {
				renderGeneralTab(content, {
					settings: this.plugin.settings,
					appSettings: this.plugin.appSettings,
					t: this.plugin.t,
					applyLanguage: () => this.plugin.applyLanguage(),
					refresh,
				});
			}
		};

		modelTabBtn.addEventListener("click", () => {
			this.currentTab = "model";
			refresh();
		});
		generalTabBtn.addEventListener("click", () => {
			this.currentTab = "general";
			refresh();
		});
		templateTabBtn.addEventListener("click", () => {
			this.currentTab = "template";
			refresh();
		});

		// 密钥存储变化（增删改）时重渲染，刷新密钥控件的「不可用」提示。
		if (this.secretRef) this.app.secretStorage.offref(this.secretRef);
		this.secretRef = this.app.secretStorage.on("changed", () => refresh());

		refresh();
	}

	hide(): void {
		this.disposeModelTab();
		if (this.secretRef) {
			this.app.secretStorage.offref(this.secretRef);
			this.secretRef = null;
		}
		super.hide();
	}

	/** 退订「模型配置」Tab 的顶卡重绘（#108）；重画前 / 收起时各调一次。 */
	private disposeModelTab(): void {
		this.modelTabDispose?.();
		this.modelTabDispose = null;
	}
}
