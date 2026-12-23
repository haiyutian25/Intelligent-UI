package com.jasmine.feature.agent.chat

/**
 * NSH 动态界面 bundle 的公共前导与内置组件运行时。
 *
 * 生成的 bundle.js 由 `NshView.loadBundleFile` 交给 libnsh.so 内的 QuickJS-ng 执行。
 * 运行时使用 nsh:rt 低层原语（element/prop/bindProp/append/insert/cond）构建原生视图，
 * 这样动态样式、动态子节点、列表与主题切换都能保持 NSH 的细粒度响应式更新。
 */
internal object NshUiRuntime {
    const val PRELUDE_JS: String = """
import * as __rt from "nsh:rt";
import { append, bindProp, component, cond, element, insert, prop, setup, text } from "nsh:rt";
import { Canvas, host, mount, signal, computed, effect, batch } from "nsh";
(0, __rt.target)?.("0.10.1");
(0, __rt.setup)(null, null, null, null, '{"id":"com.jasmine.intelligentui","name":"JasmineIntelligentUI","version":"1.0.0","build":1}');
"""

    const val LIBRARY_JS: String = """
const __LIGHT_PALETTE = {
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
const __DARK_PALETTE = {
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
function __pickPalette(raw, dark) {
  const base = dark ? __DARK_PALETTE : __LIGHT_PALETTE;
  if (!raw || typeof raw !== "object") return base;
  const out = {};
  for (const key of Object.keys(base)) {
    out[key] = typeof raw[key] === "string" ? raw[key] : base[key];
  }
  return out;
}
function __parsePalette(payload) {
  if (!payload || typeof payload !== "object") return null;
  let raw = payload.palette;
  if (typeof payload.paletteJson === "string") {
    try {
      raw = JSON.parse(payload.paletteJson);
    } catch (error) {
      raw = null;
    }
  }
  return __pickPalette(raw, payload.dark === true);
}
const __initialPalette = __parsePalette(host.params || {}) || __LIGHT_PALETTE;
const __theme = signal({ dark: Boolean((host.params || {}).dark), palette: __initialPalette });
host.on("theme", function (payload) {
  if (!payload || typeof payload !== "object") return;
  const palette = __parsePalette(payload);
  if (palette) {
    __theme.set({ dark: payload.dark === true, palette: palette });
  }
});
function __p() {
  return __theme().palette;
}
function __read(value) {
  return typeof value === "function" ? value() : value;
}
function __namedColor(value) {
  const p = __p();
  if (typeof value !== "string") return value;
  const map = {
    background: p.background,
    surface: p.surface,
    surfaceVariant: p.surfaceVariant,
    primary: p.primary,
    primaryContainer: p.primaryContainer,
    error: p.error,
    text: p.text,
    muted: p.muted,
    border: p.border,
    onPrimary: p.onPrimary,
    transparent: "transparent"
  };
  return Object.prototype.hasOwnProperty.call(map, value) ? map[value] : value;
}
function __handlerUsesEvent(fn, prop) {
  let source = "";
  try {
    source = String(fn);
  } catch (error) {
    return true;
  }
  const dot = new RegExp("\\." + prop + "\\b");
  const destructure = new RegExp("\\{\\s*" + prop + "\\b");
  return dot.test(source) || destructure.test(source);
}
function __callbackArg(fn, prop, value) {
  if (__handlerUsesEvent(fn, prop)) {
    const event = {};
    event[prop] = value;
    if (prop === "value") {
      event.text = value;
      event.target = { value: value };
    }
    return event;
  }
  return value;
}
function __resolveStyleColors(style) {
  if (!style || typeof style !== "object") return style;
  const colorKeys = ["color", "backgroundColor", "borderColor", "placeholderColor"];
  let changed = false;
  const out = {};
  for (const key of Object.keys(style)) {
    const value = style[key];
    if (colorKeys.indexOf(key) >= 0 && typeof value === "string") {
      const mapped = __namedColor(value);
      out[key] = mapped;
      if (mapped !== value) changed = true;
    } else {
      out[key] = value;
    }
  }
  return changed ? out : style;
}
function __mergeStyle(base, extra) {
  if (extra && typeof extra === "object") {
    return Object.assign({}, base, __resolveStyleColors(extra));
  }
  return base;
}
function __copyProps(node, raw, skip) {
  if (!raw) return;
  for (const key of Object.keys(raw)) {
    if (key === "children" || key === "style" || (skip && skip[key])) continue;
    const value = raw[key];
    if (value === undefined) continue;
    prop(node, key, value);
  }
}
function __defaultTextStyle() {
  const p = __p();
  return { color: p.text, fontSize: 14, lineHeight: 20 };
}
function __plainTextElement(value) {
  const node = element("text");
  bindProp(node, "style", function () { return __defaultTextStyle(); });
  insert(node, String(value));
  return node;
}
function __addChildren(parent, children, textMode) {
  if (children === undefined || children === null || typeof children === "boolean") return;
  if (Array.isArray(children)) {
    for (const child of children) __addChildren(parent, child, textMode);
    return;
  }
  if (typeof children === "function") {
    insert(parent, function () { return __normalizeChild(children(), textMode); });
    return;
  }
  if (typeof children === "string" || typeof children === "number") {
    if (textMode) {
      append(parent, text(String(children)));
    } else {
      append(parent, __plainTextElement(String(children)));
    }
    return;
  }
  append(parent, children);
}
function __normalizeChild(value, textMode) {
  if (value === undefined || value === null || typeof value === "boolean") return [];
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) {
      const normalized = __normalizeChild(item, textMode);
      if (Array.isArray(normalized)) {
        for (const child of normalized) out.push(child);
      } else if (normalized !== undefined && normalized !== null) {
        out.push(normalized);
      }
    }
    return out;
  }
  if (typeof value === "function") return __normalizeChild(value(), textMode);
  if (typeof value === "string" || typeof value === "number") {
    return textMode ? String(value) : __plainTextElement(String(value));
  }
  return value;
}
function __ui(tag, props) {
  const out = {};
  const raw = props && typeof props === "object" ? props : {};
  for (const key of Object.keys(raw)) out[key] = raw[key];
  const children = [];
  for (let i = 2; i < arguments.length; i++) children.push(arguments[i]);
  if (children.length === 1) out.children = children[0];
  else if (children.length > 1) out.children = children;
  if (typeof tag === "function") return tag(out);
  const name = String(tag);
  const comp = __components[name];
  if (comp) return comp(out);
  const box = element("view");
  bindProp(box, "style", function () { return { padding: 10 }; });
  append(box, __Text({ error: true, size: 13, children: "不支持的组件：" + name }));
  return box;
}
function __Text(props) {
  const raw = props || {};
  const node = element("text");
  const skip = { bold: 1, italic: 1, size: 1, weight: 1, color: 1, muted: 1, error: 1, align: 1, lines: 1 };
  __copyProps(node, raw, skip);
  bindProp(node, "style", function () {
    const p = __p();
    const style = { color: p.text, fontSize: 14, lineHeight: 20 };
    if (raw.color !== undefined) style.color = __namedColor(__read(raw.color));
    if (raw.muted === true) style.color = p.muted;
    if (raw.error === true) style.color = p.error;
    const extra = __read(raw.style);
    const hasExtraLineHeight = extra && typeof extra === "object" && typeof extra.lineHeight === "number";
    if (raw.size !== undefined) {
      style.fontSize = __read(raw.size);
      if (!hasExtraLineHeight) style.lineHeight = Math.round(Number(style.fontSize) * 1.45);
    }
    if (raw.weight !== undefined) style.fontWeight = __read(raw.weight);
    if (raw.bold === true) style.fontWeight = "700";
    if (raw.italic === true) style.fontStyle = "italic";
    if (raw.align !== undefined) style.textAlign = __read(raw.align);
    if (raw.lines !== undefined) style.numberOfLines = __read(raw.lines);
    return __mergeStyle(style, extra);
  });
  __addChildren(node, raw.children, true);
  return node;
}
function __View(props) {
  const raw = props || {};
  const node = element("view");
  const skip = { row: 1, wrap: 1, gap: 1, padding: 1, paddingX: 1, paddingY: 1, background: 1, radius: 1, border: 1, align: 1, justify: 1, flex: 1, width: 1, height: 1, minHeight: 1 };
  __copyProps(node, raw, skip);
  bindProp(node, "style", function () {
    const p = __p();
    const style = {};
    if (raw.row === true) style.flexDirection = "row";
    if (raw.wrap === true) style.flexWrap = "wrap";
    if (raw.gap !== undefined) style.gap = __read(raw.gap);
    if (raw.padding !== undefined) style.padding = __read(raw.padding);
    if (raw.paddingX !== undefined) style.paddingHorizontal = __read(raw.paddingX);
    if (raw.paddingY !== undefined) style.paddingVertical = __read(raw.paddingY);
    if (raw.background !== undefined) style.backgroundColor = __namedColor(__read(raw.background));
    if (raw.radius !== undefined) style.borderRadius = __read(raw.radius);
    if (raw.border === true) {
      style.borderWidth = 1;
      style.borderColor = p.border;
    }
    if (raw.align !== undefined) style.alignItems = __read(raw.align);
    if (raw.justify !== undefined) style.justifyContent = __read(raw.justify);
    if (raw.flex !== undefined) style.flex = __read(raw.flex);
    if (raw.width !== undefined) style.width = __read(raw.width);
    if (raw.height !== undefined) style.height = __read(raw.height);
    if (raw.minHeight !== undefined) style.minHeight = __read(raw.minHeight);
    const extra = __read(raw.style);
    return __mergeStyle(style, extra);
  });
  __addChildren(node, raw.children, false);
  return node;
}
function __Row(props) {
  const raw = Object.assign({}, props || {});
  if (raw.gap === undefined) raw.gap = 8;
  if (raw.align === undefined) raw.align = "center";
  raw.row = true;
  return __View(raw);
}
function __Column(props) {
  const raw = Object.assign({}, props || {});
  if (raw.gap === undefined) raw.gap = 8;
  return __View(raw);
}
function __Stack(props) {
  return __View(Object.assign({ gap: 10 }, props || {}));
}
function __Fragment(props) {
  return __View({ style: function () { return { width: "100%", gap: 8 }; }, children: (props || {}).children });
}
function __Card(props) {
  const raw = props || {};
  const node = element("view");
  const skip = { title: 1, subtitle: 1, badge: 1 };
  __copyProps(node, raw, skip);
  bindProp(node, "style", function () {
    const p = __p();
    const style = {
      width: "100%",
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 16,
      padding: 16,
      gap: 12
    };
    const extra = __read(raw.style);
    return __mergeStyle(style, extra);
  });
  insert(node, function () {
    const p = __p();
    const title = __read(raw.title);
    const subtitle = __read(raw.subtitle);
    const badge = __read(raw.badge);
    const titleNodes = [];
    if (title !== undefined && title !== null && String(title).length > 0) {
      titleNodes.push(__Text({ size: 16, weight: "700", children: String(title) }));
    }
    if (subtitle !== undefined && subtitle !== null && String(subtitle).length > 0) {
      titleNodes.push(__Text({ size: 12, muted: true, children: String(subtitle) }));
    }
    if (titleNodes.length === 0 && !badge) return [];
    const header = element("view");
    bindProp(header, "style", function () {
      return { width: "100%", flexDirection: "row", alignItems: "center", gap: 8 };
    });
    if (titleNodes.length > 0) {
      const titles = element("view");
      bindProp(titles, "style", function () { return { flex: 1, gap: 2 }; });
      for (const child of titleNodes) append(titles, child);
      append(header, titles);
    }
    if (badge) {
      const badgeBox = element("view");
      bindProp(badgeBox, "style", function () {
        const palette = __p();
        return { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: palette.primaryContainer };
      });
      const badgeText = __Text({ size: 10, weight: "600", color: function () { return __p().primary; }, children: String(badge) });
      append(badgeBox, badgeText);
      append(header, badgeBox);
    }
    return header;
  });
  __addChildren(node, raw.children, false);
  return node;
}
function __Badge(props) {
  const raw = props || {};
  const node = element("view");
  bindProp(node, "style", function () {
    const p = __p();
    return { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: p.primaryContainer };
  });
  append(node, __Text({ size: 11, weight: "600", color: function () { return __p().primary; }, children: raw.children !== undefined ? raw.children : raw.text }));
  return node;
}
function __Divider(props) {
  const raw = props || {};
  const node = element("view");
  bindProp(node, "style", function () {
    const p = __p();
    const base = raw.vertical === true
      ? { width: 1, alignSelf: "stretch", backgroundColor: p.border }
      : { width: "100%", height: 1, backgroundColor: p.border };
    return __mergeStyle(base, __read(raw.style));
  });
  return node;
}
function __Spacer(props) {
  const raw = props || {};
  const node = element("view");
  bindProp(node, "style", function () {
    const style = { flex: raw.flex === undefined ? 1 : __read(raw.flex) };
    if (raw.width !== undefined) style.width = __read(raw.width);
    if (raw.height !== undefined) style.height = __read(raw.height);
    return __mergeStyle(style, __read(raw.style));
  });
  return node;
}
function __Progress(props) {
  const raw = props || {};
  const bar = element("view");
  bindProp(bar, "style", function () {
    const p = __p();
    const base = {
      width: "100%",
      height: raw.height === undefined ? 10 : __read(raw.height),
      borderRadius: 999,
      backgroundColor: p.surfaceVariant,
      overflow: "hidden"
    };
    return __mergeStyle(base, __read(raw.style));
  });
  const fill = element("view");
  bindProp(fill, "style", function () {
    const p = __p();
    const value = Number(__read(raw.value));
    const percent = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
    const color = raw.color === undefined ? p.primary : __namedColor(__read(raw.color));
    return { width: percent + "%", height: "100%", borderRadius: 999, backgroundColor: color };
  });
  append(bar, fill);
  if (raw.children === undefined) return bar;
  const wrapper = element("view");
  bindProp(wrapper, "style", function () { return { width: "100%", gap: 6 }; });
  append(wrapper, bar);
  __addChildren(wrapper, raw.children, false);
  return wrapper;
}
function __Checkbox(props) {
  const raw = props || {};
  const local = signal(undefined);
  const hasOnChange = typeof raw.onChange === "function";
  const isChecked = function () {
    const current = local();
    if (current !== undefined) return Boolean(current);
    return Boolean(__read(raw.checked));
  };
  const toggle = function () {
    const next = !isChecked();
    if (hasOnChange) {
      raw.onChange(__callbackArg(raw.onChange, "checked", next));
    } else {
      local.set(next);
    }
  };
  const row = element("view");
  prop(row, "role", "checkbox");
  prop(row, "onPress", toggle);
  prop(row, "activeStyle", { opacity: 0.7 });
  bindProp(row, "accessibilityState", function () { return { checked: isChecked() }; });
  bindProp(row, "style", function () {
    return { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 };
  });
  const box = element("view");
  bindProp(box, "style", function () {
    const p = __p();
    const checked = isChecked();
    return {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: checked ? p.primary : p.border,
      backgroundColor: checked ? p.primary : "transparent",
      alignItems: "center",
      justifyContent: "center"
    };
  });
  insert(box, function () {
    if (!isChecked()) return [];
    return [__Text({ style: function () { return { color: __p().onPrimary, fontSize: 13, fontWeight: "700", lineHeight: 15 }; }, children: "✓" })];
  });
  append(row, box);
  const labelContent = raw.children !== undefined ? raw.children : raw.label;
  if (labelContent !== undefined) {
    append(row, __Text({ style: function () { return { flex: 1 }; }, size: 14, children: labelContent }));
  }
  return row;
}
function __chartData(raw) {
  const source = __read(raw.data);
  if (!Array.isArray(source)) return [];
  return source.map(function (item, index) {
    const name = item && item.name !== undefined ? String(item.name) : String(index + 1);
    const value = Number(item && item.value !== undefined ? item.value : 0);
    return { name: name, value: Number.isFinite(value) ? value : 0 };
  });
}
function __barChart(data, p, raw) {
  const wrap = element("view");
  bindProp(wrap, "style", function () { return { width: "100%", flexDirection: "row", alignItems: "flex-start", gap: 6 }; });
  let max = 1;
  for (const item of data) {
    if (item.value > max) max = item.value;
  }
  const color = raw.color === undefined ? p.primary : __namedColor(__read(raw.color));
  for (const item of data) {
    const height = Math.max(4, Math.round((Math.max(0, item.value) / max) * 130));
    const column = element("view");
    bindProp(column, "style", function () { return { flex: 1, alignItems: "center", gap: 4 }; });
    const track = element("view");
    bindProp(track, "style", function () { return { width: "100%", height: 140, justifyContent: "flex-end", alignItems: "center" }; });
    const bar = element("view");
    bindProp(bar, "style", function () {
      return { width: "58%", height: height, borderRadius: 6, backgroundColor: color };
    });
    append(track, bar);
    append(column, track);
    append(column, __Text({ size: 10, muted: true, align: "center", children: item.name }));
    append(column, __Text({ size: 11, weight: "600", align: "center", children: String(item.value) }));
    append(wrap, column);
  }
  return wrap;
}
function __lineChart(data, p, raw) {
  const wrap = element("view");
  bindProp(wrap, "style", function () { return { width: "100%", gap: 6 }; });
  let max = 1;
  for (const item of data) {
    if (item.value > max) max = item.value;
  }
  const canvas = component(Canvas, {
    style: { width: "100%", height: 170, borderRadius: 12, backgroundColor: p.surfaceVariant },
    draw: function (cx, size) {
      const palette = __p();
      const left = 12;
      const right = 12;
      const top = 14;
      const bottom = 14;
      const w = Math.max(1, size.width - left - right);
      const h = Math.max(1, size.height - top - bottom);
      cx.strokeStyle = palette.border;
      cx.lineWidth = 1;
      for (let row = 0; row <= 3; row++) {
        const y = top + (h * row) / 3;
        cx.beginPath();
        cx.moveTo(left, y);
        cx.lineTo(left + w, y);
        cx.stroke();
      }
      if (data.length === 0) return;
      cx.strokeStyle = palette.primary;
      cx.lineWidth = 2;
      cx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = data.length === 1 ? left + w / 2 : left + (w * i) / (data.length - 1);
        const y = top + h - (h * Math.max(0, data[i].value)) / max;
        if (i === 0) cx.moveTo(x, y);
        else cx.lineTo(x, y);
      }
      cx.stroke();
      for (let i = 0; i < data.length; i++) {
        const x = data.length === 1 ? left + w / 2 : left + (w * i) / (data.length - 1);
        const y = top + h - (h * Math.max(0, data[i].value)) / max;
        cx.fillStyle = palette.primary;
        cx.beginPath();
        cx.arc(x, y, 3, 0, Math.PI * 2);
        cx.fill();
      }
    }
  });
  append(wrap, canvas);
  const labels = element("view");
  bindProp(labels, "style", function () { return { width: "100%", flexDirection: "row" }; });
  for (const item of data) {
    append(labels, __Text({ style: function () { return { flex: 1 }; }, size: 10, muted: true, align: "center", children: item.name + " " + item.value }));
  }
  append(wrap, labels);
  return wrap;
}
function __pieChart(data, p, raw) {
  const wrap = element("view");
  bindProp(wrap, "style", function () { return { width: "100%", gap: 10 }; });
  let total = 0;
  for (const item of data) total += Math.max(0, item.value);
  const colors = [p.primary, "#22C55E", "#F59E0B", p.error, "#06B6D4", "#A855F7"];
  const donut = String(__read(raw.type) || "").toLowerCase() === "donut";
  const canvas = component(Canvas, {
    style: { width: "100%", height: 190, borderRadius: 12, backgroundColor: p.surfaceVariant },
    draw: function (cx, size) {
      const palette = __p();
      const centerX = size.width / 2;
      const centerY = size.height / 2;
      const radius = Math.min(size.width, size.height) * 0.34;
      if (total <= 0) {
        cx.strokeStyle = palette.border;
        cx.lineWidth = 18;
        cx.beginPath();
        cx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        cx.stroke();
        return;
      }
      let start = -Math.PI / 2;
      for (let i = 0; i < data.length; i++) {
        const value = Math.max(0, data[i].value);
        if (value <= 0) continue;
        const angle = (value / total) * Math.PI * 2;
        cx.beginPath();
        cx.moveTo(centerX, centerY);
        cx.arc(centerX, centerY, radius, start, start + angle);
        cx.closePath();
        cx.fillStyle = colors[i % colors.length];
        cx.fill();
        start += angle;
      }
      if (donut) {
        cx.beginPath();
        cx.arc(centerX, centerY, radius * 0.56, 0, Math.PI * 2);
        cx.fillStyle = palette.surfaceVariant;
        cx.fill();
      }
    }
  });
  append(wrap, canvas);
  const legend = element("view");
  bindProp(legend, "style", function () { return { width: "100%", gap: 6 }; });
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    const row = element("view");
    bindProp(row, "style", function () { return { width: "100%", flexDirection: "row", gap: 8, alignItems: "center" }; });
    const dot = element("view");
    const dotColor = colors[i % colors.length];
    bindProp(dot, "style", function () { return { width: 10, height: 10, borderRadius: 5, backgroundColor: dotColor }; });
    append(row, dot);
    append(row, __Text({ style: function () { return { flex: 1 }; }, size: 12, children: item.name }));
    append(row, __Text({ size: 12, weight: "600", children: String(item.value) }));
    append(legend, row);
  }
  append(wrap, legend);
  return wrap;
}
function __Chart(props) {
  const raw = props || {};
  const node = element("view");
  bindProp(node, "style", function () { return { width: "100%", gap: 8 }; });
  insert(node, function () {
    const p = __p();
    const data = __chartData(raw);
    const type = String(__read(raw.type) || "bar").toLowerCase();
    if (type === "line") return __lineChart(data, p, raw);
    if (type === "pie" || type === "donut") return __pieChart(data, p, raw);
    return __barChart(data, p, raw);
  });
  return node;
}
function __Input(props) {
  const raw = props || {};
  const node = element("input");
  const skip = { value: 1, placeholder: 1, onChange: 1, label: 1 };
  __copyProps(node, raw, skip);
  const external = function () {
    const value = __read(raw.value);
    return value === undefined || value === null ? undefined : String(value);
  };
  const controlled = typeof raw.onChange === "function" && raw.value !== undefined;
  const local = signal(external() !== undefined ? external() : "");
  const value = function () {
    const ext = external();
    return controlled && ext !== undefined ? ext : local();
  };
  const onChange = function (event) {
    const next = typeof event === "string"
      ? event
      : event && typeof event.value === "string"
        ? event.value
        : event && typeof event.text === "string"
          ? event.text
          : event && event.target && typeof event.target.value === "string"
            ? event.target.value
            : "";
    if (!controlled) local.set(next);
    if (typeof raw.onChange === "function") raw.onChange(__callbackArg(raw.onChange, "value", next));
  };
  prop(node, "value", value);
  prop(node, "placeholder", raw.placeholder === undefined ? "" : String(__read(raw.placeholder)));
  prop(node, "onChange", onChange);
  bindProp(node, "style", function () {
    const p = __p();
    const style = {
      backgroundColor: p.surfaceVariant,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: p.text,
      placeholderColor: p.muted,
      fontSize: 14
    };
    const extra = __read(raw.style);
    return __mergeStyle(style, extra);
  });
  if (raw.label === undefined) return node;
  const wrapper = element("view");
  bindProp(wrapper, "style", function () { return { width: "100%", gap: 6 }; });
  append(wrapper, __Text({ size: 12, muted: true, children: raw.label }));
  append(wrapper, node);
  return wrapper;
}
function __Button(props) {
  const raw = props || {};
  const busy = signal(false);
  const error = signal("");
  const variant = function () {
    return String(__read(raw.variant) || "primary");
  };
  const onPress = function () {
    if (busy() || __read(raw.disabled) === true) return;
    if (typeof raw.onPress === "function") {
      try {
        raw.onPress();
      } catch (err) {
        error.set(String(err && err.message ? err.message : err));
      }
    }
    const action = __read(raw.action);
    if (action === undefined || action === null || String(action).length === 0) return;
    busy.set(true);
    error.set("");
    const args = { action: String(action) };
    const payload = raw.payload === undefined ? undefined : __read(raw.payload);
    if (payload !== undefined) args.payload = payload;
    host.call("ui.action", args).then(function (result) {
      if (result && result.ok === false) error.set(String(result.message || "操作失败"));
    }).catch(function (err) {
      error.set(String(err && err.message ? err.message : err));
    }).finally(function () {
      busy.set(false);
    });
  };
  const button = element("view");
  prop(button, "role", "button");
  prop(button, "onPress", onPress);
  prop(button, "activeStyle", { opacity: 0.7 });
  bindProp(button, "style", function () {
    const p = __p();
    const kind = variant();
    const background = kind === "secondary" ? p.surfaceVariant : kind === "danger" ? p.error : p.primary;
    const style = {
      alignSelf: raw.fullWidth === true ? "stretch" : "flex-start",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 16,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: background,
      opacity: __read(raw.disabled) === true ? 0.5 : 1
    };
    const extra = __read(raw.style);
    return __mergeStyle(style, extra);
  });
  const labelContent = function () {
    const value = raw.children === undefined ? "按钮" : raw.children;
    const resolved = typeof value === "function" ? value() : value;
    if (busy()) return "处理中…";
    return resolved === undefined || resolved === null ? "" : resolved;
  };
  append(button, __Text({
    style: function () {
      const p = __p();
      const kind = variant();
      const color = kind === "secondary" ? p.text : kind === "danger" ? "#FFFFFF" : p.onPrimary;
      return { color: color, fontSize: 14, fontWeight: "600", lineHeight: 20 };
    },
    children: labelContent
  }));
  const outer = element("view");
  bindProp(outer, "style", function () { return { width: raw.fullWidth === true ? "100%" : "auto", gap: 4 }; });
  append(outer, button);
  insert(outer, function () {
    if (!error()) return [];
    return [__Text({ error: true, size: 11, children: error() })];
  });
  return outer;
}
function __ImageComp(props) {
  const raw = props || {};
  const node = element("image");
  const skip = { width: 1, height: 1, radius: 1 };
  __copyProps(node, raw, skip);
  bindProp(node, "style", function () {
    const style = {};
    if (raw.width !== undefined) style.width = __read(raw.width);
    if (raw.height !== undefined) style.height = __read(raw.height);
    if (raw.radius !== undefined) style.borderRadius = __read(raw.radius);
    const extra = __read(raw.style);
    return __mergeStyle(style, extra);
  });
  return node;
}
const __components = {
  View: __View,
  Text: __Text,
  Row: __Row,
  Column: __Column,
  Stack: __Stack,
  Fragment: __Fragment,
  Card: __Card,
  Badge: __Badge,
  Divider: __Divider,
  Spacer: __Spacer,
  Progress: __Progress,
  Checkbox: __Checkbox,
  Chart: __Chart,
  Input: __Input,
  Button: __Button,
  Image: __ImageComp
};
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
  __addChildren(inner, content, false);
  append(outer, inner);
  return outer;
}
"""
}
