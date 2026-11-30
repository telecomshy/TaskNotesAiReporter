/**
 * API 密钥控件（#120 自 modelTab 抽出）：固定点掩码 + Obsidian 原生 SecretComponent
 * 的「更改 / 新建」按钮，另给「管理密钥」入口与「密钥不可用」内联提示。
 *
 * 重命名 / 删除归 Obsidian 密钥存储（ADR-0008）；本控件只读写「密钥名」。
 */

import { Notice, SecretComponent, type App } from "obsidian";
import type { Translator } from "../i18n";
import type { ProviderSettings } from "./providerSettings";

/** 固定位数的密钥掩码（8 颗圆点），替代原生「点 + ×」显示。 */
const SECRET_MASK = "••••••••";

/** 密钥控件依赖面：只读取「密钥是否缺失」，不碰其它供应商命令。 */
export interface SecretControlContext {
	app: App;
	providers: Pick<ProviderSettings, "isSecretMissing">;
	t: Translator;
}

/** 密钥控件句柄：调用方可在认证方式切换时同步掩码与提示。 */
export interface SecretControl {
	component: SecretComponent;
	/** 重新计算掩码显隐与「密钥不可用」提示。 */
	syncSecretState: (secretId: string) => void;
}

/**
 * 挂载密钥选择控件：变更时先同步掩码再回调（回调负责写设置或草稿）。
 * @param host 控件宿主（通常位于 Setting 行的 control 区）
 * @param secretId 当前密钥名
 */
export function attachSecretControl(
	ctx: SecretControlContext,
	host: HTMLElement,
	secretId: string,
	onChange: (value: string) => void
): SecretControl {
	host.addClass("tah-secret-host");
	const t = ctx.t;
	const mask = host.createSpan({ cls: "tah-secret-mask", text: SECRET_MASK });
	const component = new SecretComponent(ctx.app, host).setValue(secretId);

	const manageBtn = host.createEl("button", { text: t("model.manageSecret") });
	manageBtn.addClass("tah-secret-manage-btn");
	manageBtn.addEventListener("click", () => openSecretStorage(ctx));

	const hint = host.createSpan({
		cls: "tah-secret-hint tah-hidden",
		text: t("model.secretUnavailable"),
	});

	const syncSecretState = (value: string): void => {
		mask.toggleClass("is-empty", value.trim() === "");
		hint.toggleClass("tah-hidden", !ctx.providers.isSecretMissing(value));
	};
	syncSecretState(secretId);

	component.onChange((value) => {
		syncSecretState(value);
		onChange(value);
	});
	return { component, syncSecretState };
}

/** Obsidian「密钥存储」设置页的 tab id（内部 API 跳转，见 ADR-0008）。 */
const SECRET_STORAGE_TAB_ID = "keychain";

/** 打开 Obsidian 的「密钥存储」设置页（内部 API 不在公开类型里，见 ADR-0008；带降级提示）。 */
function openSecretStorage(ctx: SecretControlContext): void {
	const setting = (ctx.app as unknown as {
		setting?: { open?: () => void; openTabById?: (id: string) => void };
	}).setting;
	try {
		if (setting?.open && setting?.openTabById) {
			setting.open();
			setting.openTabById(SECRET_STORAGE_TAB_ID);
			return;
		}
	} catch {
		// 内部 API 不可用，走降级提示
	}
	new Notice(ctx.t("model.manageSecretHint"));
}
