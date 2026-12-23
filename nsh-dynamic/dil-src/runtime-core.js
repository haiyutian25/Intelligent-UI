/* 本地 ChatGPT Intelligent UI (DIL) → NSH 运行时核心
 *
 * - 将还原的 51 个「通用交互与基础展示」组件（__dil.jsx + DIL hooks + GenUI）适配到 NSH 原生节点；
 * - 使用 NSH 低层原语 element/prop/bindProp/append/insert/text 构建视图，复用 NSH 响应式样式与原生布局；
 * - DIL 设计令牌（间距单位 4dp、圆角、字号、语义色）来自 APK 内 dil_core / dil_text / dil_widgets 的定义；
 * - GenUI 调用经 host.call("ui.action", ...) 回传 Android 宿主。
 */

const __dilTheme = signal({ dark: Boolean((host.params || {}).dark) });
function __dilSetTheme(dark) {
  __dilTheme.set({ dark: dark === true });
}

function __dilDark() {
  return __dilTheme().dark === true;
}

function __dilPalette() {
  return __dilDark() ? __DIL_DARK_PALETTE : __DIL_LIGHT_PALETTE;
}

const __DIL_TEXT_ALIASES = {
  default: "color-text-prose",
  prose: "color-text-prose",
  primary: "color-text-primary",
  emphasis: "color-text-emphasis",
  secondary: "color-text-secondary",
  tertiary: "color-text-tertiary",
  info: "color-text-info",
  discovery: "color-text-discovery",
  caution: "color-text-caution",
  success: "color-text-success",
  warning: "color-text-warning",
  danger: "color-text-danger",
  blue: "blue-500",
  gray: "gray-700",
  green: "green-700",
  orange: "orange-700",
  pink: "pink-600",
  purple: "purple-700",
  red: "red-700",
  yellow: "yellow-700",
};

const __DIL_BG_ALIASES = {
  surface: "color-surface",
  "surface-inverted": "color-text-prose",
  "surface-secondary": "color-surface-secondary",
  "surface-tertiary": "color-surface-tertiary",
  "surface-soft": "color-surface-soft",
  "surface-elevated": "color-surface-elevated",
  "surface-elevated-secondary": "color-surface-elevated-secondary",
  info: "color-background-info-surface",
  warning: "color-background-warning-surface",
  caution: "color-background-caution-surface",
  success: "color-background-success-surface",
  danger: "color-background-danger-surface",
  discovery: "color-background-discovery-surface",
  "info-solid": "color-background-info-solid",
  "warning-solid": "color-background-warning-solid",
  "caution-solid": "color-background-caution-solid",
  "success-solid": "color-background-success-solid",
  "danger-solid": "color-background-danger-solid",
  "discovery-solid": "color-background-discovery-solid",
  border: "color-border",
  "border-subtle": "color-border-subtle",
  "border-strong": "color-border-strong",
  blue: "blue-a50",
  gray: "gray-100",
  green: "green-a50",
  orange: "orange-a50",
  pink: "pink-a50",
  purple: "purple-a50",
  red: "red-a50",
  yellow: "yellow-a50",
};

const __DIL_BORDER_ALIASES = {
  default: "color-border",
  subtle: "color-border-subtle",
  strong: "color-border-strong",
  info: "color-border-info-surface",
  warning: "color-border-warning-surface",
  caution: "color-border-caution-surface",
  success: "color-border-success-surface",
  danger: "color-border-danger-surface",
  discovery: "color-border-discovery-surface",
  blue: "blue-a100",
  gray: "gray-200",
  green: "green-a100",
  orange: "orange-a100",
  pink: "pink-a100",
  purple: "purple-a100",
  red: "red-a100",
  yellow: "yellow-a100",
};

const __DIL_CSS_NAMED = {
  white: "#FFFFFF",
  black: "#000000",
  transparent: "transparent",
  none: "transparent",
  clear: "transparent",
};

function __dilColor(value, kind) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "object" && value !== null) {
    const picked = __dilDark() ? value.dark : value.light;
    if (picked !== undefined && picked !== null) return __dilColor(picked, kind);
    if (value.token !== undefined) return __dilColor(value.token, kind);
    return undefined;
  }
  if (typeof value !== "string") return undefined;
  let token = value.trim();
  if (!token) return undefined;
  if (token.indexOf("var(--") === 0 && token.charAt(token.length - 1) === ")") {
    token = token.slice(6, -1);
  }
  const palette = __dilPalette();
  const aliases = kind === "text" ? __DIL_TEXT_ALIASES : kind === "border" ? __DIL_BORDER_ALIASES : __DIL_BG_ALIASES;
  if (aliases[token] !== undefined) token = aliases[token];
  if (palette[token] !== undefined) return palette[token];
  if (__DIL_CSS_NAMED[token] !== undefined) return __DIL_CSS_NAMED[token];
  if (
    token.charAt(0) === "#" ||
    token.indexOf("rgb(") === 0 ||
    token.indexOf("rgba(") === 0 ||
    token.indexOf("hsl(") === 0 ||
    token.indexOf("hsla(") === 0 ||
    token.indexOf("color(") === 0
  ) {
    return token;
  }
  // 通过颜色前缀/名称兜底查找 DIL 原始色板
  const familyMatch = token.match(/^([a-z]+)(?:-[a-z0-9]+)?$/);
  if (familyMatch) {
    const candidates = [
      token,
      familyMatch[1] + "-500",
      familyMatch[1] + "-100",
      familyMatch[1] + "-700",
      familyMatch[1] + "-a50",
    ];
    for (const candidate of candidates) {
      if (palette[candidate] !== undefined) return palette[candidate];
    }
  }
  if (kind === "text") return palette["color-text-prose"];
  if (kind === "border") return palette["color-border"];
  return palette["color-surface-secondary"];
}

function __dilNum(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function __dilSpacing(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number") return value * 4;
  if (typeof value === "string") {
    const text = value.trim();
    if (/^-?\d+(?:\.\d+)?px$/.test(text)) return parseFloat(text);
    if (/^-?\d+(?:\.\d+)?$/.test(text)) return parseFloat(text) * 4;
    return text;
  }
  return undefined;
}

function __dilSize(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const text = value.trim();
    if (/^-?\d+(?:\.\d+)?px$/.test(text)) return parseFloat(text);
    return text;
  }
  return undefined;
}

const __DIL_RADIUS = {
  none: 0,
  "2xs": 2,
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  "2xl": 20,
  "3xl": 24,
  "4xl": 28,
  full: 999,
};

function __dilRadius(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    if (__DIL_RADIUS[value] !== undefined) return __DIL_RADIUS[value];
    if (/^-?\d+(?:\.\d+)?px$/.test(value.trim())) return parseFloat(value);
    return value;
  }
  return undefined;
}

function __dilAlign(value) {
  if (value === undefined || value === null) return undefined;
  if (value === "start") return "flex-start";
  if (value === "end") return "flex-end";
  return value;
}

function __dilJustify(value) {
  if (value === undefined || value === null) return undefined;
  if (value === "start") return "flex-start";
  if (value === "end") return "flex-end";
  if (value === "between") return "space-between";
  if (value === "around") return "space-around";
  if (value === "evenly") return "space-evenly";
  return value;
}

function __dilWrap(value) {
  if (value === undefined || value === null) return undefined;
  if (value === true) return "wrap";
  if (value === "no-wrap" || value === "nowrap") return "nowrap";
  return value;
}

function __dilApplyPadding(style, value) {
  if (value === undefined || value === null) return;
  if (typeof value === "number" || typeof value === "string") {
    const padding = __dilSpacing(value);
    if (padding !== undefined) style.padding = padding;
    return;
  }
  if (typeof value === "object") {
    const x = __dilSpacing(value.x !== undefined ? value.x : value.horizontal);
    const y = __dilSpacing(value.y !== undefined ? value.y : value.vertical);
    const top = __dilSpacing(value.top);
    const right = __dilSpacing(value.right);
    const bottom = __dilSpacing(value.bottom);
    const left = __dilSpacing(value.left);
    if (top !== undefined || y !== undefined) style.paddingTop = top !== undefined ? top : y;
    if (bottom !== undefined || y !== undefined) style.paddingBottom = bottom !== undefined ? bottom : y;
    if (left !== undefined || x !== undefined) style.paddingLeft = left !== undefined ? left : x;
    if (right !== undefined || x !== undefined) style.paddingRight = right !== undefined ? right : x;
  }
}

const __DIL_TEXT_SIZE = {
  "3xs": { fontSize: 9, lineHeight: 12 },
  "2xs": { fontSize: 9, lineHeight: 12 },
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  md: { fontSize: 16, lineHeight: 26 },
  lg: { fontSize: 18, lineHeight: 29 },
  xl: { fontSize: 18, lineHeight: 28 },
};

const __DIL_TITLE_SIZE = {
  xs: { fontSize: 16, lineHeight: 24 },
  sm: { fontSize: 16, lineHeight: 26 },
  md: { fontSize: 18, lineHeight: 28 },
  lg: { fontSize: 20, lineHeight: 28 },
  xl: { fontSize: 24, lineHeight: 32 },
  "2xl": { fontSize: 36, lineHeight: 40 },
  "3xl": { fontSize: 48, lineHeight: 48 },
  "4xl": { fontSize: 60, lineHeight: 60 },
  "5xl": { fontSize: 72, lineHeight: 72 },
};

const __DIL_CAPTION_SIZE = {
  sm: { fontSize: 10, lineHeight: 13 },
  md: { fontSize: 12, lineHeight: 16 },
  lg: { fontSize: 14, lineHeight: 18 },
};

const __DIL_WEIGHT = {
  light: "300",
  normal: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  heavy: "800",
};

function __dilTextStyle(tag, props) {
  const style = {};
  let size = props.size;
  let metrics;
  if (tag === "title") {
    metrics = __DIL_TITLE_SIZE[size || "md"] || __DIL_TITLE_SIZE.md;
    style.fontWeight = "600";
  } else if (tag === "caption") {
    metrics = __DIL_CAPTION_SIZE[size || "md"] || __DIL_CAPTION_SIZE.md;
  } else if (tag === "code") {
    metrics = { fontSize: 13, lineHeight: 18 };
  } else if (tag === "bold") {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
    style.fontWeight = "600";
  } else if (tag === "italic") {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
    style.fontStyle = "italic";
  } else if (tag === "strikethrough") {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
    style.textDecorationLine = "line-through";
  } else if (tag === "underline") {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
    style.textDecorationLine = "underline";
  } else if (tag === "link") {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
    style.textDecorationLine = "underline";
  } else if (tag === "label") {
    metrics = __DIL_TEXT_SIZE[size || "sm"] || __DIL_TEXT_SIZE.sm;
  } else {
    metrics = __DIL_TEXT_SIZE[size || "md"] || __DIL_TEXT_SIZE.md;
  }
  style.fontSize = metrics.fontSize;
  style.lineHeight = props.lineHeight !== undefined ? __dilSize(props.lineHeight) || metrics.lineHeight : metrics.lineHeight;
  if (props.weight !== undefined) style.fontWeight = __DIL_WEIGHT[props.weight] || String(props.weight);
  if (props.strong === true) style.fontWeight = "600";
  if (props.it === true || props.italic === true) style.fontStyle = "italic";
  if (props.underline === true) style.textDecorationLine = "underline";
  const color =
    props.color === "inherit"
      ? undefined
      : __dilColor(props.color, "text") ||
        (tag === "link" ? __dilColor("info", "text") : __dilPalette()["color-text-prose"]);
  if (color !== undefined) style.color = color;
  if (props.textAlign !== undefined) {
    const align = props.textAlign;
    style.textAlign = align === "start" ? "left" : align === "end" ? "right" : align;
  }
  if (props.maxLines !== undefined && props.maxLines !== null) style.numberOfLines = props.maxLines;
  if (props.truncate === true && style.numberOfLines === undefined) style.numberOfLines = 1;
  if (props.tabularNums === true) style.fontVariant = "tabular-nums";
  if (props.inline === true) style.alignSelf = "flex-start";
  if (props.width !== undefined) style.width = __dilSize(props.width);
  return style;
}

const __DIL_TEXT_TAGS = {
  text: 1,
  title: 1,
  caption: 1,
  label: 1,
  code: 1,
  bold: 1,
  italic: 1,
  underline: 1,
  strikethrough: 1,
  link: 1,
  "text-only-markdown": 1,
  excerpt: 1,
};

function __dilIsTextTag(tag) {
  return __DIL_TEXT_TAGS[tag] === 1;
}

function __dilIsRichChild(value) {
  if (value === undefined || value === null || typeof value === "boolean") return false;
  if (typeof value === "string" || typeof value === "number") return false;
  if (Array.isArray(value)) return value.some(__dilIsRichChild);
  if (value.__dilVNode) {
    if (value.__kind === "component") return true;
    if (value.__kind === "fragment") return __dilIsRichChild(value.children);
    if (value.__kind === "element") {
      return !__dilIsTextTag(value.tag) && value.tag !== "badge" && value.tag !== "citation-pill";
    }
  }
  return false;
}

function __dilTextOf(value) {
  if (value === undefined || value === null || typeof value === "boolean") return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    let out = "";
    for (const item of value) out += __dilTextOf(item);
    return out;
  }
  if (value.__dilVNode) {
    if (value.__kind === "fragment") return __dilTextOf(value.children);
    if (value.__kind === "element") {
      if (value.tag === "divider" || value.tag === "spacer") return "";
      if (value.tag === "icon") return __dilIconGlyph((value.props || {}).name);
      return __dilTextOf((value.props || {}).children);
    }
  }
  return "";
}

const __DIL_ICON_GLYPHS = {
  share: "⤴",
  copy: "⧉",
  check: "✓",
  "check-circle": "✓",
  close: "✕",
  x: "✕",
  "chevron-right": "›",
  "chevron-left": "‹",
  "chevron-up": "⌃",
  "chevron-down": "⌄",
  "arrow-up-right": "↗",
  "arrow-right": "→",
  "arrow-left": "←",
  "arrow-down": "↓",
  plus: "+",
  minus: "−",
  trash: "🗑",
  "thumbs-up": "👍",
  "thumbs-down": "👎",
  star: "★",
  "star-filled": "★",
  search: "🔍",
  globe: "🌐",
  link: "🔗",
  external: "↗",
  info: "ⓘ",
  warning: "⚠",
  error: "ⓘ",
  play: "▶",
  pause: "⏸",
  stop: "■",
  mic: "🎤",
  image: "🖼",
  calendar: "📅",
  clock: "🕒",
  lock: "🔒",
  "more-horizontal": "⋯",
  dots: "⋯",
  menu: "☰",
  "refresh": "↻",
  edit: "✎",
  download: "⤓",
  upload: "⤒",
  send: "➤",
  spinner: "◌",
  sparkle: "✦",
  compass: "🧭",
  brain: "🧠",
  workflow: "🔀",
  layout: "🧱",
  type: "🔤",
  "mouse-pointer-click": "🖱",
  "chart-no-axes-combined": "📊",
  map: "🗺",
  database: "🗄",
  plug: "🔌",
  cloud: "☁",
  "arrow-down": "↓",
  "arrow-up": "↑",
  "arrow-right": "→",
  "arrow-left": "←",
  smartphone: "📱",
  mobile: "📱",
  monitor: "🖥",
  desktop: "🖥",
  web: "🌐",
  browser: "🌐",
  server: "🖥",
  code: "💻",
  terminal: "💻",
  settings: "⚙",
  user: "👤",
  users: "👥",
  file: "📄",
  folder: "📁",
  message: "💬",
  chart: "📊",
  "bar-chart": "📊",
  bolt: "⚡",
  zap: "⚡",
  layers: "🗂",
  box: "📦",
  blocks: "🧱",
  api: "🔌",
  network: "🌐",
  shield: "🛡",
  key: "🔑",
  mail: "✉",
  bell: "🔔",
  home: "🏠",
  camera: "📷",
  mic: "🎤",
};

function __dilIconGlyph(name) {
  if (!name) return "";
  if (__DIL_ICON_GLYPHS[name]) return __DIL_ICON_GLYPHS[name];
  const normalized = String(name).toLowerCase();
  if (__DIL_ICON_GLYPHS[normalized]) return __DIL_ICON_GLYPHS[normalized];
  return "";
}

const __DIL_ICON_SIZE = {
  "3xs": 10,
  "2xs": 12,
  xs: 12,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  "2xl": 32,
};

function __dilApplyBoxStyle(style, tag, props, defaults) {
  const d = defaults || {};
  const direction =
    tag === "row"
      ? "row"
      : tag === "col"
        ? "column"
        : props.direction === "row"
          ? "row"
          : props.direction === "inline"
            ? "row"
            : "column";
  style.flexDirection = direction;
  if (props.wrap !== undefined) {
    const wrap = __dilWrap(props.wrap);
    if (wrap !== undefined) style.flexWrap = wrap;
  }
  let gap = props.gap !== undefined ? props.gap : d.gap;
  if (gap === undefined && props.disableAutoSpacing !== true && (tag === "box" || tag === "col" || tag === "row")) {
    gap = 2;
  }
  if (gap !== undefined) {
    const resolvedGap = __dilSpacing(gap);
    if (resolvedGap !== undefined) style.gap = resolvedGap;
  }
  if (props.columnGap !== undefined) style.columnGap = __dilSpacing(props.columnGap);
  if (props.rowGap !== undefined) style.rowGap = __dilSpacing(props.rowGap);
  const align = __dilAlign(props.align);
  if (align !== undefined) style.alignItems = align;
  else if (d.align !== undefined) style.alignItems = d.align;
  const justify = __dilJustify(props.justify);
  if (justify !== undefined) style.justifyContent = justify;
  else if (d.justify !== undefined) style.justifyContent = justify;
  const padding = props.padding !== undefined ? props.padding : d.padding;
  if (padding !== undefined) __dilApplyPadding(style, padding);
  if (props.margin !== undefined) __dilApplyPadding(style, props.margin);
  if (props.radius !== undefined) {
    const radius = __dilRadius(props.radius);
    if (radius !== undefined) style.borderRadius = radius;
  } else if (d.radius !== undefined) {
    style.borderRadius = d.radius;
  }
  const background = props.background !== undefined ? props.background : d.background;
  if (background !== undefined) style.backgroundColor = __dilColor(background, "background");
  const border = props.border !== undefined ? props.border : d.border;
  if (border === true) {
    style.borderWidth = 1;
    style.borderColor = __dilColor(props.borderColor || d.borderColor || "default", "border");
  } else if (typeof border === "number") {
    style.borderWidth = border;
    style.borderColor = __dilColor(props.borderColor || d.borderColor || "default", "border");
  } else if (border && typeof border === "object") {
    const width = border.width !== undefined ? border.width : 1;
    style.borderWidth = __dilSize(width);
    style.borderColor = __dilColor(border.color || props.borderColor || d.borderColor || "default", "border");
  } else if (props.borderColor !== undefined) {
    style.borderColor = __dilColor(props.borderColor, "border");
    if (props.borderWidth === undefined) style.borderWidth = 1;
  }
  if (props.borderWidth !== undefined) style.borderWidth = __dilSize(props.borderWidth);
  if (props.width !== undefined) style.width = __dilSize(props.width);
  else if (d.width !== undefined) style.width = d.width;
  if (props.height !== undefined) style.height = __dilSize(props.height);
  else if (d.height !== undefined) style.height = d.height;
  if (props.minWidth !== undefined) style.minWidth = __dilSize(props.minWidth);
  if (props.minHeight !== undefined) style.minHeight = __dilSize(props.minHeight);
  if (props.maxWidth !== undefined) style.maxWidth = __dilSize(props.maxWidth);
  if (props.maxHeight !== undefined) style.maxHeight = __dilSize(props.maxHeight);
  if (props.flex !== undefined) {
    const flex = props.flex;
    style.flex = flex === "none" ? 0 : flex === "auto" ? 1 : flex;
  }
  if (props.aspectRatio !== undefined) style.aspectRatio = props.aspectRatio;
  if (props.clip === true) style.overflow = "hidden";
  if (props.opacity !== undefined) style.opacity = props.opacity;
  if (props.shadow) {
    // NSH 视图不直接支持 boxShadow 字符串；用细边框近似提升层次
    style.elevation = 1;
  }
  if (props.selfAlign !== undefined) style.alignSelf = props.selfAlign;
}

function __dilCreateView(tag, props, styleFn, defaults) {
  const node = element("view");
  bindProp(node, "style", function () {
    const style = {};
    __dilApplyBoxStyle(style, tag, props || {}, defaults);
    if (styleFn) styleFn(style);
    return style;
  });
  __dilApplyCommonNodeAttrs(node, props || {});
  return node;
}

function __dilApplyCommonNodeAttrs(node, props) {
  if (!props || typeof props !== "object") return;
  const role = props.role;
  if (role !== undefined && role !== null) {
    try {
      prop(node, "role", String(role));
    } catch (_error) {}
  }
  const label = props.accessibilityLabel !== undefined ? props.accessibilityLabel : props.ariaLabel !== undefined ? props.ariaLabel : props["aria-label"];
  if (label !== undefined && label !== null) {
    try {
      prop(node, "accessibilityLabel", String(label));
    } catch (_error) {}
  }
  if (props.ariaHidden === true || props["aria-hidden"] === true) {
    try {
      prop(node, "accessibilityHidden", true);
    } catch (_error) {}
  }
  if (typeof props.onPress === "function") {
    try {
      prop(node, "onPress", props.onPress);
      prop(node, "activeStyle", { opacity: 0.65 });
    } catch (_error) {}
  }
}

function __dilPlainText(value, color) {
  const node = element("text");
  bindProp(node, "style", function () {
    const style = { fontSize: 14, lineHeight: 20, color: color || __dilPalette()["color-text-prose"] };
    return style;
  });
  append(node, text(String(value === undefined || value === null ? "" : value)));
  return node;
}

function __dilAttachTextNode(node, children) {
  if (children === undefined || children === null || typeof children === "boolean") return;
  if (typeof children === "string" || typeof children === "number") {
    append(node, text(String(children)));
    return;
  }
  if (Array.isArray(children)) {
    for (const item of children) __dilAttachTextNode(node, item);
    return;
  }
  if (children.__dilVNode) {
    append(node, text(__dilTextOf(children)));
  }
}

function __dilRenderTextElement(tag, props, vnode) {
  if (__dilIsRichChild(props.children)) {
    const wrapper = element("view");
    bindProp(wrapper, "style", function () {
      const style = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 2 };
      const textStyle = __dilTextStyle(tag, props);
      if (textStyle.fontSize) style.minHeight = textStyle.lineHeight || textStyle.fontSize + 4;
      return style;
    });
    const textStyleForStrings = function () {
      return __dilTextStyle(tag, props);
    };
    __dilAttachMixedInto(wrapper, props.children, null, textStyleForStrings);
    return wrapper;
  }
  const node = element("text");
  bindProp(node, "style", function () {
    return __dilTextStyle(tag, props);
  });
  __dilApplyCommonNodeAttrs(node, props);
  if (tag === "link") {
    const onClick = function () {
      if (typeof props.onClick === "function") props.onClick();
      else if (props.href) __dilGenUI.openUrl(String(props.href));
    };
    try {
      prop(node, "onPress", onClick);
    } catch (_error) {}
  }
  __dilAttachTextNode(node, props.children);
  return node;
}

function __dilAttachMixedInto(parent, children, parentTag, stringStyleFn) {
  if (children === undefined || children === null || typeof children === "boolean") return;
  if (Array.isArray(children)) {
    for (const item of children) __dilAttachMixedInto(parent, item, parentTag, stringStyleFn);
    return;
  }
  if (typeof children === "string" || typeof children === "number") {
    const node = element("text");
    if (stringStyleFn) bindProp(node, "style", stringStyleFn);
    else bindProp(node, "style", function () { return { fontSize: 14, lineHeight: 20, color: __dilPalette()["color-text-prose"] }; });
    append(node, text(String(children)));
    append(parent, node);
    return;
  }
  if (children.__dilVNode) {
    if (children.__kind === "component") {
      insert(parent, function () {
        return __dilRenderComponentVNode(children);
      });
    } else if (children.__kind === "fragment") {
      __dilAttachMixedInto(parent, children.children, parentTag, stringStyleFn);
    } else if (children.__kind === "element") {
      if (stringStyleFn && __dilIsTextTag(children.tag) && !__dilIsRichChild((children.props || {}).children)) {
        const node = element("text");
        bindProp(node, "style", function () { return __dilTextStyle(children.tag, children.props || {}); });
        __dilAttachTextNode(node, (children.props || {}).children);
        append(parent, node);
      } else {
        append(parent, __dilMaterializeElementVNode(children));
      }
    }
  }
}

function __dilMaterializeElementVNode(vnode) {
  const tag = vnode.tag;
  const props = vnode.props || {};
  __dilMaybeFireVisible(vnode.path, props);
  if (__dilIsTextTag(tag)) {
    if (tag === "excerpt") {
      const node = __dilCreateView("box", props, function (style) {
        style.padding = 2;
        style.borderRadius = 8;
      });
      __dilAttachChildren(node, props.children, tag);
      return node;
    }
    return __dilRenderTextElement(tag, props, vnode);
  }
  if (tag === "box" || tag === "col" || tag === "row") {
    const node = __dilCreateView(tag, props);
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "card") {
    const isSoft = props.variant === "soft";
    const defaults = isSoft
      ? { background: "surface-tertiary", border: false, padding: 3, radius: 12, gap: 2 }
      : { background: "surface-elevated", border: true, borderColor: "default", padding: 4, radius: 20, gap: 3 };
    const node = element("view");
    bindProp(node, "style", function () {
      const style = {};
      __dilApplyBoxStyle(style, "card", props, defaults);
      style.width = props.width !== undefined ? __dilSize(props.width) : "100%";
      if (props.variant === "soft") {
        style.backgroundColor = __dilColor(props.background !== undefined ? props.background : "surface-tertiary", "background");
        style.borderWidth = props.border === true ? 1 : 0;
      }
      return style;
    });
    __dilApplyCommonNodeAttrs(node, props);
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "pressable") {
    const node = __dilCreateView("pressable", props, function (style) {
      const variant = props.variant;
      if (props.background === undefined && variant !== "ghost" && variant !== "plain") {
        if (variant === "solid" || props.role === "button") {
          style.backgroundColor = __dilColor(props.color || "primary", "background");
        }
      }
      if (props.minSize !== undefined) {
        const minSize = __dilSize(props.minSize);
        if (style.minWidth === undefined) style.minWidth = minSize;
        if (style.minHeight === undefined) style.minHeight = minSize;
      }
      if (props.size !== undefined && typeof props.size === "number") {
        style.width = props.size;
        style.height = props.size;
      }
      if (props.revealOnHover === true) style.opacity = 1;
      if (props.disabled === true) style.opacity = 0.5;
    });
    const onClick = typeof props.onClick === "function" ? props.onClick : typeof props.onPress === "function" ? props.onPress : null;
    if (onClick && props.disabled !== true) {
      try {
        prop(node, "onPress", onClick);
        prop(node, "activeStyle", { opacity: 0.65 });
      } catch (_error) {}
    }
    if (props.minSize !== undefined && typeof props.minSize === "number") styleMinSize(node, props.minSize);
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "button") {
    return __dilRenderButton(props, vnode);
  }
  if (tag === "checkbox") {
    return __dilRenderCheckbox(props, vnode);
  }
  if (tag === "radio-group") {
    return __dilRenderRadioGroup(props);
  }
  if (tag === "radio") {
    return __dilRenderRadio(props);
  }
  if (tag === "input" || tag === "textarea") {
    return __dilRenderInput(tag, props, vnode);
  }
  if (tag === "badge") {
    return __dilRenderBadge(props);
  }
  if (tag === "citation-pill") {
    return __dilRenderCitationPill(props);
  }
  if (tag === "bubble") {
    const node = __dilCreateView("bubble", props, function (style) {
      style.padding = style.padding !== undefined ? style.padding : 3;
      style.borderRadius = style.borderRadius !== undefined ? style.borderRadius : 16;
      if (style.backgroundColor === undefined) style.backgroundColor = __dilColor("surface-secondary", "background");
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "divider") {
    const node = element("view");
    bindProp(node, "style", function () {
      const style = {
        width: "100%",
        height: 1,
        backgroundColor: __dilColor(props.color || "default", "border"),
      };
      if (props.spacing !== undefined) {
        const spacing = __dilSpacing(props.spacing);
        if (spacing !== undefined) {
          style.marginTop = spacing;
          style.marginBottom = spacing;
        }
      }
      return style;
    });
    return node;
  }
  if (tag === "spacer") {
    const node = element("view");
    bindProp(node, "style", function () {
      const style = { flex: props.flex !== undefined ? props.flex : 1 };
      if (props.width !== undefined) style.width = __dilSize(props.width);
      if (props.height !== undefined) style.height = __dilSize(props.height);
      if (props.minWidth !== undefined) style.minWidth = __dilSize(props.minWidth);
      if (props.minHeight !== undefined) style.minHeight = __dilSize(props.minHeight);
      return style;
    });
    return node;
  }
  if (tag === "icon") {
    const glyph = __dilIconGlyph(props.name);
    if (!glyph) {
      const empty = element("view");
      prop(empty, "style", { width: 0, height: 0 });
      return empty;
    }
    const node = element("text");
    bindProp(node, "style", function () {
      const size = __DIL_ICON_SIZE[props.size] || (typeof props.size === "number" ? props.size : 18);
      return {
        fontSize: size,
        lineHeight: Math.round(size * 1.25),
        color: __dilColor(props.color || "secondary", "text"),
        textAlign: "center",
      };
    });
    __dilApplyCommonNodeAttrs(node, props);
    append(node, text(glyph));
    return node;
  }
  if (tag === "image" || tag === "favicon" || tag === "search-image") {
    const node = element("image");
    bindProp(node, "style", function () {
      const style = {
        backgroundColor: props.background !== undefined ? __dilColor(props.background, "background") : __dilColor("surface-tertiary", "background"),
        overflow: "hidden",
      };
      if (props.width !== undefined) style.width = __dilSize(props.width);
      if (props.height !== undefined) style.height = __dilSize(props.height);
      if (props.size !== undefined) style.width = style.height = __dilSize(props.size);
      if (props.radius !== undefined) style.borderRadius = __dilRadius(props.radius);
      if (props.aspectRatio !== undefined) style.aspectRatio = props.aspectRatio;
      if (props.maxWidth !== undefined) style.maxWidth = __dilSize(props.maxWidth);
      return style;
    });
    try {
      prop(node, "src", props.src || props.url || "");
    } catch (_error) {}
    return node;
  }
  if (tag === "svg") {
    const node = element("view");
    bindProp(node, "style", function () {
      const style = {};
      if (props.width !== undefined) style.width = __dilSize(props.width);
      if (props.height !== undefined) style.height = __dilSize(props.height);
      if (props.size !== undefined) style.width = style.height = __dilSize(props.size);
      if (props.color !== undefined) style.backgroundColor = __dilColor(props.color, "background");
      return style;
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "path") {
    const node = element("view");
    return node;
  }
  if (tag === "table") {
    const node = __dilCreateView("col", props, function (style) {
      style.width = props.width !== undefined ? __dilSize(props.width) : "100%";
      if (style.gap === undefined) style.gap = 1;
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "table-section") {
    const node = __dilCreateView("col", props, function (style) {
      style.width = "100%";
      if (style.gap === undefined) style.gap = 0;
      if (style.borderWidth === undefined && props.rowDivider !== false) {
        style.borderWidth = 0;
      }
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "table-row") {
    const node = __dilCreateView("row", props, function (style) {
      style.width = "100%";
      style.alignItems = "center";
      if (style.gap === undefined) style.gap = 2;
      style.paddingVertical = style.paddingVertical !== undefined ? style.paddingVertical : props.header === true ? 1.5 : 2;
      if (props.header === true) style.backgroundColor = __dilColor("surface-secondary", "background");
      style.borderRadius = 4;
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "table-cell") {
    const node = __dilCreateView("box", props, function (style) {
      style.flex = props.flex !== undefined ? props.flex : 1;
      style.minWidth = 0;
      if (style.padding === undefined) style.padding = props.padding !== undefined ? __dilSpacing(props.padding) : 4;
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "grid" || tag === "grid-item") {
    const node = __dilCreateView(tag, props, function (style) {
      if (tag === "grid") {
        style.display = "grid";
        style.width = props.width !== undefined ? __dilSize(props.width) : "100%";
        const columns = props.columns !== undefined ? props.columns : props.cols;
        if (typeof columns === "number" && columns > 0) {
          style.gridTemplateColumns = "repeat(" + Math.round(columns) + ", minmax(0, 1fr))";
        } else if (typeof columns === "string" && columns) {
          style.gridTemplateColumns = columns;
        } else if (!style.gridTemplateColumns) {
          style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
        }
        if (style.gap === undefined) style.gap = 2;
      } else {
        style.minWidth = 0;
        const span = props.colSpan !== undefined ? props.colSpan : props.span !== undefined ? props.span : props.gridColumn;
        if (typeof span === "number" && span > 0) style.gridColumn = "span " + Math.round(span);
        else if (typeof span === "string" && span) style.gridColumn = span;
      }
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "carousel" || tag === "carousel-item") {
    const node = __dilCreateView(tag === "carousel" ? "row" : "col", props, function (style) {
      if (tag === "carousel") {
        style.width = props.width !== undefined ? __dilSize(props.width) : "100%";
        style.flexWrap = "wrap";
        if (style.gap === undefined) style.gap = 2;
      } else {
        if (props.width !== undefined) style.width = __dilSize(props.width);
        else style.flexBasis = "45%";
        style.flexGrow = 1;
        style.minWidth = props.minWidth !== undefined ? __dilSize(props.minWidth) : 140;
        if (props.maxWidth !== undefined) style.maxWidth = __dilSize(props.maxWidth);
        if (style.padding === undefined) style.padding = 2;
        if (style.borderRadius === undefined) style.borderRadius = 12;
        if (style.backgroundColor === undefined) style.backgroundColor = __dilColor("surface-secondary", "background");
      }
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "loading-block") {
    const node = element("view");
    bindProp(node, "style", function () {
      const style = {
        width: props.width !== undefined ? __dilSize(props.width) : "100%",
        height: props.height !== undefined ? __dilSize(props.height) : 16,
        borderRadius: props.radius !== undefined ? __dilRadius(props.radius) : 8,
        backgroundColor: __dilColor(props.background || "surface-tertiary", "background"),
      };
      return style;
    });
    return node;
  }
  if (tag === "loading" || tag === "loading-indicator") {
    const node = element("view");
    bindProp(node, "style", function () {
      return { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 2, minHeight: 24 };
    });
    const label = props.label !== undefined ? props.label : "正在加载…";
    if (tag === "loading") append(node, __dilPlainText(label, __dilColor("secondary", "text")));
    else append(node, __dilPlainText("⋯", __dilColor("secondary", "text")));
    return node;
  }
  if (tag === "animate" || tag === "animate-group" || tag === "animate-item" || tag === "transition") {
    const node = __dilCreateView(tag === "animate-group" ? "col" : "box", props, function (style) {
      if (tag === "animate-group" || tag === "animate") {
        style.flexDirection = props.direction === "row" ? "row" : "column";
        if (style.gap === undefined) style.gap = 0;
      }
      style.overflow = "visible";
    });
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "popover") {
    const open = __dilGetLocalSignal(vnode.path + ":open", false);
    return __dilRenderPopover(props, open);
  }
  if (tag === "popover-trigger") {
    const node = __dilCreateView("pressable", props, function (style) {
      style.alignSelf = "flex-start";
    });
    const onClick = function () {
      const open = __dilPopoverOpenSignal;
      if (open) open.set(!open());
      if (typeof props.onClick === "function") props.onClick();
    };
    try {
      prop(node, "onPress", onClick);
      prop(node, "activeStyle", { opacity: 0.65 });
    } catch (_error) {}
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  if (tag === "popover-content") {
    const node = element("view");
    bindProp(node, "style", function () {
      for (const _ of [__dilPalette()]) {}
      return { width: "100%" };
    });
    const open = __dilPopoverOpenSignal;
    if (open) {
      insert(node, function () {
        if (!open()) return [];
        return __dilToNodes(props.children, null);
      });
    } else {
      __dilAttachChildren(node, props.children, tag);
    }
    return node;
  }
  if (tag === "tooltip") {
    const node = __dilCreateView("col", props, function (style) {
      if (style.gap === undefined) style.gap = 1;
    });
    if (props.content !== undefined && props.content !== null) {
      append(node, __dilPlainText(String(props.content), __dilColor("secondary", "text")));
    }
    __dilAttachChildren(node, props.children, tag);
    return node;
  }
  // 未知标签按容器降级，保证组件树可继续渲染
  const fallback = __dilCreateView("box", props);
  __dilAttachChildren(fallback, props.children, tag);
  return fallback;
}

function styleMinSize(node, minSize) {
  try {
    prop(node, "minWidth", minSize);
    prop(node, "minHeight", minSize);
  } catch (_error) {}
}

function __dilRenderButton(props, vnode) {
  const node = element("view");
  bindProp(node, "style", function () {
    const palette = __dilPalette();
    const variant = props.variant || "solid";
    const color = props.color || "primary";
    const size = props.size || "lg";
    const paddingBySize = {
      "3xs": { h: 6, v: 2 },
      "2xs": { h: 8, v: 3 },
      xs: { h: 8, v: 4 },
      sm: { h: 10, v: 5 },
      md: { h: 12, v: 6 },
      lg: { h: 12, v: 7 },
      xl: { h: 14, v: 8 },
    };
    const p = paddingBySize[size] || paddingBySize.lg;
    const style = {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingLeft: p.h,
      paddingRight: p.h,
      paddingTop: p.v,
      paddingBottom: p.v,
      borderRadius: props.pill === false ? 8 : 999,
      opacity: props.disabled === true ? 0.5 : 1,
    };
    if (props.block === true) style.width = "100%";
    if (props.width !== undefined) style.width = __dilSize(props.width);
    if (props.height !== undefined) style.height = __dilSize(props.height);
    if (props.minHeight !== undefined) style.minHeight = __dilSize(props.minHeight);
    if (props.padding !== undefined) __dilApplyPadding(style, props.padding);
    if (props.radius !== undefined) style.borderRadius = __dilRadius(props.radius);
    if (variant === "outline") {
      style.backgroundColor = "transparent";
      style.borderWidth = 1;
      style.borderColor = color === "danger" ? __dilColor("danger-solid", "background") : __dilColor("border-strong", "border");
    } else if (variant === "ghost") {
      style.backgroundColor = "transparent";
    } else if (variant === "soft") {
      style.backgroundColor = __dilColor(color === "secondary" ? "surface-secondary" : color === "danger" ? "danger" : "info", "background");
    } else {
      style.backgroundColor =
        color === "secondary"
          ? __dilColor("surface-secondary", "background")
          : color === "danger"
            ? __dilColor("danger-solid", "background")
            : __dilColor("info-solid", "background");
    }
    if (props.background !== undefined) style.backgroundColor = __dilColor(props.background, "background");
    if (props.style && typeof props.style === "object") {
      // 保留极少数组件传入的额外样式（若为系统样式对象）
    }
    return style;
  });
  __dilApplyCommonNodeAttrs(node, props);
  if (props.disabled !== true && typeof props.onClick === "function") {
    try {
      prop(node, "onPress", props.onClick);
      prop(node, "activeStyle", { opacity: 0.65 });
    } catch (_error) {}
  }
  let labelColor = function () {
    const variant = props.variant || "solid";
    const color = props.color || "primary";
    if (variant === "outline" || variant === "ghost" || variant === "soft") {
      if (color === "danger") return __dilColor("danger", "text");
      if (color === "secondary") return __dilColor("secondary", "text");
      return __dilColor("info", "text");
    }
    if (color === "secondary") return __dilColor("primary", "text");
    return "#FFFFFF";
  };
  const label = props.label !== undefined && props.label !== null && props.label !== "" ? props.label : null;
  if (label !== null) {
    const textNode = element("text");
    bindProp(textNode, "style", function () {
      return {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: "600",
        color: labelColor(),
      };
    });
    append(textNode, text(String(label)));
    append(node, textNode);
    if (props.children !== undefined && props.children !== null) __dilAttachChildren(node, props.children, "button");
  } else if (__dilIsRichChild(props.children)) {
    __dilAttachMixedInto(node, props.children, "button", function () {
      return { fontSize: 14, lineHeight: 20, fontWeight: "600", color: labelColor() };
    });
  } else {
    const textNode = element("text");
    bindProp(textNode, "style", function () {
      return { fontSize: 14, lineHeight: 20, fontWeight: "600", color: labelColor() };
    });
    __dilAttachTextNode(textNode, props.children !== undefined ? props.children : "按钮");
    append(node, textNode);
  }
  return node;
}

function __dilRenderCheckbox(props, vnode) {
  const row = element("view");
  const local = props.onChange ? null : __dilGetLocalSignal(vnode.path + ":checked", Boolean(props.checked));
  const checkedFn = function () {
    if (local) return Boolean(local());
    return Boolean(props.checked);
  };
  const toggle = function () {
    if (props.disabled === true) return;
    const next = !checkedFn();
    if (typeof props.onChange === "function") props.onChange(next);
    else if (local) local.set(next);
  };
  bindProp(row, "style", function () {
    return { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 };
  });
  try {
    prop(row, "onPress", toggle);
    prop(row, "activeStyle", { opacity: 0.65 });
  } catch (_error) {}
  const box = element("view");
  bindProp(box, "style", function () {
    const palette = __dilPalette();
    const checked = checkedFn();
    return {
      width: 22,
      height: 22,
      borderRadius: props.shape === "round" ? 999 : 6,
      borderWidth: 2,
      borderColor: checked ? __dilColor("info-solid", "background") : palette["color-border-strong"],
      backgroundColor: checked ? __dilColor("info-solid", "background") : "transparent",
      alignItems: "center",
      justifyContent: "center",
    };
  });
  insert(box, function () {
    if (!checkedFn()) return [];
    const mark = element("text");
    bindProp(mark, "style", function () {
      return { color: "#FFFFFF", fontSize: 13, fontWeight: "700", lineHeight: 15 };
    });
    append(mark, text("✓"));
    return [mark];
  });
  append(row, box);
  if (props.children !== undefined && props.children !== null) {
    __dilAttachMixedInto(row, props.children, "checkbox", null);
  }
  return row;
}

let __dilRadioGroupStack = [];

function __dilRenderRadioGroup(props) {
  const node = __dilCreateView("col", props, function (style) {
    if (style.gap === undefined) style.gap = 1;
  });
  if (props.label !== undefined && props.label !== null) {
    append(node, __dilPlainText(String(props.label), __dilPalette()["color-text-secondary"]));
  }
  const group = {
    value: props.value,
    onChange: typeof props.onChange === "function" ? props.onChange : null,
  };
  __dilRadioGroupStack.push(group);
  try {
    __dilAttachChildren(node, props.children, "radio-group");
  } finally {
    __dilRadioGroupStack.pop();
  }
  return node;
}

function __dilRenderRadio(props) {
  const group = __dilRadioGroupStack.length ? __dilRadioGroupStack[__dilRadioGroupStack.length - 1] : null;
  const row = element("view");
  const value = props.value;
  const selected = function () {
    return group ? group.value === value : Boolean(props.checked);
  };
  bindProp(row, "style", function () {
    return { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 };
  });
  const onPress = function () {
    if (props.disabled === true) return;
    if (group && typeof group.onChange === "function") group.onChange(value);
    else if (typeof props.onChange === "function") props.onChange(value);
  };
  try {
    prop(row, "onPress", onPress);
    prop(row, "activeStyle", { opacity: 0.65 });
  } catch (_error) {}
  const circle = element("view");
  bindProp(circle, "style", function () {
    const active = selected();
    return {
      width: 20,
      height: 20,
      borderRadius: 999,
      borderWidth: 2,
      borderColor: active ? __dilColor("info-solid", "background") : __dilPalette()["color-border-strong"],
      alignItems: "center",
      justifyContent: "center",
    };
  });
  insert(circle, function () {
    if (!selected()) return [];
    const dot = element("view");
    bindProp(dot, "style", function () {
      return { width: 10, height: 10, borderRadius: 999, backgroundColor: __dilColor("info-solid", "background") };
    });
    return [dot];
  });
  append(row, circle);
  if (props.children !== undefined && props.children !== null) {
    __dilAttachMixedInto(row, props.children, "radio", null);
  }
  return row;
}

let __dilRestoreFocusPath = null;
let __dilRestoreCaret = null;

const __dilInputNodes = new Map();

function __dilRenderInput(tag, props, vnode) {
  let entry = __dilInputNodes.get(vnode.path);
  if (!entry) {
    entry = {
      node: null,
      props: props,
      version: 0,
      tag: tag,
      focused: false,
      selection: null,
      lastValue: "",
      renderedValue: null,
    };
    __dilInputNodes.set(vnode.path, entry);
  } else {
    entry.props = props;
    entry.tag = tag;
  }
  const node = element("input");
  entry.node = node;
  bindProp(node, "style", function () {
    const p = entry.props;
    const style = {
      backgroundColor: __dilColor("surface-tertiary", "background"),
      borderWidth: 1,
      borderColor: p.invalid === true ? __dilColor("danger-solid", "background") : __dilColor("default", "border"),
      borderRadius: 8,
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 9,
      paddingBottom: 9,
      color: __dilColor("prose", "text"),
      fontSize: p.size === "sm" ? 14 : 16,
    };
    if (entry.tag === "textarea" || p.rows !== undefined) {
      const rows = p.rows !== undefined ? Number(p.rows) : 3;
      style.minHeight = Math.max(48, (Number.isFinite(rows) ? rows : 3) * 22);
      style.paddingTop = 10;
      style.paddingBottom = 10;
    }
    if (p.disabled === true) style.opacity = 0.6;
    if (p.size === "sm") {
      style.paddingTop = 6;
      style.paddingBottom = 6;
    }
    return style;
  });
  const onChange = function (event) {
    const current = entry.props;
    if (current.disabled === true) return;
    let next = "";
    if (typeof event === "string") next = event;
    else if (typeof event === "number") next = String(event);
    else if (event && typeof event === "object") {
      if (typeof event.value === "string") next = event.value;
      else if (typeof event.text === "string") next = event.text;
      else if (event.target && typeof event.target.value === "string") next = event.target.value;
    }
    entry.lastValue = next;
    if (typeof current.onChange === "function") current.onChange(next);
  };
  try {
    prop(node, "onChange", onChange);
    prop(node, "onFocus", function () {
      entry.focused = true;
    });
    prop(node, "onBlur", function () {
      if (entry.node === node) entry.focused = false;
    });
    prop(node, "onSelectionChange", function (event) {
      if (!event || typeof event !== "object") return;
      const start = Number(event.start);
      const end = event.end === undefined ? start : Number(event.end);
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start) {
        entry.selection = { start: start, end: end };
      }
    });
  } catch (_error) {}
  const p = entry.props;
  const hasControlled = p.value !== undefined && p.value !== null;
  const value = hasControlled
    ? String(p.value)
    : (p.defaultValue !== undefined && p.defaultValue !== null && entry.renderedValue === null
        ? String(p.defaultValue)
        : entry.lastValue || "");
  const previousValue = entry.renderedValue;
  const valueChanged = previousValue !== null && previousValue !== value;
  const isMultiline = tag === "textarea" || p.multiline === true || p.rows !== undefined;
  try {
    prop(node, "value", value);
    entry.lastValue = value;
    prop(node, "multiline", isMultiline);
    prop(node, "placeholder", p.placeholder !== undefined ? String(p.placeholder) : "");
    prop(node, "disabled", p.disabled === true);
  } catch (_error) {}
  if (p.disabled === true) {
    try {
      prop(node, "editable", false);
    } catch (_error) {}
  }
  if (entry.focused || p.autoFocus === true) {
    let selection = entry.selection;
    if (!selection) {
      selection = { start: value.length, end: value.length };
    } else if (valueChanged) {
      const oldLength = previousValue === null ? 0 : previousValue.length;
      if (selection.start === oldLength && selection.end === oldLength) {
        selection = { start: value.length, end: value.length };
      }
    }
    entry.selection = selection;
    try {
      prop(node, "selectedRange", selection);
      prop(node, "autoFocus", true);
    } catch (_error) {}
  }
  entry.renderedValue = value;
  __dilApplyCommonNodeAttrs(node, p);
  return node;
}
function __dilRenderBadge(props) {
  const pill = element("view");
  bindProp(pill, "style", function () {
    const variant = props.variant || "soft";
    const style = {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      paddingLeft: 8,
      paddingRight: 8,
      paddingTop: 3,
      paddingBottom: 3,
      borderRadius: 999,
      gap: 4,
    };
    if (props.padding !== undefined) __dilApplyPadding(style, props.padding);
    if (variant === "outline") {
      style.backgroundColor = "transparent";
      style.borderWidth = 1;
      style.borderColor = __dilColor("border-strong", "border");
    } else if (variant === "danger") {
      style.backgroundColor = __dilColor("danger", "background");
    } else {
      style.backgroundColor = __dilColor("surface-tertiary", "background");
    }
    return style;
  });
  const textNode = element("text");
  bindProp(textNode, "style", function () {
    return {
      fontSize: props.size === "lg" ? 14 : 12,
      lineHeight: props.size === "lg" ? 18 : 16,
      fontWeight: props.weight === "normal" ? "400" : "600",
      color: __dilColor(props.variant === "danger" ? "danger" : "secondary", "text"),
    };
  });
  __dilAttachTextNode(textNode, props.children !== undefined ? props.children : props.label);
  append(pill, textNode);
  return pill;
}

function __dilRenderCitationPill(props) {
  const pill = element("view");
  bindProp(pill, "style", function () {
    return {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      paddingLeft: 6,
      paddingRight: 6,
      paddingTop: 2,
      paddingBottom: 2,
      borderRadius: 999,
      backgroundColor: __dilColor("surface-tertiary", "background"),
    };
  });
  const textNode = element("text");
  bindProp(textNode, "style", function () {
    return { fontSize: 12, lineHeight: 16, color: __dilColor("secondary", "text") };
  });
  const label = props.label !== undefined ? props.label : __dilTextOf(props.children);
  const count = props.count !== undefined ? " " + props.count : "";
  append(textNode, text(String(label === undefined || label === null ? "" : label) + count));
  append(pill, textNode);
  if (props.interactive === true && typeof props.onClick === "function") {
    try {
      prop(pill, "onPress", props.onClick);
      prop(pill, "activeStyle", { opacity: 0.65 });
    } catch (_error) {}
  }
  return pill;
}

let __dilPopoverOpenSignal = null;

function __dilRenderPopover(props, open) {
  const node = __dilCreateView("col", props, function (style) {
    style.position = "relative";
    if (style.gap === undefined) style.gap = 1;
  });
  const prev = __dilPopoverOpenSignal;
  __dilPopoverOpenSignal = open;
  try {
    __dilAttachChildren(node, props.children, "popover");
  } finally {
    __dilPopoverOpenSignal = prev;
  }
  return node;
}

const __dilLocalSignals = new Map();
function __dilGetLocalSignal(key, initial) {
  let entry = __dilLocalSignals.get(key);
  if (!entry) {
    entry = signal(initial);
    __dilLocalSignals.set(key, entry);
  }
  return entry;
}

const __dilVisibleFired = new Set();
function __dilMaybeFireVisible(path, props) {
  if (typeof props.onVisible !== "function") return;
  const key = path + ":" + (props.onVisibleKey || "");
  if (__dilVisibleFired.has(key)) return;
  __dilVisibleFired.add(key);
  Promise.resolve().then(function () {
    try {
      props.onVisible({});
    } catch (error) {
      console.warn("DIL onVisible failed", error);
    }
  });
}

/* ============================ 组件运行时与 hooks ============================ */

const __DIL_COMPONENTS = Object.create(null);
const __dilInstances = new Map();
const __dilFrames = [];
let __dilHookCtx = null;
let __dilRootPath = "root";
let __dilRootSeq = 0;

function __dilBeginRoot(path) {
  __dilRootPath = String(path || "root");
  __dilRootSeq = 0;
}

function __dilGetInstance(path) {
  let inst = __dilInstances.get(path);
  if (!inst) {
    inst = { path: path, hooks: [], effectsPending: [], effectScheduled: false, phase: "mounted" };
    __dilInstances.set(path, inst);
  }
  return inst;
}

function __dilNextPath(tagName, props) {
  const frame = __dilFrames.length ? __dilFrames[__dilFrames.length - 1] : null;
  const seq = frame ? frame.seq++ : __dilRootSeq++;
  const keyValue = props && props.key !== undefined && props.key !== null ? "k:" + String(props.key) : "i:" + seq;
  const base = frame ? frame.path : __dilRootPath;
  return base + "/" + tagName + ":" + keyValue;
}

const __dilFragmentTag = "__dil_fragment__";

const __dilJSX = {
  Fragment: __dilFragmentTag,
  jsx: function (tag, props) {
    const raw = props && typeof props === "object" ? props : {};
    const copy = {};
    for (const key of Object.keys(raw)) copy[key] = raw[key];
    const children = [];
    for (let i = 2; i < arguments.length; i++) children.push(arguments[i]);
    if (children.length === 1) copy.children = children[0];
    else if (children.length > 1) copy.children = children;
    if (tag === __dilFragmentTag || tag === "Fragment") {
      return { __dilVNode: true, kind: "fragment", children: copy.children };
    }
    if (typeof tag === "function") {
      const name = tag.__dilName || tag.name || "Anonymous";
      const path = __dilNextPath(name, copy);
      return { __dilVNode: true, kind: "component", comp: tag, name: name, props: copy, path: path };
    }
    if (typeof tag === "string") {
      const registered = __DIL_COMPONENTS[tag];
      const path = __dilNextPath(tag, copy);
      if (registered) {
        return { __dilVNode: true, kind: "component", comp: registered, name: tag, props: copy, path: path };
      }
      return { __dilVNode: true, kind: "element", tag: tag, props: copy, path: path };
    }
    return null;
  },
};

function __registerDilComponent(name, factory) {
  try {
    const component = factory(DIL, __dilGenUI, __dilJSX);
    if (typeof component === "function") {
      component.__dilName = name;
      __DIL_COMPONENTS[name] = component;
    } else {
      console.warn("DIL component factory did not return a function: " + name);
    }
  } catch (error) {
    console.warn("DIL component register failed: " + name, error);
  }
}

function __dilCurrentCtx() {
  if (!__dilHookCtx) throw new Error("DIL hook called outside a component render");
  return __dilHookCtx;
}

function __dilUseSlot(type) {
  const ctx = __dilCurrentCtx();
  const index = ctx.index++;
  let slot = ctx.inst.hooks[index];
  if (!slot) {
    slot = { type: type, inst: ctx.inst };
    ctx.inst.hooks[index] = slot;
  }
  return slot;
}

function __dilDepsChanged(prev, next) {
  if (prev === undefined && next === undefined) return false;
  if (prev === undefined || next === undefined) return true;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

function __dilAdaptProps(props) {
  if (!props || typeof props !== "object") return { __state: {} };
  if (props.__state !== undefined) return props;
  const adapted = {};
  for (const key of Object.keys(props)) adapted[key] = props[key];
  let state = props.state;
  if (state === undefined) {
    state = props;
  }
  adapted.__state = state;
  return adapted;
}

const __dilAppData = {
  opGenui: {
    componentResults: {},
    componentData: {},
    supportedClientActions: [
      "open_conversation",
      "open_url",
      "open_entity_detail",
      "open_image_lightbox",
      "issue_new_turn",
      "request_user_input",
      "share",
      "refresh",
      "create_poll",
      "vote_poll",
      "edit_poll",
      "publish_poll",
      "open_automation_goal",
      "continue_planning",
      "share_plan",
      "submit_review",
    ],
    nativeServerActions: { ready: true, publicReady: true, localReady: true, refreshVisible: true },
    openEntityDetail: true,
    openImageLightbox: true,
    supportsAutomationGoalCard: false,
    supportsStudyFileCitations: true,
    supportsFlashcardMotion: false,
    supportsAnchoredPopover: false,
    sensitiveValuesHidden: false,
    linkMetadataByUrl: {},
    surface: "mobile",
    isShared: false,
  },
};

function __dilHostAction(action, payload, blockId) {
  try {
    const result = host.call("ui.action", {
      blockId: typeof blockId === "string" ? blockId : "",
      action: String(action),
      payload: payload,
    });
    if (result && typeof result.then === "function") return result;
    return Promise.resolve(result || { ok: true });
  } catch (error) {
    console.warn("ui.action failed", error);
    return Promise.resolve({ ok: false });
  }
}

const __dilGenUI = {
  dispatchAction: function (action) {
    let type = action;
    let payload = undefined;
    if (action && typeof action === "object") {
      type = action.type || action.action || action.name || "action";
      payload = action.payload !== undefined ? action.payload : action;
    }
    return __dilHostAction(type || "action", payload).then(function () {
      return { status: "error", statusMessage: "本地模式：动作已转交宿主处理" };
    });
  },
  dispatchWidgetAction: function (action) {
    return __dilGenUI.dispatchAction(action);
  },
  issueNewTurn: function (prompt) {
    __dilHostAction("issue_new_turn", { prompt: prompt });
    return Promise.resolve({ status: "success" });
  },
  openUrl: function (url) {
    __dilHostAction("open_url", { url: String(url) });
    return Promise.resolve({ ok: true });
  },
  openEntityDetail: function (category, value, options) {
    __dilHostAction("open_entity_detail", { category: category, value: value, options: options });
    return Promise.resolve({ ok: true });
  },
  openImageLightbox: function (images, index) {
    __dilHostAction("open_image_lightbox", { images: images, index: index });
    return Promise.resolve({ ok: true });
  },
  refresh: function () {
    __dilHostAction("refresh", {});
    return Promise.resolve({ status: "error", statusMessage: "本地模式不支持服务端刷新" });
  },
  refreshWidget: function (payload) {
    return __dilGenUI.refresh(payload);
  },
  startDictationWithDeferredTurn: function (session, metadata) {
    __dilHostAction("start_dictation", { session: session, metadata: metadata });
    return Promise.resolve({ ok: true });
  },
  logEvent: function (event) {
    return undefined;
  },
};

const DIL = (function () {
  return {
    useAppData: function (selector) {
      if (typeof selector === "function") return selector(__dilAppData);
      return __dilAppData;
    },
    useState: function (initialState, options) {
      const slot = __dilUseSlot("state");
      if (!slot.signal) {
        const initial = typeof initialState === "function" ? initialState() : initialState;
        slot.signal = signal(initial);
      }
      const value = slot.signal();
      const setter = function (next) {
        const current = slot.signal();
        const resolved = typeof next === "function" ? next(current) : next;
        if (!Object.is(current, resolved)) slot.signal.set(resolved);
      };
      return [value, setter];
    },
    useMemo: function (factory, deps) {
      const slot = __dilUseSlot("memo");
      if (slot.initialized !== true || __dilDepsChanged(slot.deps, deps)) {
        slot.value = factory();
        slot.deps = deps && deps.slice ? deps.slice() : deps;
        slot.initialized = true;
      }
      return slot.value;
    },
    useRef: function (initialValue) {
      const slot = __dilUseSlot("ref");
      if (slot.initialized !== true) {
        slot.current = { current: initialValue };
        slot.initialized = true;
      }
      return slot.current;
    },
    useEffect: function (effect, deps) {
      const slot = __dilUseSlot("effect");
      const changed = slot.initialized !== true || deps === undefined || __dilDepsChanged(slot.deps, deps);
      if (!changed) return;
      slot.initialized = true;
      slot.deps = deps ? deps.slice() : undefined;
      slot.fn = effect;
      slot.pending = true;
      if (!slot.queued) {
        slot.queued = true;
        slot.inst.effectsPending.push(slot);
      }
    },
    useId: function () {
      const slot = __dilUseSlot("id");
      if (slot.initialized !== true) {
        const cleanPath = (__dilHookCtx && __dilHookCtx.inst.path ? __dilHookCtx.inst.path : "dil").replace(/[^a-zA-Z0-9_-]/g, "");
        slot.value = "dil-" + cleanPath + "-" + (__dilHookCtx ? __dilHookCtx.index : 0);
        slot.initialized = true;
      }
      return slot.value;
    },
    useIsMobile: function () {
      return true;
    },
    useBreakpoint: function (name) {
      const widths = { xs: 380, sm: 576, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };
      const threshold = widths[name] !== undefined ? widths[name] : 576;
      return 390 >= threshold;
    },
    useTheme: function () {
      const dark = __dilDark();
      return { isDark: dark, colors: __dilPalette() };
    },
    useNow: function (enabled, intervalMs) {
      const slot = __dilUseSlot("now");
      if (!slot.signal) slot.signal = signal(Date.now());
      const now = slot.signal();
      const interval = typeof intervalMs === "number" && intervalMs > 0 ? intervalMs : 1000;
      if (enabled) {
        if (!slot.timer || slot.interval !== interval) {
          if (slot.timer) clearInterval(slot.timer);
          slot.timer = setInterval(function () {
            slot.signal.set(Date.now());
          }, interval);
          slot.interval = interval;
        }
      } else if (slot.timer) {
        clearInterval(slot.timer);
        slot.timer = null;
      }
      return now;
    },
  };
})();

const GenUI = __dilGenUI;
const __dil = __dilJSX;

function __dilFlushEffects(inst) {
  if (inst.effectsPending.length === 0 || inst.effectScheduled) return;
  inst.effectScheduled = true;
  const pending = inst.effectsPending.slice();
  inst.effectsPending.length = 0;
  Promise.resolve().then(function () {
    inst.effectScheduled = false;
    for (const slot of pending) {
      if (!slot.pending) continue;
      slot.pending = false;
      slot.queued = false;
      try {
        if (typeof slot.cleanup === "function") slot.cleanup();
      } catch (error) {
        console.warn("DIL effect cleanup failed", error);
      }
      try {
        const cleanup = slot.fn();
        slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
      } catch (error) {
        console.warn("DIL effect failed", error);
      }
    }
  });
}

function __dilRenderComponentVNode(vnode) {
  const inst = __dilGetInstance(vnode.path);
  const frame = { path: vnode.path, seq: 0 };
  const prevCtx = __dilHookCtx;
  __dilFrames.push(frame);
  __dilHookCtx = { inst: inst, index: 0 };
  let result;
  let failed = false;
  try {
    result = vnode.comp(__dilAdaptProps(vnode.props));
  } catch (error) {
    console.warn("DIL component render failed: " + vnode.name, error);
    const node = element("view");
    bindProp(node, "style", function () {
      return {
        backgroundColor: __dilColor("danger", "background"),
        borderWidth: 1,
        borderColor: __dilColor("danger-solid", "background"),
        borderRadius: 8,
        padding: 8,
      };
    });
    const message = element("text");
    bindProp(message, "style", function () {
      return { fontSize: 12, lineHeight: 16, color: __dilColor("danger", "text") };
    });
    append(message, text("组件 " + vnode.name + " 渲染失败：" + (error && error.message ? error.message : String(error))));
    append(node, message);
    result = node;
    failed = true;
  } finally {
    __dilHookCtx = prevCtx;
    __dilFrames.pop();
  }
  __dilFlushEffects(inst);
  if (failed) {
    result.__dilRawNode = true;
    return result;
  }
  return __dilToNodes(result, null);
}

function __dilToNodes(value, parentTag) {
  const out = [];
  function add(item) {
    if (item === undefined || item === null || typeof item === "boolean") return;
    if (Array.isArray(item)) {
      for (const entry of item) add(entry);
      return;
    }
    if (item.__dilRawNode) {
      out.push(item);
      return;
    }
    if (item.__dilVNode) {
      if (item.kind === "component") {
        const rendered = __dilRenderComponentVNode(item);
        if (Array.isArray(rendered)) {
          for (const entry of rendered) add(entry);
        } else if (rendered !== undefined && rendered !== null) {
          out.push(rendered);
        }
        return;
      }
      if (item.kind === "fragment") {
        add(item.children);
        return;
      }
      if (item.kind === "element") {
        if (__dilIsTextTag(item.tag)) {
          out.push(__dilMaterializeElementVNode(item));
        } else {
          out.push(__dilMaterializeElementVNode(item));
        }
        return;
      }
    }
    if (typeof item === "string" || typeof item === "number") {
      if (parentTag && __dilIsTextTag(parentTag)) {
        const textNode = element("text");
        append(textNode, text(String(item)));
        out.push(textNode);
      } else {
        out.push(__dilPlainText(String(item)));
      }
      return;
    }
    if (item && typeof item === "object") {
      out.push(item);
      return;
    }
  }
  add(value);
  return out;
}

function __dilAttachChildren(parent, children, parentTag) {
  if (children === undefined || children === null || typeof children === "boolean") return;
  if (Array.isArray(children)) {
    for (const item of children) __dilAttachChildren(parent, item, parentTag);
    return;
  }
  if (children.__dilVNode) {
    if (children.kind === "component") {
      insert(parent, function () {
        return __dilRenderComponentVNode(children);
      });
      return;
    }
    if (children.kind === "fragment") {
      __dilAttachChildren(parent, children.children, parentTag);
      return;
    }
    if (children.kind === "element") {
      append(parent, __dilMaterializeElementVNode(children));
      return;
    }
  }
  if (typeof children === "string" || typeof children === "number") {
    if (parentTag && __dilIsTextTag(parentTag)) {
      append(parent, text(String(children)));
    } else {
      append(parent, __dilPlainText(String(children)));
    }
    return;
  }
}

/* 用户模型 TSX 编译后的 __ui 入口：统一走 DIL 组件/VNode 渲染引擎 */
function __ui(tag, props) {
  const children = [];
  for (let i = 2; i < arguments.length; i++) children.push(arguments[i]);
  const normalized = props && typeof props === "object" ? props : {};
  return __dilJSX.jsx(tag, normalized, ...children);
}

function __wrapRoot(content) {
  const outer = element("view");
  prop(outer, "style", { width: "100%" });
  const inner = element("view");
  prop(inner, "style", { width: "100%" });
  prop(inner, "onLayout", function (event) {
    try {
      const bounds = event && event.bounds;
      const size = bounds && bounds.size;
      const width = size && typeof size.width === "number" ? size.width : 0;
      const height = size && typeof size.height === "number" ? size.height : 0;
      host.call("ui.size", { width: width, height: height }).catch(function (err) {
        console.error("ui.size failed", err);
      });
    } catch (err) {
      console.error("layout error", err);
    }
  });
  if (content && content.__dilVNode && content.kind === "component") {
    insert(inner, function () {
      return __dilRenderComponentVNode(content);
    });
  } else if (Array.isArray(content)) {
    __dilAttachChildren(inner, content, null);
  } else if (content && content.__dilVNode) {
    if (content.kind === "fragment") __dilAttachChildren(inner, content.children, null);
    else append(inner, __dilMaterializeElementVNode(content));
  } else if (typeof content === "string" || typeof content === "number") {
    append(inner, __dilPlainText(String(content)));
  } else {
    append(inner, __dilPlainText("动态界面为空"));
  }
  append(outer, inner);
  return outer;
}
