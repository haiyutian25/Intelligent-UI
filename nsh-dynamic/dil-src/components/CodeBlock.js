/* ChatGPT Intelligent UI 通用组件：CodeBlock
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("CodeBlock", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region CodeBlock.dil.tsx
    function CodeBlock({ content, language }) {
      return /* @__PURE__ */ __dil.jsx(
        "card",
        { size: "full" },
        /* @__PURE__ */ __dil.jsx(
          "col",
          { gap: 2 },
          /* @__PURE__ */ __dil.jsx(
            "text",
            {
              color: "secondary",
              size: "sm",
              weight: "medium",
            },
            language ?? "code",
          ),
          /* @__PURE__ */ __dil.jsx(
            "box",
            {
              background: "surface-secondary",
              padding: 3,
              radius: "md",
            },
            /* @__PURE__ */ __dil.jsx(
              "text",
              {
                preserveWhitespace: true,
                size: "sm",
              },
              content,
            ),
          ),
        ),
      );
    }

    //#endregion
    return CodeBlock;
  })();
  return __dilDefaultExport;
});
