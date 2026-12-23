import {
  type JSX,
  Image,
  List,
  mount,
  signal,
  Text,
  View,
  type Signal,
  type TextStyle,
  type ViewStyle,
} from "nsh";
import { host } from "nsh";

type Metric = { label: string; value: string; hint: string };
type Spec = {
  title: string;
  subtitle: string;
  badge: string;
  metrics: Metric[];
  chips: string[];
  actionLabel: string;
};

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

type MessageRole = "user" | "assistant" | "typing";

type Message = {
  id: string;
  role: MessageRole;
  text: string;
  errorText: string | null;
  isSystemNote: boolean;
  spec: Spec | null;
};

type ChatState = {
  messages: Message[];
  busy: boolean;
  dark: boolean;
  palette: Palette;
};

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

const SPARKLES =
  '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>';

function icon(color: string, size: number): JSX.Element {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SPARKLES}</svg>`;
  return <Image src={`data:image/svg+xml,${encodeURIComponent(svg)}`} style={{ width: size, height: size }} />;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeSpec(raw: unknown): Spec | null {
  if (!isRecord(raw)) {
    return null;
  }
  const metrics: Metric[] = (Array.isArray(raw.metrics) ? raw.metrics : [])
    .filter(isRecord)
    .map((metric) => ({
      label: stringOr(metric.label, ""),
      value: stringOr(metric.value, ""),
      hint: stringOr(metric.hint, ""),
    }));
  const chips = (Array.isArray(raw.chips) ? raw.chips : []).filter(
    (chip): chip is string => typeof chip === "string",
  );
  return {
    title: stringOr(raw.title, "动态界面"),
    subtitle: stringOr(raw.subtitle, ""),
    badge: stringOr(raw.badge, "NSH"),
    metrics,
    chips,
    actionLabel: stringOr(raw.actionLabel, "查看详情"),
  };
}

function normalizeMessage(raw: unknown, index: number): Message | null {
  if (!isRecord(raw)) {
    return null;
  }
  const rawId = raw.id;
  const id =
    typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : `message-${index}`;
  return {
    id,
    role: raw.role === "user" ? "user" : "assistant",
    text: stringOr(raw.text, ""),
    errorText: typeof raw.errorText === "string" ? raw.errorText : null,
    isSystemNote: raw.isSystemNote === true,
    spec: normalizeSpec(raw.spec),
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

type SpecCardProps = {
  spec: () => Spec;
  messageId: () => string;
  palette: () => Palette;
  actionBusy: Signal<Record<string, boolean>>;
  actionNote: Signal<Record<string, string>>;
};

function SpecCard(props: SpecCardProps): JSX.Element {
  const s = props.spec;
  const p = props.palette;
  const id = (): string => props.messageId();
  const busy = (): boolean => Boolean(props.actionBusy()[id()]);
  const note = (): string =>
    props.actionNote()[id()] ?? "聊天区域由 NSH 渲染，操作经 host 通道回传宿主";

  const onAction = () => {
    const messageId = id();
    if (props.actionBusy()[messageId]) {
      return;
    }
    const spec = s();
    props.actionBusy.update((previous) => ({ ...previous, [messageId]: true }));
    host
      .call("chat.action", { title: spec.title, action: spec.actionLabel })
      .then((result) => {
        const message = (result as { message?: string } | null)?.message;
        props.actionNote.update((previous) => ({
          ...previous,
          [messageId]: message ? String(message) : "宿主已收到操作",
        }));
      })
      .catch((error: unknown) => {
        props.actionNote.update((previous) => ({
          ...previous,
          [messageId]: `宿主调用失败：${error instanceof Error ? error.message : String(error)}`,
        }));
      })
      .finally(() => {
        props.actionBusy.update((previous) => ({ ...previous, [messageId]: false }));
      });
  };

  // 样式必须在 JSX 中调用求值，确保读取 p() 时被响应式系统追踪
  const card = (): ViewStyle => ({
    width: "100%",
    height: 232,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: p().surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  });
  const iconWrap = (): ViewStyle => ({
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: p().primaryContainer,
    alignItems: "center",
    justifyContent: "center",
  });
  const titleStyle = (): TextStyle => ({ fontSize: 15, fontWeight: "600", color: p().text });
  const subtitleStyle = (): TextStyle => ({ fontSize: 11, color: p().muted });
  const badgeWrap = (): ViewStyle => ({
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: p().primaryContainer,
  });
  const badgeStyle = (): TextStyle => ({ fontSize: 10, fontWeight: "600", color: p().primary });
  const metricBox = (): ViewStyle => ({
    flex: 1,
    borderRadius: 12,
    backgroundColor: p().surfaceVariant,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  });
  const metricLabel = (): TextStyle => ({ fontSize: 10, color: p().muted });
  const metricValue = (): TextStyle => ({ fontSize: 16, fontWeight: "700", color: p().text });
  const metricHint = (): TextStyle => ({ fontSize: 10, color: p().muted });
  const chipWrap = (): ViewStyle => ({
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: p().border,
    backgroundColor: p().surface,
  });
  const chipText = (): TextStyle => ({ fontSize: 10, color: p().muted });
  const actionButton = (): ViewStyle => ({
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: p().primary,
  });
  const actionText = (): TextStyle => ({
    fontSize: 12,
    fontWeight: "600",
    color: p().onPrimary,
  });
  const noteStyle = (): TextStyle => ({ flex: 1, fontSize: 10, color: p().muted });

  return (
    <View style={card()}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={iconWrap()}>{icon(p().primary, 18)}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={titleStyle()}>{s().title}</Text>
          <Text style={subtitleStyle()}>{s().subtitle}</Text>
        </View>
        <View style={badgeWrap()}>
          <Text style={badgeStyle()}>{s().badge}</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {s().metrics.map((metric) => (
          <View style={metricBox()}>
            <Text style={metricLabel()}>{metric.label}</Text>
            <Text style={metricValue()}>{metric.value}</Text>
            <Text style={metricHint()}>{metric.hint}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {s().chips.map((chip) => (
          <View style={chipWrap()}>
            <Text style={chipText()}>{chip}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          role="button"
          accessibilityLabel={s().actionLabel}
          onPress={onAction}
          activeStyle={{ opacity: 0.7 }}
          style={actionButton()}
        >
          <Text style={actionText()}>{busy() ? "处理中…" : s().actionLabel}</Text>
        </View>
        <Text style={noteStyle()}>{note()}</Text>
      </View>
    </View>
  );
}

type ChatRowProps = {
  message: () => Message;
  palette: () => Palette;
  actionBusy: Signal<Record<string, boolean>>;
  actionNote: Signal<Record<string, string>>;
};

function ChatRow(props: ChatRowProps): JSX.Element {
  const m = props.message;
  const p = props.palette;

  const body = (): string => {
    const message = m();
    return message.errorText ?? message.text;
  };
  const userText = (): string => m().text;
  const bodyStyle = (): TextStyle => {
    const message = m();
    const palette = p();
    return {
      fontSize: 14,
      lineHeight: 20,
      color: message.errorText ? palette.error : palette.text,
    };
  };
  const userWrap = (): ViewStyle => ({ width: "100%", alignItems: "flex-end" });
  const userBubble = (): ViewStyle => ({
    maxWidth: 300,
    borderRadius: 16,
    backgroundColor: p().primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
  });
  const userTextStyle = (): TextStyle => ({ fontSize: 15, color: p().onPrimary });
  const assistantWrap = (): ViewStyle => ({ width: "100%", paddingHorizontal: 2, gap: 8 });
  const typingWrap = (): ViewStyle => ({
    width: "100%",
    paddingHorizontal: 2,
    paddingVertical: 4,
  });
  const typingText = (): TextStyle => ({ fontSize: 14, lineHeight: 20, color: p().muted });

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
            <Text style={userTextStyle()}>{userText()}</Text>
          </View>
        </View>
      </If>

      <If when={m().role === "assistant"}>
        <View style={assistantWrap()}>
          <If when={body().length > 0}>
            <Text style={bodyStyle()}>{body()}</Text>
          </If>
          <If when={m().spec}>
            {(spec) => (
              <SpecCard
                spec={spec}
                messageId={() => m().id}
                palette={p}
                actionBusy={props.actionBusy}
                actionNote={props.actionNote}
              />
            )}
          </If>
        </View>
      </If>
    </View>
  );
}

function ChatApp(): JSX.Element {
  const chat = signal<ChatState>(normalizeChat(host.params));
  const actionBusy = signal<Record<string, boolean>>({});
  const actionNote = signal<Record<string, string>>({});

  host.on("chat", (payload) => {
    if (isRecord(payload)) {
      chat.set(normalizeChat(payload));
    }
  });

  const palette = (): Palette => chat().palette;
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
        spec: null,
      },
    ];
  };

  return (
    <View style={root()}>
      <List
        each={rows()}
        keyExtractor={(item) => item.id}
        style={{ flex: 1, width: "100%" }}
        contentStyle={{ paddingTop: 72, paddingHorizontal: 16, paddingBottom: 8, gap: 12 }}
        maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 80, animated: true }}
        scrollbar={false}
      >
        {(item) => (
          <ChatRow
            message={item}
            palette={palette}
            actionBusy={actionBusy}
            actionNote={actionNote}
          />
        )}
      </List>
    </View>
  );
}

mount(() => <ChatApp />);
