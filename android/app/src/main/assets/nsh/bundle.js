import * as rt from "nsh:rt";
import { append, bindProp, component, cond, each, element, insert, list, prop, setup, text } from "nsh:rt";
import { host, mount, nativeComponent, signal } from "nsh";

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
const DynamicUIHost = nativeComponent("intelligent-ui", { props: [
	"blockId",
	"js",
	"complete",
	"paletteJson",
	"dark"
] });
function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function stringOr(value, fallback) {
	return typeof value === "string" ? value : fallback;
}
function normalizeSegment(raw, index) {
	if (!isRecord(raw)) return null;
	const id = stringOr(raw.id, `seg-${index}`);
	const type = stringOr(raw.type, "markdown");
	const complete = raw.complete !== false;
	if (type === "json") return {
		id,
		type: "json",
		text: stringOr(raw.text, ""),
		pretty: typeof raw.pretty === "string" ? raw.pretty : null,
		error: typeof raw.error === "string" ? raw.error : null,
		complete
	};
	if (type === "code") return {
		id,
		type: "code",
		language: stringOr(raw.language, "text"),
		text: stringOr(raw.text, ""),
		complete
	};
	if (type === "nsh") return {
		id,
		type: "nsh",
		source: stringOr(raw.source, ""),
		js: typeof raw.js === "string" && raw.js.length > 0 ? raw.js : null,
		error: typeof raw.error === "string" ? raw.error : null,
		complete
	};
	return {
		id,
		type: "markdown",
		text: stringOr(raw.text, ""),
		complete
	};
}
function normalizeMessage(raw, index) {
	if (!isRecord(raw)) return null;
	const rawId = raw.id;
	const id = typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : `message-${index}`;
	const segments = (Array.isArray(raw.segments) ? raw.segments : []).map((entry, segIndex) => normalizeSegment(entry, segIndex)).filter((segment) => segment !== null);
	return {
		id,
		role: raw.role === "user" ? "user" : "assistant",
		text: stringOr(raw.text, ""),
		errorText: typeof raw.errorText === "string" ? raw.errorText : null,
		isSystemNote: raw.isSystemNote === true,
		segments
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
function tokenizeInline(raw) {
	const tokens = [];
	let buffer = "";
	let index = 0;
	const flush = () => {
		if (buffer.length > 0) {
			tokens.push({ text: buffer });
			buffer = "";
		}
	};
	while (index < raw.length) {
		const ch = raw[index];
		if (ch === "`") {
			const end = raw.indexOf("`", index + 1);
			if (end > index + 1) {
				flush();
				tokens.push({
					text: raw.slice(index + 1, end),
					code: true
				});
				index = end + 1;
				continue;
			}
		}
		if (raw.startsWith("**", index) || raw.startsWith("__", index)) {
			const marker = raw.slice(index, index + 2);
			const end = raw.indexOf(marker, index + 2);
			if (end > index + 2) {
				flush();
				tokens.push({
					text: raw.slice(index + 2, end),
					bold: true
				});
				index = end + 2;
				continue;
			}
		}
		if (raw.startsWith("~~", index)) {
			const end = raw.indexOf("~~", index + 2);
			if (end > index + 2) {
				flush();
				tokens.push({
					text: raw.slice(index + 2, end),
					strike: true
				});
				index = end + 2;
				continue;
			}
		}
		if (ch === "*" || ch === "_") {
			const end = raw.indexOf(ch, index + 1);
			if (end > index + 1) {
				flush();
				tokens.push({
					text: raw.slice(index + 1, end),
					italic: true
				});
				index = end + 1;
				continue;
			}
		}
		if (ch === "[") {
			const close = raw.indexOf("](", index + 1);
			if (close > index + 1) {
				const end = raw.indexOf(")", close + 2);
				if (end > close + 2) {
					flush();
					tokens.push({
						text: raw.slice(index + 1, close),
						link: true
					});
					index = end + 1;
					continue;
				}
			}
		}
		buffer += ch;
		index++;
	}
	flush();
	return tokens;
}
function InlineText(props) {
	const tokens = tokenizeInline(props.text);
	const base = {
		fontSize: 15,
		lineHeight: 23,
		color: props.p.text,
		...props.base ?? {}
	};
	if (tokens.length === 1 && !tokens[0].bold && !tokens[0].italic && !tokens[0].code && !tokens[0].strike && !tokens[0].link) return (() => {
		const __nsh_hv0 = element("text");
		prop(__nsh_hv0, "style", base);
		insert(__nsh_hv0, () => tokens[0].text);
		return __nsh_hv0;
	})();
	return (() => {
		const __nsh_hv1 = element("text");
		prop(__nsh_hv1, "style", base);
		insert(__nsh_hv1, () => tokens.map((token) => {
			if (token.code) return (() => {
				const __nsh_hv2 = element("text");
				bindProp(__nsh_hv2, "style", () => ({
					fontFamily: "monospace",
					fontSize: 13,
					color: props.p.primary,
					backgroundColor: props.p.surfaceVariant
				}));
				insert(__nsh_hv2, () => token.text);
				return __nsh_hv2;
			})();
			if (token.bold) return (() => {
				const __nsh_hv3 = element("text");
				prop(__nsh_hv3, "style", { fontWeight: "700" });
				insert(__nsh_hv3, () => token.text);
				return __nsh_hv3;
			})();
			if (token.italic) return (() => {
				const __nsh_hv4 = element("text");
				prop(__nsh_hv4, "style", { fontStyle: "italic" });
				insert(__nsh_hv4, () => token.text);
				return __nsh_hv4;
			})();
			if (token.strike) return (() => {
				const __nsh_hv5 = element("text");
				prop(__nsh_hv5, "style", { textDecorationLine: "line-through" });
				insert(__nsh_hv5, () => token.text);
				return __nsh_hv5;
			})();
			if (token.link) return (() => {
				const __nsh_hv6 = element("text");
				bindProp(__nsh_hv6, "style", () => ({
					color: props.p.primary,
					textDecorationLine: "underline"
				}));
				insert(__nsh_hv6, () => token.text);
				return __nsh_hv6;
			})();
			return (() => {
				const __nsh_hv7 = element("text");
				insert(__nsh_hv7, () => token.text);
				return __nsh_hv7;
			})();
		}));
		return __nsh_hv1;
	})();
}
function CodeBlock(props) {
	const p = props.p;
	const isError = () => props.error ? props.error() : false;
	const headerText = () => props.header ?? props.language();
	const statusText = () => props.status ? props.status() : null;
	const boxStyle = () => ({
		width: "100%",
		borderRadius: 12,
		borderWidth: 1,
		borderColor: isError() ? p().error : p().border,
		backgroundColor: p().surface,
		paddingHorizontal: 12,
		paddingVertical: 10,
		gap: 8
	});
	const headerStyle = () => ({
		flex: 1,
		fontSize: 11,
		fontWeight: "700",
		letterSpacing: .6,
		color: p().muted
	});
	const statusStyle = () => ({
		fontSize: 10,
		color: isError() ? p().error : p().muted
	});
	const bodyStyle = () => ({
		fontFamily: "monospace",
		fontSize: 12,
		lineHeight: 18,
		color: isError() ? p().error : p().text,
		userSelect: "text"
	});
	return (() => {
		const __nsh_hv8 = element("view");
		bindProp(__nsh_hv8, "style", () => boxStyle());
		const __nsh_hv9 = element("view");
		prop(__nsh_hv9, "style", {
			flexDirection: "row",
			alignItems: "center",
			gap: 8
		});
		const __nsh_hv10 = element("text");
		bindProp(__nsh_hv10, "style", () => headerStyle());
		insert(__nsh_hv10, () => headerText());
		append(__nsh_hv9, __nsh_hv10);
		insert(__nsh_hv9, ((__nsh_hw) => cond(__nsh_hw, () => {
			let __nsh_hl;
			return ((value) => (() => {
				const __nsh_hv11 = element("text");
				bindProp(__nsh_hv11, "style", () => statusStyle());
				insert(__nsh_hv11, () => value() ?? "");
				return __nsh_hv11;
			})())(() => {
				const __nsh_hx = __nsh_hw();
				return __nsh_hx ? __nsh_hl = __nsh_hx : __nsh_hl;
			});
		}))(() => statusText()));
		const __nsh_hv12 = element("text");
		bindProp(__nsh_hv12, "style", () => bodyStyle());
		insert(__nsh_hv12, () => props.text());
		append(__nsh_hv8, __nsh_hv9);
		append(__nsh_hv8, __nsh_hv12);
		return __nsh_hv8;
	})();
}
function isTableSeparator(line) {
	const trimmed = line.trim();
	if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
	return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed);
}
function splitTableRow(line) {
	let trimmed = line.trim();
	if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
	if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
	return trimmed.split("|").map((cell) => cell.trim());
}
function isBlockStarter(lines, index) {
	const line = lines[index] ?? "";
	const trimmed = line.trim();
	if (trimmed.length === 0) return true;
	if (/^#{1,6}\s+/.test(trimmed) || /^\s*>\s?/.test(line)) return true;
	if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) return true;
	if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return true;
	if (/^\s{0,3}(```+|~~~+)/.test(line)) return true;
	if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) return true;
	return false;
}
function renderMarkdown(md, p) {
	const lines = md.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
	const blocks = [];
	let index = 0;
	while (index < lines.length) {
		const line = lines[index];
		const trimmed = line.trim();
		if (trimmed.length === 0) {
			index++;
			continue;
		}
		const fence = /^\s{0,3}(```+|~~~+)\s*([^\s`]*)\s*$/.exec(line);
		if (fence) {
			const marker = fence[1];
			const language = fence[2] || "text";
			const codeLines = [];
			index++;
			while (index < lines.length && !lines[index].trim().startsWith(marker)) {
				codeLines.push(lines[index]);
				index++;
			}
			if (index < lines.length) index++;
			const code = codeLines.join("\n");
			blocks.push((() => {
				const __nsh_hv13 = element("view");
				prop(__nsh_hv13, "style", { width: "100%" });
				insert(__nsh_hv13, component(CodeBlock, {
					language: () => language,
					get header() {
						return language.toUpperCase();
					},
					text: () => code,
					p: () => p
				}));
				return __nsh_hv13;
			})());
			continue;
		}
		const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
		if (heading) {
			const level = heading[1].length;
			const size = level === 1 ? 24 : level === 2 ? 21 : level === 3 ? 18 : level === 4 ? 16 : 15;
			blocks.push(component(InlineText, {
				get text() {
					return heading[2];
				},
				p,
				get base() {
					return {
						fontSize: size,
						lineHeight: Math.round(size * 1.35),
						fontWeight: "700",
						color: p.text
					};
				}
			}));
			index++;
			continue;
		}
		if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
			blocks.push((() => {
				const __nsh_hv14 = element("view");
				bindProp(__nsh_hv14, "style", () => ({
					width: "100%",
					height: 1,
					backgroundColor: p.border,
					marginVertical: 4
				}));
				return __nsh_hv14;
			})());
			index++;
			continue;
		}
		if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
			const headerCells = splitTableRow(line);
			const rows = [];
			index += 2;
			while (index < lines.length && lines[index].trim().length > 0 && lines[index].includes("|")) {
				rows.push(splitTableRow(lines[index]));
				index++;
			}
			const columnCount = Math.max(1, headerCells.length);
			blocks.push((() => {
				const __nsh_hv15 = element("view");
				bindProp(__nsh_hv15, "style", () => ({
					width: "100%",
					borderRadius: 10,
					borderWidth: 1,
					borderColor: p.border,
					backgroundColor: p.surface,
					overflow: "hidden"
				}));
				const __nsh_hv16 = element("view");
				bindProp(__nsh_hv16, "style", () => ({
					flexDirection: "row",
					backgroundColor: p.surfaceVariant
				}));
				insert(__nsh_hv16, () => headerCells.map((cell) => (() => {
					const __nsh_hv17 = element("view");
					prop(__nsh_hv17, "style", {
						flex: 1,
						paddingHorizontal: 8,
						paddingVertical: 8
					});
					insert(__nsh_hv17, component(InlineText, {
						text: cell,
						p,
						get base() {
							return {
								fontSize: 12,
								lineHeight: 18,
								fontWeight: "700",
								color: p.text
							};
						}
					}));
					return __nsh_hv17;
				})()));
				append(__nsh_hv15, __nsh_hv16);
				insert(__nsh_hv15, () => rows.map((row) => (() => {
					const __nsh_hv18 = element("view");
					bindProp(__nsh_hv18, "style", () => ({
						flexDirection: "row",
						borderTopWidth: 1,
						borderTopColor: p.border,
						backgroundColor: p.surface
					}));
					insert(__nsh_hv18, () => Array.from({ length: columnCount }).map((_, cellIndex) => (() => {
						const __nsh_hv19 = element("view");
						prop(__nsh_hv19, "style", {
							flex: 1,
							paddingHorizontal: 8,
							paddingVertical: 7
						});
						insert(__nsh_hv19, component(InlineText, {
							get text() {
								return row[cellIndex] ?? "";
							},
							p,
							get base() {
								return {
									fontSize: 12,
									lineHeight: 18,
									color: p.text
								};
							}
						}));
						return __nsh_hv19;
					})()));
					return __nsh_hv18;
				})()));
				return __nsh_hv15;
			})());
			continue;
		}
		if (/^\s*>\s?/.test(line)) {
			const quoteLines = [];
			while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
				quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
				index++;
			}
			blocks.push((() => {
				const __nsh_hv20 = element("view");
				prop(__nsh_hv20, "style", {
					width: "100%",
					flexDirection: "row",
					gap: 10,
					alignItems: "stretch"
				});
				const __nsh_hv21 = element("view");
				bindProp(__nsh_hv21, "style", () => ({
					width: 3,
					borderRadius: 2,
					backgroundColor: p.primary
				}));
				const __nsh_hv22 = element("view");
				prop(__nsh_hv22, "style", { flex: 1 });
				insert(__nsh_hv22, component(InlineText, {
					get text() {
						return quoteLines.join("\n");
					},
					p,
					get base() {
						return {
							color: p.muted,
							fontSize: 14,
							lineHeight: 22
						};
					}
				}));
				append(__nsh_hv20, __nsh_hv21);
				append(__nsh_hv20, __nsh_hv22);
				return __nsh_hv20;
			})());
			continue;
		}
		if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
			const items = [];
			const itemPattern = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
			while (index < lines.length) {
				const match = itemPattern.exec(lines[index]);
				if (!match) break;
				const indentText = match[1].replace(/\t/g, "  ");
				items.push({
					indent: Math.floor(indentText.length / 2),
					marker: /^\d/.test(match[2]) ? match[2].replace(/[.)]$/, ".") : "•",
					text: match[3]
				});
				index++;
			}
			blocks.push((() => {
				const __nsh_hv23 = element("view");
				prop(__nsh_hv23, "style", {
					width: "100%",
					gap: 4
				});
				insert(__nsh_hv23, () => items.map((item) => (() => {
					const __nsh_hv24 = element("view");
					bindProp(__nsh_hv24, "style", () => ({
						flexDirection: "row",
						gap: 8,
						alignItems: "flex-start",
						paddingLeft: Math.min(item.indent, 4) * 16
					}));
					const __nsh_hv25 = element("text");
					bindProp(__nsh_hv25, "style", () => ({
						minWidth: 16,
						fontSize: 14,
						lineHeight: 23,
						color: p.muted,
						fontWeight: /^\d/.test(item.marker) ? "600" : "400"
					}));
					insert(__nsh_hv25, () => item.marker);
					const __nsh_hv26 = element("view");
					prop(__nsh_hv26, "style", { flex: 1 });
					insert(__nsh_hv26, component(InlineText, {
						get text() {
							return item.text;
						},
						p
					}));
					append(__nsh_hv24, __nsh_hv25);
					append(__nsh_hv24, __nsh_hv26);
					return __nsh_hv24;
				})()));
				return __nsh_hv23;
			})());
			continue;
		}
		const paragraph = [line.trim()];
		index++;
		while (index < lines.length && lines[index].trim().length > 0 && !isBlockStarter(lines, index)) {
			paragraph.push(lines[index].trim());
			index++;
		}
		blocks.push((() => {
			const __nsh_hv27 = element("view");
			prop(__nsh_hv27, "style", { width: "100%" });
			insert(__nsh_hv27, component(InlineText, {
				get text() {
					return paragraph.join("\n");
				},
				p
			}));
			return __nsh_hv27;
		})());
	}
	return (() => {
		const __nsh_hv28 = element("view");
		prop(__nsh_hv28, "style", {
			width: "100%",
			gap: 8
		});
		insert(__nsh_hv28, blocks);
		return __nsh_hv28;
	})();
}
function MarkdownBlock(props) {
	return (() => {
		const __nsh_hv29 = element("view");
		prop(__nsh_hv29, "style", { width: "100%" });
		insert(__nsh_hv29, () => renderMarkdown(props.md(), props.p()));
		return __nsh_hv29;
	})();
}
function JsonBlock(props) {
	const segment = props.segment;
	const p = props.p;
	const text = () => {
		const seg = segment();
		return seg.error ? seg.text : seg.pretty ?? seg.text;
	};
	const status = () => {
		const seg = segment();
		return seg.error ? "格式错误" : seg.complete ? "有效 JSON" : "解析中…";
	};
	const errorStyle = () => ({
		fontSize: 11,
		color: p().error
	});
	return (() => {
		const __nsh_hv30 = element("view");
		prop(__nsh_hv30, "style", {
			width: "100%",
			gap: 6
		});
		insert(__nsh_hv30, [component(CodeBlock, {
			language: () => "json",
			header: "JSON",
			status,
			error: () => segment().error !== null,
			text,
			p
		}), ((__nsh_hw) => cond(__nsh_hw, () => {
			let __nsh_hl;
			return ((value) => (() => {
				const __nsh_hv31 = element("text");
				bindProp(__nsh_hv31, "style", () => errorStyle());
				insert(__nsh_hv31, () => value() ?? "");
				return __nsh_hv31;
			})())(() => {
				const __nsh_hx = __nsh_hw();
				return __nsh_hx ? __nsh_hl = __nsh_hx : __nsh_hl;
			});
		}))(() => segment().error !== null)]);
		return __nsh_hv30;
	})();
}
function NshBlock(props) {
	const segment = props.segment;
	const p = props.p;
	const paletteJson = props.paletteJson;
	const dark = props.dark;
	const hasJs = () => segment().js !== null;
	const hasError = () => segment().js === null && segment().error !== null;
	const isPlaceholder = () => segment().js === null && segment().error === null;
	const errorText = () => segment().error ?? "";
	const placeholderText = () => segment().complete ? "动态界面为空" : "正在编译动态界面…";
	const errorBoxStyle = () => ({
		width: "100%",
		borderRadius: 12,
		borderWidth: 1,
		borderColor: p().error,
		backgroundColor: p().surface,
		paddingHorizontal: 14,
		paddingVertical: 12,
		gap: 6
	});
	const errorTitleStyle = () => ({
		fontSize: 13,
		fontWeight: "700",
		color: p().error
	});
	const errorBodyStyle = () => ({
		fontSize: 12,
		lineHeight: 18,
		color: p().error,
		userSelect: "text"
	});
	const placeholderBoxStyle = () => ({
		width: "100%",
		borderRadius: 12,
		borderWidth: 1,
		borderColor: p().border,
		backgroundColor: p().surface,
		paddingHorizontal: 14,
		paddingVertical: 14
	});
	const placeholderStyle = () => ({
		fontSize: 12,
		color: p().muted
	});
	return (() => {
		const __nsh_hv32 = element("view");
		prop(__nsh_hv32, "style", { width: "100%" });
		insert(__nsh_hv32, [
			cond(() => hasJs(), () => component(DynamicUIHost, {
				get blockId() {
					return segment().id;
				},
				get js() {
					return segment().js ?? "";
				},
				get complete() {
					return segment().complete;
				},
				get paletteJson() {
					return paletteJson();
				},
				get dark() {
					return dark();
				},
				style: { width: "100%" }
			})),
			cond(() => hasError(), () => (() => {
				const __nsh_hv33 = element("view");
				bindProp(__nsh_hv33, "style", () => errorBoxStyle());
				const __nsh_hv34 = element("text");
				bindProp(__nsh_hv34, "style", () => errorTitleStyle());
				const __nsh_hv35 = text("动态界面编译失败");
				append(__nsh_hv34, __nsh_hv35);
				const __nsh_hv36 = element("text");
				bindProp(__nsh_hv36, "style", () => errorBodyStyle());
				insert(__nsh_hv36, () => errorText());
				append(__nsh_hv33, __nsh_hv34);
				append(__nsh_hv33, __nsh_hv36);
				return __nsh_hv33;
			})()),
			cond(() => isPlaceholder(), () => (() => {
				const __nsh_hv37 = element("view");
				bindProp(__nsh_hv37, "style", () => placeholderBoxStyle());
				const __nsh_hv38 = element("text");
				bindProp(__nsh_hv38, "style", () => placeholderStyle());
				insert(__nsh_hv38, () => placeholderText());
				append(__nsh_hv37, __nsh_hv38);
				return __nsh_hv37;
			})())
		]);
		return __nsh_hv32;
	})();
}
function SegmentRow(props) {
	const segment = props.segment;
	const palette = props.palette;
	const dark = props.dark;
	const markdownText = () => {
		const seg = segment();
		return seg.type === "markdown" ? seg.text : "";
	};
	const codeLanguage = () => {
		const seg = segment();
		return seg.type === "code" ? seg.language : "text";
	};
	const codeText = () => {
		const seg = segment();
		return seg.type === "code" ? seg.text : "";
	};
	const paletteJson = () => JSON.stringify(palette());
	return (() => {
		const __nsh_hv39 = element("view");
		prop(__nsh_hv39, "style", { width: "100%" });
		insert(__nsh_hv39, [
			cond(() => segment().type === "markdown", () => component(MarkdownBlock, {
				md: markdownText,
				p: palette
			})),
			cond(() => segment().type === "json", () => component(JsonBlock, {
				segment: () => segment(),
				p: palette
			})),
			cond(() => segment().type === "code", () => component(CodeBlock, {
				language: codeLanguage,
				text: codeText,
				p: palette
			})),
			cond(() => segment().type === "nsh", () => component(NshBlock, {
				segment: () => segment(),
				paletteJson,
				dark,
				p: palette
			}))
		]);
		return __nsh_hv39;
	})();
}
function ChatRow(props) {
	const m = props.message;
	const p = props.palette;
	const d = props.dark;
	const errorText = () => m().errorText ?? "";
	const fallbackText = () => m().text;
	const hasErrorText = () => m().errorText !== null;
	const hasSegments = () => m().segments.length > 0;
	const hasFallback = () => m().segments.length === 0 && m().text.length > 0;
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
		lineHeight: 22,
		color: p().onPrimary
	});
	const assistantWrap = () => ({
		width: "100%",
		paddingHorizontal: 2,
		gap: 10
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
	const errorStyle = () => ({
		fontSize: 14,
		lineHeight: 20,
		color: p().error
	});
	return (() => {
		const __nsh_hv40 = element("view");
		prop(__nsh_hv40, "style", { width: "100%" });
		insert(__nsh_hv40, [
			cond(() => m().role === "typing", () => (() => {
				const __nsh_hv41 = element("view");
				bindProp(__nsh_hv41, "style", () => typingWrap());
				const __nsh_hv42 = element("text");
				bindProp(__nsh_hv42, "style", () => typingText());
				const __nsh_hv43 = text("模型正在回复…");
				append(__nsh_hv42, __nsh_hv43);
				append(__nsh_hv41, __nsh_hv42);
				return __nsh_hv41;
			})()),
			cond(() => m().role === "user", () => (() => {
				const __nsh_hv44 = element("view");
				bindProp(__nsh_hv44, "style", () => userWrap());
				const __nsh_hv45 = element("view");
				bindProp(__nsh_hv45, "style", () => userBubble());
				const __nsh_hv46 = element("text");
				bindProp(__nsh_hv46, "style", () => userTextStyle());
				insert(__nsh_hv46, () => m().text);
				append(__nsh_hv45, __nsh_hv46);
				append(__nsh_hv44, __nsh_hv45);
				return __nsh_hv44;
			})()),
			cond(() => m().role === "assistant", () => (() => {
				const __nsh_hv47 = element("view");
				bindProp(__nsh_hv47, "style", () => assistantWrap());
				insert(__nsh_hv47, [
					cond(() => hasErrorText(), () => (() => {
						const __nsh_hv48 = element("text");
						bindProp(__nsh_hv48, "style", () => errorStyle());
						insert(__nsh_hv48, () => errorText());
						return __nsh_hv48;
					})()),
					cond(() => hasSegments(), () => each(() => m().segments, (segment) => component(SegmentRow, {
						segment,
						palette: p,
						dark: d
					}), (segment) => segment.id)),
					cond(() => hasFallback(), () => component(MarkdownBlock, {
						md: fallbackText,
						p
					}))
				]);
				return __nsh_hv47;
			})())
		]);
		return __nsh_hv40;
	})();
}
function ChatApp() {
	const initial = normalizeChat(host.params);
	const chat = signal(initial);
	const paletteSignal = signal(initial.palette);
	const darkSignal = signal(initial.dark);
	host.on("chat", (payload) => {
		if (!isRecord(payload)) return;
		const next = normalizeChat(payload);
		const previous = chat();
		if (JSON.stringify(next.palette) !== JSON.stringify(previous.palette) || next.dark !== previous.dark) {
			paletteSignal.set(next.palette);
			darkSignal.set(next.dark);
		}
		chat.set(next);
	});
	const palette = () => paletteSignal();
	const dark = () => darkSignal();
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
			segments: []
		}];
	};
	return (() => {
		const __nsh_hv49 = element("view");
		bindProp(__nsh_hv49, "style", () => root());
		insert(__nsh_hv49, component(list, {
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
					dark
				});
			}
		}));
		return __nsh_hv49;
	})();
}
mount(() => component(ChatApp, {}));

//#endregion