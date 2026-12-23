/// <reference path="./nsh-rt.d.ts" />
import {
  type JSX,
  List,
  mount,
  signal,
  type Signal,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from "nsh";
import { host } from "nsh";
import {
  append as rtAppend,
  bindProp as rtBindProp,
  component as rtComponent,
  cond as rtCond,
  element as rtElement,
  insert as rtInsert,
  prop as rtProp,
  text as rtText,
} from "nsh:rt";
import Sval from "./vendor/sval.js";
import { createDilRuntime } from "./dil-runtime.js";

type Palette = {
  background: string;
  surface: string;
  surfaceVariant: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  error: string;
};

type MarkdownSegment = { id: string; type: "markdown"; text: string; complete: boolean };
type JsonSegment = {
  id: string;
  type: "json";
  text: string;
  pretty: string | null;
  error: string | null;
  complete: boolean;
};
type CodeSegment = {
  id: string;
  type: "code";
  language: string;
  text: string;
  complete: boolean;
};
type NshSegment = {
  id: string;
  type: "nsh";
  source: string;
  program: string | null;
  error: string | null;
  complete: boolean;
};
type Segment = MarkdownSegment | JsonSegment | CodeSegment | NshSegment;
type MessageRole = "user" | "assistant" | "typing";
type Message = {
  id: string;
  role: MessageRole;
  text: string;
  errorText: string | null;
  isSystemNote: boolean;
  segments: Segment[];
};
type ChatState = { messages: Message[]; busy: boolean; dark: boolean; palette: Palette };

const LIGHT: Palette = {
  background: "#F7F9FE",
  surface: "#FFFFFF",
  surfaceVariant: "#F2F3F7",
  text: "#14151A",
  muted: "#7A7D8C",
  border: "#E7E8EE",
  primary: "#4F46E5",
  onPrimary: "#FFFFFF",
  primaryContainer: "#EEF0FF",
  error: "#B3261E",
};

const DARK: Palette = {
  background: "#0D0E14",
  surface: "#171925",
  surfaceVariant: "#232635",
  text: "#ECEDF5",
  muted: "#8C90A6",
  border: "#262938",
  primary: "#A5B4FC",
  onPrimary: "#0D0E14",
  primaryContainer: "#262938",
  error: "#F2B8B5",
};

const dilRuntime = createDilRuntime(
  {
    signal,
    computed: undefined,
    effect: undefined,
    batch: undefined,
    host,
    element: rtElement,
    prop: rtProp,
    bindProp: rtBindProp,
    append: rtAppend,
    insert: rtInsert,
    cond: rtCond,
    text: rtText,
    component: rtComponent,
  },
  Sval,
);

const dilProgramSignals = new Map<string, Signal<string>>();

function dilProgramSignal(id: string): Signal<string> {
  let sig = dilProgramSignals.get(id);
  if (!sig) {
    sig = signal("");
    dilProgramSignals.set(id, sig);
  }
  return sig;
}

function syncDilPrograms(messages: Message[], dark: boolean): void {
  dilRuntime.setTheme(dark);
  for (const message of messages) {
    for (const segment of message.segments) {
      if (segment.type !== "nsh") {
        continue;
      }
      const sig = dilProgramSignal(segment.id);
      const next = segment.program ?? "";
      if (sig() !== next) {
        sig.set(next);
      }
    }
  }
}

function DynamicBlock(props: { blockId: string }): any {
  const rawId: unknown = props.blockId;
  const blockId = String(typeof rawId === "function" ? (rawId as () => unknown)() : rawId);
  const root = rtElement("view");
  rtProp(root, "style", { width: "100%" });
  rtInsert(root, () => dilRuntime.renderProgram(blockId, dilProgramSignal(blockId)()));
  return root;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeSegment(raw: unknown, index: number): Segment | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = stringOr(raw.id, `seg-${index}`);
  const type = stringOr(raw.type, "markdown");
  const complete = raw.complete !== false;
  if (type === "json") {
    return {
      id,
      type: "json",
      text: stringOr(raw.text, ""),
      pretty: typeof raw.pretty === "string" ? raw.pretty : null,
      error: typeof raw.error === "string" ? raw.error : null,
      complete,
    };
  }
  if (type === "code") {
    return {
      id,
      type: "code",
      language: stringOr(raw.language, "text"),
      text: stringOr(raw.text, ""),
      complete,
    };
  }
  if (type === "nsh") {
    return {
      id,
      type: "nsh",
      source: stringOr(raw.source, ""),
      program: typeof raw.program === "string" && raw.program.length > 0 ? raw.program : null,
      error: typeof raw.error === "string" ? raw.error : null,
      complete,
    };
  }
  return {
    id,
    type: "markdown",
    text: stringOr(raw.text, ""),
    complete,
  };
}

function normalizeMessage(raw: unknown, index: number): Message | null {
  if (!isRecord(raw)) {
    return null;
  }
  const rawId = raw.id;
  const id = typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : `message-${index}`;
  const segments = (Array.isArray(raw.segments) ? raw.segments : [])
    .map((entry, segIndex) => normalizeSegment(entry, segIndex))
    .filter((segment): segment is Segment => segment !== null);
  return {
    id,
    role: raw.role === "user" ? "user" : "assistant",
    text: stringOr(raw.text, ""),
    errorText: typeof raw.errorText === "string" ? raw.errorText : null,
    isSystemNote: raw.isSystemNote === true,
    segments,
  };
}

function normalizePalette(raw: unknown, dark: boolean): Palette {
  const base = dark ? DARK : LIGHT;
  if (!isRecord(raw)) {
    return base;
  }
  const pick = (key: keyof Palette): string => stringOr(raw[key], base[key]);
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
    error: pick("error"),
  };
}

function normalizeChat(payload: unknown): ChatState {
  const raw = isRecord(payload) ? payload : {};
  const dark = raw.dark === true;
  const messages = (Array.isArray(raw.messages) ? raw.messages : [])
    .map((entry, index) => normalizeMessage(entry, index))
    .filter((message): message is Message => message !== null);
  return {
    messages,
    busy: raw.busy === true,
    dark,
    palette: normalizePalette(raw.palette, dark),
  };
}

type InlineToken = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  link?: boolean;
};

function tokenizeInline(raw: string): InlineToken[] {
  const tokens: InlineToken[] = [];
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
        tokens.push({ text: raw.slice(index + 1, end), code: true });
        index = end + 1;
        continue;
      }
    }
    if (raw.startsWith("**", index) || raw.startsWith("__", index)) {
      const marker = raw.slice(index, index + 2);
      const end = raw.indexOf(marker, index + 2);
      if (end > index + 2) {
        flush();
        tokens.push({ text: raw.slice(index + 2, end), bold: true });
        index = end + 2;
        continue;
      }
    }
    if (raw.startsWith("~~", index)) {
      const end = raw.indexOf("~~", index + 2);
      if (end > index + 2) {
        flush();
        tokens.push({ text: raw.slice(index + 2, end), strike: true });
        index = end + 2;
        continue;
      }
    }
    if (ch === "*" || ch === "_") {
      const end = raw.indexOf(ch, index + 1);
      if (end > index + 1) {
        flush();
        tokens.push({ text: raw.slice(index + 1, end), italic: true });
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
          tokens.push({ text: raw.slice(index + 1, close), link: true });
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

function InlineText(props: { text: string; p: Palette; base?: TextStyle }): JSX.Element {
  const tokens = tokenizeInline(props.text);
  const base: TextStyle = {
    fontSize: 15,
    lineHeight: 23,
    color: props.p.text,
    ...(props.base ?? {}),
  };
  if (
    tokens.length === 1 &&
    !tokens[0].bold &&
    !tokens[0].italic &&
    !tokens[0].code &&
    !tokens[0].strike &&
    !tokens[0].link
  ) {
    return <Text style={base}>{tokens[0].text}</Text>;
  }
  return (
    <Text style={base}>
      {tokens.map((token) => {
        if (token.code) {
          return (
            <Text
              style={{
                fontFamily: "monospace",
                fontSize: 13,
                color: props.p.primary,
                backgroundColor: props.p.surfaceVariant,
              }}
            >
              {token.text}
            </Text>
          );
        }
        if (token.bold) {
          return <Text style={{ fontWeight: "700" }}>{token.text}</Text>;
        }
        if (token.italic) {
          return <Text style={{ fontStyle: "italic" }}>{token.text}</Text>;
        }
        if (token.strike) {
          return <Text style={{ textDecorationLine: "line-through" }}>{token.text}</Text>;
        }
        if (token.link) {
          return (
            <Text style={{ color: props.p.primary, textDecorationLine: "underline" }}>
              {token.text}
            </Text>
          );
        }
        return <Text>{token.text}</Text>;
      })}
    </Text>
  );
}

type CodeBlockProps = {
  language: () => string;
  text: () => string;
  p: () => Palette;
  header?: string;
  status?: () => string | null;
  error?: () => boolean;
};

function CodeBlock(props: CodeBlockProps): JSX.Element {
  const p = props.p;
  const isError = (): boolean => (props.error ? props.error() : false);
  const headerText = (): string => props.header ?? props.language();
  const statusText = (): string | null => (props.status ? props.status() : null);
  const boxStyle = (): ViewStyle => ({
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: isError() ? p().error : p().border,
    backgroundColor: p().surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  });
  const headerStyle = (): TextStyle => ({
    flex: 1,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    color: p().muted,
  });
  const statusStyle = (): TextStyle => ({
    fontSize: 10,
    color: isError() ? p().error : p().muted,
  });
  const bodyStyle = (): TextStyle => ({
    fontFamily: "monospace",
    fontSize: 12,
    lineHeight: 18,
    color: isError() ? p().error : p().text,
    userSelect: "text",
  });
  return (
    <View style={boxStyle()}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={headerStyle()}>{headerText()}</Text>
        <If when={statusText()}>
          {(value) => <Text style={statusStyle()}>{value() ?? ""}</Text>}
        </If>
      </View>
      <Text style={bodyStyle()}>{props.text()}</Text>
    </View>
  );
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) {
    return false;
  }
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|")) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split("|").map((cell) => cell.trim());
}

function isBlockStarter(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return true;
  }
  if (/^#{1,6}\s+/.test(trimmed) || /^\s*>\s?/.test(line)) {
    return true;
  }
  if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
    return true;
  }
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
    return true;
  }
  if (/^\s{0,3}(```+|~~~+)/.test(line)) {
    return true;
  }
  if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
    return true;
  }
  return false;
}

function renderMarkdown(md: string, p: Palette): JSX.Element {
  const lines = md.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const blocks: JSX.Element[] = [];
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
      const codeLines: string[] = [];
      index++;
      while (index < lines.length && !lines[index].trim().startsWith(marker)) {
        codeLines.push(lines[index]);
        index++;
      }
      if (index < lines.length) {
        index++;
      }
      const code = codeLines.join("\n");
      blocks.push(
        <View style={{ width: "100%" }}>
          <CodeBlock
            language={() => language}
            header={language.toUpperCase()}
            text={() => code}
            p={() => p}
          />
        </View>,
      );
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const size = level === 1 ? 24 : level === 2 ? 21 : level === 3 ? 18 : level === 4 ? 16 : 15;
      blocks.push(
        <InlineText
          text={heading[2]}
          p={p}
          base={{ fontSize: size, lineHeight: Math.round(size * 1.35), fontWeight: "700", color: p.text }}
        />,
      );
      index++;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<View style={{ width: "100%", height: 1, backgroundColor: p.border, marginVertical: 4 }} />);
      index++;
      continue;
    }

    if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const headerCells = splitTableRow(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].trim().length > 0 && lines[index].includes("|")) {
        rows.push(splitTableRow(lines[index]));
        index++;
      }
      const columnCount = Math.max(1, headerCells.length);
      blocks.push(
        <View
          style={{
            width: "100%",
            borderRadius: 10,
            borderWidth: 1,
            borderColor: p.border,
            backgroundColor: p.surface,
            overflow: "hidden",
          }}
        >
          <View style={{ flexDirection: "row", backgroundColor: p.surfaceVariant }}>
            {headerCells.map((cell) => (
              <View style={{ flex: 1, paddingHorizontal: 8, paddingVertical: 8 }}>
                <InlineText text={cell} p={p} base={{ fontSize: 12, lineHeight: 18, fontWeight: "700", color: p.text }} />
              </View>
            ))}
          </View>
          {rows.map((row) => (
            <View
              style={{
                flexDirection: "row",
                borderTopWidth: 1,
                borderTopColor: p.border,
                backgroundColor: p.surface,
              }}
            >
              {Array.from({ length: columnCount }).map((_, cellIndex) => (
                <View style={{ flex: 1, paddingHorizontal: 8, paddingVertical: 7 }}>
                  <InlineText
                    text={row[cellIndex] ?? ""}
                    p={p}
                    base={{ fontSize: 12, lineHeight: 18, color: p.text }}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>,
      );
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
        index++;
      }
      blocks.push(
        <View
          style={{ width: "100%", flexDirection: "row", gap: 10, alignItems: "stretch" }}
        >
          <View style={{ width: 3, borderRadius: 2, backgroundColor: p.primary }} />
          <View style={{ flex: 1 }}>
            <InlineText text={quoteLines.join("\n")} p={p} base={{ color: p.muted, fontSize: 14, lineHeight: 22 }} />
          </View>
        </View>,
      );
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const items: { indent: number; marker: string; text: string }[] = [];
      const itemPattern = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
      while (index < lines.length) {
        const match = itemPattern.exec(lines[index]);
        if (!match) {
          break;
        }
        const indentText = match[1].replace(/\t/g, "  ");
        items.push({
          indent: Math.floor(indentText.length / 2),
          marker: /^\d/.test(match[2]) ? match[2].replace(/[.)]$/, ".") : "•",
          text: match[3],
        });
        index++;
      }
      blocks.push(
        <View style={{ width: "100%", gap: 4 }}>
          {items.map((item) => (
            <View
              style={{
                flexDirection: "row",
                gap: 8,
                alignItems: "flex-start",
                paddingLeft: Math.min(item.indent, 4) * 16,
              }}
            >
              <Text
                style={{
                  minWidth: 16,
                  fontSize: 14,
                  lineHeight: 23,
                  color: p.muted,
                  fontWeight: /^\d/.test(item.marker) ? "600" : "400",
                }}
              >
                {item.marker}
              </Text>
              <View style={{ flex: 1 }}>
                <InlineText text={item.text} p={p} />
              </View>
            </View>
          ))}
        </View>,
      );
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index++;
    while (index < lines.length && lines[index].trim().length > 0 && !isBlockStarter(lines, index)) {
      paragraph.push(lines[index].trim());
      index++;
    }
    blocks.push(
      <View style={{ width: "100%" }}>
        <InlineText text={paragraph.join("\n")} p={p} />
      </View>,
    );
  }

  return <View style={{ width: "100%", gap: 8 }}>{blocks}</View>;
}

function MarkdownBlock(props: { md: () => string; p: () => Palette }): JSX.Element {
  return (
    <View style={{ width: "100%" }}>
      {renderMarkdown(props.md(), props.p())}
    </View>
  );
}

function JsonBlock(props: { segment: () => JsonSegment; p: () => Palette }): JSX.Element {
  const segment = props.segment;
  const p = props.p;
  const text = (): string => {
    const seg = segment();
    return seg.error ? seg.text : seg.pretty ?? seg.text;
  };
  const status = (): string => {
    const seg = segment();
    return seg.error ? "格式错误" : seg.complete ? "有效 JSON" : "解析中…";
  };
  const errorStyle = (): TextStyle => ({ fontSize: 11, color: p().error });
  return (
    <View style={{ width: "100%", gap: 6 }}>
      <CodeBlock
        language={() => "json"}
        header="JSON"
        status={status}
        error={() => segment().error !== null}
        text={text}
        p={p}
      />
      <If when={segment().error !== null}>
        {(value) => <Text style={errorStyle()}>{value() ?? ""}</Text>}
      </If>
    </View>
  );
}

function NshBlock(props: {
  segment: () => NshSegment;
  p: () => Palette;
}): JSX.Element {
  const segment = props.segment;
  const p = props.p;
  const hasProgram = (): boolean => segment().program !== null;
  const hasError = (): boolean => segment().program === null && segment().error !== null;
  const isPlaceholder = (): boolean => segment().program === null && segment().error === null;
  const errorText = (): string => segment().error ?? "";
  const placeholderText = (): string => (segment().complete ? "动态界面为空" : "正在编译动态界面…");
  const errorBoxStyle = (): ViewStyle => ({
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p().error,
    backgroundColor: p().surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  });
  const errorTitleStyle = (): TextStyle => ({ fontSize: 13, fontWeight: "700", color: p().error });
  const errorBodyStyle = (): TextStyle => ({
    fontSize: 12,
    lineHeight: 18,
    color: p().error,
    userSelect: "text",
  });
  const placeholderBoxStyle = (): ViewStyle => ({
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p().border,
    backgroundColor: p().surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
  });
  const placeholderStyle = (): TextStyle => ({ fontSize: 12, color: p().muted });
  const blockCardStyle = (): ViewStyle => ({
    width: "100%",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: p().border,
    backgroundColor: p().surface,
    overflow: "hidden",
  });
  return (
    <View style={{ width: "100%" }}>
      <If when={hasProgram()}>
        <View style={blockCardStyle()}>
          <DynamicBlock blockId={segment().id} />
        </View>
      </If>
      <If when={hasError()}>
        <View style={errorBoxStyle()}>
          <Text style={errorTitleStyle()}>动态界面编译失败</Text>
          <Text style={errorBodyStyle()}>{errorText()}</Text>
        </View>
      </If>
      <If when={isPlaceholder()}>
        <View style={placeholderBoxStyle()}>
          <Text style={placeholderStyle()}>{placeholderText()}</Text>
        </View>
      </If>
    </View>
  );
}

type SegmentRowProps = {
  segment: () => Segment;
  palette: () => Palette;
};

function SegmentRow(props: SegmentRowProps): JSX.Element {
  const segment = props.segment;
  const palette = props.palette;
  const markdownText = (): string => {
    const seg = segment();
    return seg.type === "markdown" ? seg.text : "";
  };
  const codeLanguage = (): string => {
    const seg = segment();
    return seg.type === "code" ? seg.language : "text";
  };
  const codeText = (): string => {
    const seg = segment();
    return seg.type === "code" ? seg.text : "";
  };
  return (
    <View style={{ width: "100%" }}>
      <If when={segment().type === "markdown"}>
        <MarkdownBlock md={markdownText} p={palette} />
      </If>
      <If when={segment().type === "json"}>
        <JsonBlock segment={() => segment() as JsonSegment} p={palette} />
      </If>
      <If when={segment().type === "code"}>
        <CodeBlock language={codeLanguage} text={codeText} p={palette} />
      </If>
      <If when={segment().type === "nsh"}>
        <NshBlock segment={() => segment() as NshSegment} p={palette} />
      </If>
    </View>
  );
}

type ChatRowProps = {
  message: () => Message;
  palette: () => Palette;
  dark: () => boolean;
};

function ChatRow(props: ChatRowProps): JSX.Element {
  const m = props.message;
  const p = props.palette;
  const d = props.dark;
  const errorText = (): string => m().errorText ?? "";
  const fallbackText = (): string => m().text;
  const hasErrorText = (): boolean => m().errorText !== null;
  const hasSegments = (): boolean => m().segments.length > 0;
  const hasFallback = (): boolean => m().segments.length === 0 && m().text.length > 0;
  const userWrap = (): ViewStyle => ({ width: "100%", alignItems: "flex-end" });
  const userBubble = (): ViewStyle => ({
    maxWidth: 300,
    borderRadius: 16,
    backgroundColor: p().primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
  });
  const userTextStyle = (): TextStyle => ({ fontSize: 15, lineHeight: 22, color: p().onPrimary });
  const assistantWrap = (): ViewStyle => ({ width: "100%", paddingHorizontal: 2, gap: 10 });
  const typingWrap = (): ViewStyle => ({
    width: "100%",
    paddingHorizontal: 2,
    paddingVertical: 4,
  });
  const typingText = (): TextStyle => ({ fontSize: 14, lineHeight: 20, color: p().muted });
  const errorStyle = (): TextStyle => ({ fontSize: 14, lineHeight: 20, color: p().error });

  return (
    <View style={{ width: "100%" }}>
      <If when={m().role === "typing"}>
        <View style={typingWrap()}>
          <Text style={typingText()}>模型正在回复…</Text>
        </View>
      </If>

      <If when={m().role === "user"}>
        <View style={userWrap()}>
          <View style={userBubble()}>
            <Text style={userTextStyle()}>{m().text}</Text>
          </View>
        </View>
      </If>

      <If when={m().role === "assistant"}>
        <View style={assistantWrap()}>
          <If when={hasErrorText()}>
            <Text style={errorStyle()}>{errorText()}</Text>
          </If>
          <If when={hasSegments()}>
            <Each of={m().segments} key={(segment) => segment.id}>
              {(segment) => <SegmentRow segment={segment} palette={p} />}
            </Each>
          </If>
          <If when={hasFallback()}>
            <MarkdownBlock md={fallbackText} p={p} />
          </If>
        </View>
      </If>
    </View>
  );
}

function ChatApp(): JSX.Element {
  const initial = normalizeChat(host.params);
  syncDilPrograms(initial.messages, initial.dark);
  const chat = signal<ChatState>(initial);
  const paletteSignal = signal<Palette>(initial.palette);
  const darkSignal = signal<boolean>(initial.dark);

  host.on("chat", (payload) => {
    if (!isRecord(payload)) {
      return;
    }
    const next = normalizeChat(payload);
    syncDilPrograms(next.messages, next.dark);
    const previous = chat();
    const nextPaletteJson = JSON.stringify(next.palette);
    const previousPaletteJson = JSON.stringify(previous.palette);
    if (nextPaletteJson !== previousPaletteJson || next.dark !== previous.dark) {
      paletteSignal.set(next.palette);
      darkSignal.set(next.dark);
    }
    chat.set(next);
  });

  const palette = (): Palette => paletteSignal();
  const dark = (): boolean => darkSignal();
  const root = (): ViewStyle => ({
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: palette().background,
  });
  const rows = (): Message[] => {
    const state = chat();
    const last = state.messages[state.messages.length - 1];
    const typing =
      state.busy && (!last || last.role !== "assistant" || last.text.length === 0);
    if (!typing) {
      return state.messages;
    }
    return [
      ...state.messages,
      {
        id: "__typing__",
        role: "typing",
        text: "",
        errorText: null,
        isSystemNote: false,
        segments: [],
      },
    ];
  };

  return (
    <View style={root()}>
      <List
        each={rows()}
        keyExtractor={(item) => item.id}
        style={{ flex: 1, width: "100%" }}
        contentStyle={{ paddingTop: 72, paddingHorizontal: 10, paddingBottom: 8, gap: 12 }}
        maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 80, animated: true }}
        scrollbar={false}
      >
        {(item) => <ChatRow message={item} palette={palette} dark={dark} />}
      </List>
    </View>
  );
}

mount(() => <ChatApp />);
