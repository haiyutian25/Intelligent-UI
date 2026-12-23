import {
  type JSX,
  Image,
  mount,
  signal,
  Text,
  View,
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
  surface: string;
  surfaceVariant: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
};

const LIGHT: Palette = {
  surface: "#FFFFFF",
  surfaceVariant: "#F2F3F7",
  text: "#14151A",
  muted: "#7A7D8C",
  border: "#E7E8EE",
  primary: "#4F46E5",
  onPrimary: "#FFFFFF",
  primaryContainer: "#EEF0FF",
};

const DARK: Palette = {
  surface: "#171925",
  surfaceVariant: "#232635",
  text: "#ECEDF5",
  muted: "#8C90A6",
  border: "#262938",
  primary: "#A5B4FC",
  onPrimary: "#0D0E14",
  primaryContainer: "#262938",
};

const SPARKLES =
  '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>';

function icon(color: string, size: number): JSX.Element {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SPARKLES}</svg>`;
  return <Image src={`data:image/svg+xml,${encodeURIComponent(svg)}`} style={{ width: size, height: size }} />;
}

function readSpec(): Spec {
  const raw = (host.params as { spec?: Spec }).spec;
  if (raw && Array.isArray(raw.metrics) && Array.isArray(raw.chips)) {
    return raw;
  }
  return {
    title: "动态界面",
    subtitle: "由 NSH 在宿主聊天区域中渲染",
    badge: "NSH",
    metrics: [{ label: "状态", value: "就绪", hint: "host bridge" }],
    chips: ["TSX"],
    actionLabel: "查看详情",
  };
}

function DynamicCard(): JSX.Element {
  const spec = readSpec();
  const dark = signal(Boolean((host.params as { dark?: boolean }).dark));
  const busy = signal(false);
  const note = signal("由 Compose 宿主传入数据，NSH 只负责这块动态界面");

  host.on("theme", (payload) => {
    const next = (payload as { dark?: boolean } | null)?.dark;
    if (typeof next === "boolean") {
      dark.set(next);
    }
  });

  const p = (): Palette => (dark() ? DARK : LIGHT);

  const onAction = () => {
    if (busy()) {
      return;
    }
    busy.set(true);
    host
      .call("chat.action", { title: spec.title, action: spec.actionLabel })
      .then((result) => {
        const message = (result as { message?: string } | null)?.message;
        note.set(message ? String(message) : "宿主已收到操作");
      })
      .catch((error: unknown) => {
        note.set(`宿主调用失败：${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => busy.set(false));
  };

  // 样式必须在 JSX 中调用求值，确保读取 dark() 时被响应式系统追踪
  const card = (): ViewStyle => ({
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: p().surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  });

  return (
    <View style={card()}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 11,
            backgroundColor: p().primaryContainer,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon(p().primary, 18)}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 15, fontWeight: "600", color: p().text }}>{spec.title}</Text>
          <Text style={{ fontSize: 11, color: p().muted }}>{spec.subtitle}</Text>
        </View>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: p().primaryContainer,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "600", color: p().primary }}>{spec.badge}</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {spec.metrics.map((metric) => (
          <View
            style={{
              flex: 1,
              borderRadius: 12,
              backgroundColor: p().surfaceVariant,
              paddingHorizontal: 10,
              paddingVertical: 8,
              gap: 2,
            }}
          >
            <Text style={{ fontSize: 10, color: p().muted }}>{metric.label}</Text>
            <Text style={{ fontSize: 16, fontWeight: "700", color: p().text }}>{metric.value}</Text>
            <Text style={{ fontSize: 10, color: p().muted }}>{metric.hint}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {spec.chips.map((chip) => (
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: p().border,
              backgroundColor: p().surface,
            }}
          >
            <Text style={{ fontSize: 10, color: p().muted }}>{chip}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          role="button"
          accessibilityLabel={spec.actionLabel}
          onPress={onAction}
          activeStyle={{ opacity: 0.7 }}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: p().primary,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: p().onPrimary }}>
            {busy() ? "处理中…" : spec.actionLabel}
          </Text>
        </View>
        <Text style={{ flex: 1, fontSize: 10, color: p().muted }}>{note()}</Text>
      </View>
    </View>
  );
}

mount(() => <DynamicCard />);
