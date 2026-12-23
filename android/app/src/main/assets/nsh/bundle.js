import * as rt from "nsh:rt";
import { append, bindProp, component, cond, element, insert, list, prop, setup, text } from "nsh:rt";
import { host, mount, signal } from "nsh";

//#region \0nsh-app
(0, rt.target)?.("0.10.1");
setup(null, null, null, null, "{\"id\":\"com.example.chatdynamic\",\"name\":\"ChatDynamic\",\"version\":\"1.0.0\",\"build\":1,\"development\":true}");

//#endregion
//#region App.tsx
const LIGHT = {
	background: "#F7F9FE",
	surface: "#FFFFFF",
	surfaceVariant: "#F2F3F7",
	text: "#14151A",
	muted: "#7A7D8C",
	border: "#E7E8EE",
	primary: "#4F46E5",
	onPrimary: "#FFFFFF",
	primaryContainer: "#EEF0FF",
	error: "#B3261E"
};
const DARK = {
	background: "#0D0E14",
	surface: "#171925",
	surfaceVariant: "#232635",
	text: "#ECEDF5",
	muted: "#8C90A6",
	border: "#262938",
	primary: "#A5B4FC",
	onPrimary: "#0D0E14",
	primaryContainer: "#262938",
	error: "#F2B8B5"
};
const SPARKLES = "<path d=\"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z\"/><path d=\"M20 3v4\"/><path d=\"M22 5h-4\"/><path d=\"M4 17v2\"/><path d=\"M5 18H3\"/>";
function icon(color, size) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SPARKLES}</svg>`;
	return (() => {
		const __nsh_hv0 = element("image");
		bindProp(__nsh_hv0, "src", () => `data:image/svg+xml,${encodeURIComponent(svg)}`);
		prop(__nsh_hv0, "style", {
			width: size,
			height: size
		});
		return __nsh_hv0;
	})();
}
function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function stringOr(value, fallback) {
	return typeof value === "string" ? value : fallback;
}
function normalizeSpec(raw) {
	if (!isRecord(raw)) return null;
	const metrics = (Array.isArray(raw.metrics) ? raw.metrics : []).filter(isRecord).map((metric) => ({
		label: stringOr(metric.label, ""),
		value: stringOr(metric.value, ""),
		hint: stringOr(metric.hint, "")
	}));
	const chips = (Array.isArray(raw.chips) ? raw.chips : []).filter((chip) => typeof chip === "string");
	return {
		title: stringOr(raw.title, "动态界面"),
		subtitle: stringOr(raw.subtitle, ""),
		badge: stringOr(raw.badge, "NSH"),
		metrics,
		chips,
		actionLabel: stringOr(raw.actionLabel, "查看详情")
	};
}
function normalizeMessage(raw, index) {
	if (!isRecord(raw)) return null;
	const rawId = raw.id;
	return {
		id: typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : `message-${index}`,
		role: raw.role === "user" ? "user" : "assistant",
		text: stringOr(raw.text, ""),
		errorText: typeof raw.errorText === "string" ? raw.errorText : null,
		isSystemNote: raw.isSystemNote === true,
		spec: normalizeSpec(raw.spec)
	};
}
function normalizePalette(raw, dark) {
	const base = dark ? DARK : LIGHT;
	if (!isRecord(raw)) return base;
	const pick = (key) => stringOr(raw[key], base[key]);
	return {
		background: pick("background"),
		surface: pick("surface"),
		surfaceVariant: pick("surfaceVariant"),
		text: pick("text"),
		muted: pick("muted"),
		border: pick("border"),
		primary: pick("primary"),
		onPrimary: pick("onPrimary"),
		primaryContainer: pick("primaryContainer"),
		error: pick("error")
	};
}
function normalizeChat(payload) {
	const raw = isRecord(payload) ? payload : {};
	const dark = raw.dark === true;
	return {
		messages: (Array.isArray(raw.messages) ? raw.messages : []).map((entry, index) => normalizeMessage(entry, index)).filter((message) => message !== null),
		busy: raw.busy === true,
		dark,
		palette: normalizePalette(raw.palette, dark)
	};
}
function SpecCard(props) {
	const s = props.spec;
	const p = props.palette;
	const id = () => props.messageId();
	const busy = () => Boolean(props.actionBusy()[id()]);
	const note = () => props.actionNote()[id()] ?? "聊天区域由 NSH 渲染，操作经 host 通道回传宿主";
	const onAction = () => {
		const messageId = id();
		if (props.actionBusy()[messageId]) return;
		const spec = s();
		props.actionBusy.update((previous) => ({
			...previous,
			[messageId]: true
		}));
		host.call("chat.action", {
			title: spec.title,
			action: spec.actionLabel
		}).then((result) => {
			const message = result?.message;
			props.actionNote.update((previous) => ({
				...previous,
				[messageId]: message ? String(message) : "宿主已收到操作"
			}));
		}).catch((error) => {
			props.actionNote.update((previous) => ({
				...previous,
				[messageId]: `宿主调用失败：${error instanceof Error ? error.message : String(error)}`
			}));
		}).finally(() => {
			props.actionBusy.update((previous) => ({
				...previous,
				[messageId]: false
			}));
		});
	};
	const card = () => ({
		width: "100%",
		height: 232,
		borderRadius: 12,
		overflow: "hidden",
		backgroundColor: p().surface,
		paddingHorizontal: 14,
		paddingVertical: 12,
		gap: 10
	});
	const iconWrap = () => ({
		width: 34,
		height: 34,
		borderRadius: 11,
		backgroundColor: p().primaryContainer,
		alignItems: "center",
		justifyContent: "center"
	});
	const titleStyle = () => ({
		fontSize: 15,
		fontWeight: "600",
		color: p().text
	});
	const subtitleStyle = () => ({
		fontSize: 11,
		color: p().muted
	});
	const badgeWrap = () => ({
		paddingHorizontal: 8,
		paddingVertical: 3,
		borderRadius: 999,
		backgroundColor: p().primaryContainer
	});
	const badgeStyle = () => ({
		fontSize: 10,
		fontWeight: "600",
		color: p().primary
	});
	const metricBox = () => ({
		flex: 1,
		borderRadius: 12,
		backgroundColor: p().surfaceVariant,
		paddingHorizontal: 10,
		paddingVertical: 8,
		gap: 2
	});
	const metricLabel = () => ({
		fontSize: 10,
		color: p().muted
	});
	const metricValue = () => ({
		fontSize: 16,
		fontWeight: "700",
		color: p().text
	});
	const metricHint = () => ({
		fontSize: 10,
		color: p().muted
	});
	const chipWrap = () => ({
		paddingHorizontal: 9,
		paddingVertical: 4,
		borderRadius: 999,
		borderWidth: 1,
		borderColor: p().border,
		backgroundColor: p().surface
	});
	const chipText = () => ({
		fontSize: 10,
		color: p().muted
	});
	const actionButton = () => ({
		paddingHorizontal: 14,
		paddingVertical: 8,
		borderRadius: 10,
		backgroundColor: p().primary
	});
	const actionText = () => ({
		fontSize: 12,
		fontWeight: "600",
		color: p().onPrimary
	});
	const noteStyle = () => ({
		flex: 1,
		fontSize: 10,
		color: p().muted
	});
	return (() => {
		const __nsh_hv1 = element("view");
		bindProp(__nsh_hv1, "style", () => card());
		const __nsh_hv2 = element("view");
		prop(__nsh_hv2, "style", {
			flexDirection: "row",
			alignItems: "center",
			gap: 10
		});
		const __nsh_hv3 = element("view");
		bindProp(__nsh_hv3, "style", () => iconWrap());
		insert(__nsh_hv3, () => icon(p().primary, 18));
		const __nsh_hv4 = element("view");
		prop(__nsh_hv4, "style", {
			flex: 1,
			gap: 2
		});
		const __nsh_hv5 = element("text");
		bindProp(__nsh_hv5, "style", () => titleStyle());
		insert(__nsh_hv5, () => s().title);
		const __nsh_hv6 = element("text");
		bindProp(__nsh_hv6, "style", () => subtitleStyle());
		insert(__nsh_hv6, () => s().subtitle);
		append(__nsh_hv4, __nsh_hv5);
		append(__nsh_hv4, __nsh_hv6);
		const __nsh_hv7 = element("view");
		bindProp(__nsh_hv7, "style", () => badgeWrap());
		const __nsh_hv8 = element("text");
		bindProp(__nsh_hv8, "style", () => badgeStyle());
		insert(__nsh_hv8, () => s().badge);
		append(__nsh_hv7, __nsh_hv8);
		append(__nsh_hv2, __nsh_hv3);
		append(__nsh_hv2, __nsh_hv4);
		append(__nsh_hv2, __nsh_hv7);
		const __nsh_hv9 = element("view");
		prop(__nsh_hv9, "style", {
			flexDirection: "row",
			gap: 8
		});
		insert(__nsh_hv9, () => s().metrics.map((metric) => (() => {
			const __nsh_hv10 = element("view");
			bindProp(__nsh_hv10, "style", () => metricBox());
			const __nsh_hv11 = element("text");
			bindProp(__nsh_hv11, "style", () => metricLabel());
			insert(__nsh_hv11, () => metric.label);
			const __nsh_hv12 = element("text");
			bindProp(__nsh_hv12, "style", () => metricValue());
			insert(__nsh_hv12, () => metric.value);
			const __nsh_hv13 = element("text");
			bindProp(__nsh_hv13, "style", () => metricHint());
			insert(__nsh_hv13, () => metric.hint);
			append(__nsh_hv10, __nsh_hv11);
			append(__nsh_hv10, __nsh_hv12);
			append(__nsh_hv10, __nsh_hv13);
			return __nsh_hv10;
		})()));
		const __nsh_hv14 = element("view");
		prop(__nsh_hv14, "style", {
			flexDirection: "row",
			flexWrap: "wrap",
			gap: 6
		});
		insert(__nsh_hv14, () => s().chips.map((chip) => (() => {
			const __nsh_hv15 = element("view");
			bindProp(__nsh_hv15, "style", () => chipWrap());
			const __nsh_hv16 = element("text");
			bindProp(__nsh_hv16, "style", () => chipText());
			insert(__nsh_hv16, chip);
			append(__nsh_hv15, __nsh_hv16);
			return __nsh_hv15;
		})()));
		const __nsh_hv17 = element("view");
		prop(__nsh_hv17, "style", {
			flexDirection: "row",
			alignItems: "center",
			gap: 10
		});
		const __nsh_hv18 = element("view");
		prop(__nsh_hv18, "role", "button");
		bindProp(__nsh_hv18, "accessibilityLabel", () => s().actionLabel);
		prop(__nsh_hv18, "onPress", onAction);
		prop(__nsh_hv18, "activeStyle", { opacity: .7 });
		bindProp(__nsh_hv18, "style", () => actionButton());
		const __nsh_hv19 = element("text");
		bindProp(__nsh_hv19, "style", () => actionText());
		insert(__nsh_hv19, () => busy() ? "处理中…" : s().actionLabel);
		append(__nsh_hv18, __nsh_hv19);
		const __nsh_hv20 = element("text");
		bindProp(__nsh_hv20, "style", () => noteStyle());
		insert(__nsh_hv20, () => note());
		append(__nsh_hv17, __nsh_hv18);
		append(__nsh_hv17, __nsh_hv20);
		append(__nsh_hv1, __nsh_hv2);
		append(__nsh_hv1, __nsh_hv9);
		append(__nsh_hv1, __nsh_hv14);
		append(__nsh_hv1, __nsh_hv17);
		return __nsh_hv1;
	})();
}
function ChatRow(props) {
	const m = props.message;
	const p = props.palette;
	const body = () => {
		const message = m();
		return message.errorText ?? message.text;
	};
	const userText = () => m().text;
	const bodyStyle = () => {
		const message = m();
		const palette = p();
		return {
			fontSize: 14,
			lineHeight: 20,
			color: message.errorText ? palette.error : palette.text
		};
	};
	const userWrap = () => ({
		width: "100%",
		alignItems: "flex-end"
	});
	const userBubble = () => ({
		maxWidth: 300,
		borderRadius: 16,
		backgroundColor: p().primary,
		paddingHorizontal: 14,
		paddingVertical: 10
	});
	const userTextStyle = () => ({
		fontSize: 15,
		color: p().onPrimary
	});
	const assistantWrap = () => ({
		width: "100%",
		paddingHorizontal: 2,
		gap: 8
	});
	const typingWrap = () => ({
		width: "100%",
		paddingHorizontal: 2,
		paddingVertical: 4
	});
	const typingText = () => ({
		fontSize: 14,
		lineHeight: 20,
		color: p().muted
	});
	return (() => {
		const __nsh_hv21 = element("view");
		prop(__nsh_hv21, "style", { width: "100%" });
		insert(__nsh_hv21, [
			cond(() => m().role === "typing", () => (() => {
				const __nsh_hv22 = element("view");
				bindProp(__nsh_hv22, "style", () => typingWrap());
				const __nsh_hv23 = element("text");
				bindProp(__nsh_hv23, "style", () => typingText());
				const __nsh_hv24 = text("模型正在回复…");
				append(__nsh_hv23, __nsh_hv24);
				append(__nsh_hv22, __nsh_hv23);
				return __nsh_hv22;
			})()),
			cond(() => m().role === "user", () => (() => {
				const __nsh_hv25 = element("view");
				bindProp(__nsh_hv25, "style", () => userWrap());
				const __nsh_hv26 = element("view");
				bindProp(__nsh_hv26, "style", () => userBubble());
				const __nsh_hv27 = element("text");
				bindProp(__nsh_hv27, "style", () => userTextStyle());
				insert(__nsh_hv27, () => userText());
				append(__nsh_hv26, __nsh_hv27);
				append(__nsh_hv25, __nsh_hv26);
				return __nsh_hv25;
			})()),
			cond(() => m().role === "assistant", () => (() => {
				const __nsh_hv28 = element("view");
				bindProp(__nsh_hv28, "style", () => assistantWrap());
				insert(__nsh_hv28, [cond(() => body().length > 0, () => (() => {
					const __nsh_hv29 = element("text");
					bindProp(__nsh_hv29, "style", () => bodyStyle());
					insert(__nsh_hv29, () => body());
					return __nsh_hv29;
				})()), ((__nsh_hw) => cond(__nsh_hw, () => {
					let __nsh_hl;
					return ((spec) => component(SpecCard, {
						spec,
						messageId: () => m().id,
						palette: p,
						get actionBusy() {
							return props.actionBusy;
						},
						get actionNote() {
							return props.actionNote;
						}
					}))(() => {
						const __nsh_hx = __nsh_hw();
						return __nsh_hx ? __nsh_hl = __nsh_hx : __nsh_hl;
					});
				}))(() => m().spec)]);
				return __nsh_hv28;
			})())
		]);
		return __nsh_hv21;
	})();
}
function ChatApp() {
	const chat = signal(normalizeChat(host.params));
	const actionBusy = signal({});
	const actionNote = signal({});
	host.on("chat", (payload) => {
		if (isRecord(payload)) chat.set(normalizeChat(payload));
	});
	const palette = () => chat().palette;
	const root = () => ({
		flex: 1,
		width: "100%",
		height: "100%",
		backgroundColor: palette().background
	});
	const rows = () => {
		const state = chat();
		const last = state.messages[state.messages.length - 1];
		if (!(state.busy && (!last || last.role !== "assistant" || last.text.length === 0))) return state.messages;
		return [...state.messages, {
			id: "__typing__",
			role: "typing",
			text: "",
			errorText: null,
			isSystemNote: false,
			spec: null
		}];
	};
	return (() => {
		const __nsh_hv30 = element("view");
		bindProp(__nsh_hv30, "style", () => root());
		insert(__nsh_hv30, component(list, {
			get each() {
				return rows();
			},
			keyExtractor: (item) => item.id,
			style: {
				flex: 1,
				width: "100%"
			},
			contentStyle: {
				paddingTop: 72,
				paddingHorizontal: 16,
				paddingBottom: 8,
				gap: 12
			},
			maintainVisibleContentPosition: {
				autoscrollToBottomThreshold: 80,
				animated: true
			},
			scrollbar: false,
			get children() {
				return (item) => component(ChatRow, {
					message: item,
					palette,
					actionBusy,
					actionNote
				});
			}
		}));
		return __nsh_hv30;
	})();
}
mount(() => component(ChatApp, {}));

//#endregion