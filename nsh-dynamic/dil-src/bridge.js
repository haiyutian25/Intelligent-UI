/* 在外层聊天 NSH VM 内解释并渲染模型 ```nsh 程序（由 Sval 解释执行，不经过 eval / new Function）。 */

const __dilProgramCache = new Map();
const __DIL_PROGRAM_CACHE_LIMIT = 48;

function __dilGenUIForBlock(blockId) {
  const call = function (action, payload) {
    return __dilHostAction(action, payload, blockId);
  };
  return {
    dispatchAction: function (action) {
      let type = action;
      let payload = undefined;
      if (action && typeof action === "object") {
        type = action.type || action.action || action.name || "action";
        payload = action.payload !== undefined ? action.payload : action;
      }
      return call(type || "action", payload).then(function () {
        return { status: "error", statusMessage: "本地模式：动作已转交宿主处理" };
      });
    },
    dispatchWidgetAction: function (action) {
      return this.dispatchAction(action);
    },
    issueNewTurn: function (prompt) {
      call("issue_new_turn", { prompt: prompt });
      return Promise.resolve({ status: "success" });
    },
    openUrl: function (url) {
      call("open_url", { url: String(url) });
      return Promise.resolve({ ok: true });
    },
    openEntityDetail: function (category, value, options) {
      call("open_entity_detail", { category: category, value: value, options: options });
      return Promise.resolve({ ok: true });
    },
    openImageLightbox: function (images, index) {
      call("open_image_lightbox", { images: images, index: index });
      return Promise.resolve({ ok: true });
    },
    refresh: function () {
      call("refresh", {});
      return Promise.resolve({ status: "error", statusMessage: "本地模式不支持服务端刷新" });
    },
    refreshWidget: function (payload) {
      return this.refresh(payload);
    },
    startDictationWithDeferredTurn: function (session, metadata) {
      call("start_dictation", { session: session, metadata: metadata });
      return Promise.resolve({ ok: true });
    },
    logEvent: function () {
      return undefined;
    },
  };
}

function __dilErrorNode(title, error) {
  const node = element("view");
  bindProp(node, "style", function () {
    return {
      width: "100%",
      backgroundColor: __dilColor("danger", "background"),
      borderWidth: 1,
      borderColor: __dilColor("danger-solid", "background"),
      borderRadius: 8,
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 10,
      paddingBottom: 10,
      gap: 4,
    };
  });
  const head = element("text");
  bindProp(head, "style", function () {
    return { fontSize: 12, lineHeight: 17, fontWeight: "600", color: __dilColor("danger", "text") };
  });
  append(head, text(String(title)));
  append(node, head);
  const body = element("text");
  bindProp(body, "style", function () {
    return { fontSize: 11, lineHeight: 16, color: __dilColor("danger", "text") };
  });
  const detail = error && error.message ? error.message : String(error);
  append(body, text(String(detail)));
  append(node, body);
  return node;
}

function __dilProgramAst(source) {
  let ast = __dilProgramCache.get(source);
  if (ast) return ast;
  if (__dilProgramCache.size >= __DIL_PROGRAM_CACHE_LIMIT) {
    const first = __dilProgramCache.keys().next();
    if (!first.done) __dilProgramCache.delete(first.value);
  }
  const parser = new Sval({ ecmaVer: "latest", sandBox: true });
  ast = parser.parse(source);
  __dilProgramCache.set(source, ast);
  return ast;
}

function __dilRootHasOwnPadding(content) {
  if (!content || typeof content !== "object") return false;
  if (Array.isArray(content)) {
    return content.length > 0 && content.every(function (item) { return __dilRootHasOwnPadding(item); });
  }
  if (content.__dilVNode) {
    if (content.kind === "fragment") {
      return __dilRootHasOwnPadding(content.children);
    }
    if (content.kind === "element") {
      if (content.tag === "card") return true;
      const p = content.props || {};
      if (p.padding !== undefined && p.padding !== null && p.padding !== 0) return true;
      if (p.paddingTop !== undefined || p.paddingBottom !== undefined || p.paddingLeft !== undefined || p.paddingRight !== undefined) return true;
      if (p.paddingHorizontal !== undefined || p.paddingVertical !== undefined) return true;
      return false;
    }
  }
  return false;
}

function __dilRenderProgram(blockId, program) {
  const id = String(blockId || "nsh");
  const code = typeof program === "string" ? program : "";
  const outer = element("view");
  prop(outer, "style", { width: "100%" });
  if (!code.trim()) {
    return outer;
  }
  __dilBeginRoot("block:" + id);
  let content;
  try {
    const source = "exports.__root = (function () {\n" + code + "\n})();";
    const sval = new Sval({ ecmaVer: "latest", sandBox: true });
    sval.import({
      DIL: DIL,
      GenUI: __dilGenUIForBlock(id),
      __ui: __ui,
      console: console,
    });
    sval.run(__dilProgramAst(source));
    content = sval.exports.__root;
  } catch (error) {
    console.warn("DIL program interpret failed: " + id, error);
    return __dilErrorNode("动态界面执行失败", error);
  }
  try {
    if (content && content.__dilVNode) {
      __dilAttachChildren(outer, content, null);
    } else if (Array.isArray(content)) {
      __dilAttachChildren(outer, content, null);
    } else if (typeof content === "string" || typeof content === "number") {
      append(outer, __dilPlainText(String(content)));
    } else if (content !== undefined && content !== null && content !== false) {
      append(outer, __dilPlainText(String(content)));
    }
  } catch (error) {
    console.warn("DIL program render failed: " + id, error);
    return __dilErrorNode("动态界面渲染失败", error);
  }
  if (!__dilRootHasOwnPadding(content)) {
    const padded = element("view");
    prop(padded, "style", { width: "100%", padding: 8 });
    append(padded, outer);
    return padded;
  }
  return outer;
}

const __dilRuntimeExports = {
  renderProgram: __dilRenderProgram,
  setTheme: __dilSetTheme,
};
