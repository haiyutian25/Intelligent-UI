/* ChatGPT Intelligent UI 通用组件：WritingBlock
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("WritingBlock", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region WritingBlock.dil.tsx
    function WritingBlock({ children, content, recipient, cc, bcc, subject, variant }) {
      const body = content ?? children;
      const hasEmailFields = variant === "email" && (recipient || cc || bcc || subject);
      return /* @__PURE__ */ __dil.jsx(
        "card",
        { size: "full" },
        /* @__PURE__ */ __dil.jsx(
          "col",
          { gap: 2 },
          hasEmailFields
            ? /* @__PURE__ */ __dil.jsx(
                __dil.Fragment,
                null,
                recipient
                  ? /* @__PURE__ */ __dil.jsx(
                      "col",
                      { gap: 1 },
                      /* @__PURE__ */ __dil.jsx(
                        "text",
                        {
                          color: "secondary",
                          size: "sm",
                          weight: "medium",
                        },
                        "To",
                      ),
                      /* @__PURE__ */ __dil.jsx("text", { weight: "semibold" }, recipient),
                    )
                  : null,
                cc
                  ? /* @__PURE__ */ __dil.jsx(
                      "col",
                      { gap: 1 },
                      /* @__PURE__ */ __dil.jsx(
                        "text",
                        {
                          color: "secondary",
                          size: "sm",
                          weight: "medium",
                        },
                        "Cc",
                      ),
                      /* @__PURE__ */ __dil.jsx("text", { weight: "semibold" }, cc),
                    )
                  : null,
                bcc
                  ? /* @__PURE__ */ __dil.jsx(
                      "col",
                      { gap: 1 },
                      /* @__PURE__ */ __dil.jsx(
                        "text",
                        {
                          color: "secondary",
                          size: "sm",
                          weight: "medium",
                        },
                        "Bcc",
                      ),
                      /* @__PURE__ */ __dil.jsx("text", { weight: "semibold" }, bcc),
                    )
                  : null,
                subject
                  ? /* @__PURE__ */ __dil.jsx(
                      "col",
                      { gap: 1 },
                      /* @__PURE__ */ __dil.jsx(
                        "text",
                        {
                          color: "secondary",
                          size: "sm",
                          weight: "medium",
                        },
                        "Subject",
                      ),
                      /* @__PURE__ */ __dil.jsx("text", { weight: "semibold" }, subject),
                    )
                  : null,
                /* @__PURE__ */ __dil.jsx("divider", null),
              )
            : /* @__PURE__ */ __dil.jsx("title", null, "Writing Block"),
          /* @__PURE__ */ __dil.jsx("text", { preserveWhitespace: true }, body),
        ),
      );
    }

    //#endregion
    return WritingBlock;
  })();
  return __dilDefaultExport;
});
