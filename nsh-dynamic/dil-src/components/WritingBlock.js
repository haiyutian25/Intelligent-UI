/* ChatGPT Intelligent UI 通用组件：WritingBlock
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 * 本地适配：右上角提供复制 / 编辑按钮，编辑态使用多行 textarea，可直接修改正文并复制当前内容。
 */
__registerDilComponent("WritingBlock", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region WritingBlock.dil.tsx
    function WritingBlock({ children, content, recipient, cc, bcc, subject, variant }) {
      const initialBody = content ?? children ?? "";
      const [text, setText] = DIL.useState(initialBody);
      const [editing, setEditing] = DIL.useState(false);
      const [copied, setCopied] = DIL.useState(false);
      const lastProp = DIL.useRef(initialBody);
      DIL.useEffect(
        function () {
          if (!editing && lastProp.current !== initialBody) {
            lastProp.current = initialBody;
            setText(initialBody);
          }
        },
        [initialBody, editing],
      );
      const body = text === undefined || text === null ? "" : String(text);
      const hasEmailFields = variant === "email" && (recipient || cc || bcc || subject);
      const copyText = () => {
        GenUI.dispatchAction({ type: "copy_text", payload: { text: body } });
        setCopied(true);
      };
      const toggleEdit = () => {
        if (editing) {
          setEditing(false);
        } else {
          setCopied(false);
          setEditing(true);
        }
      };
      const emailField = (label, value) =>
        value
          ? __dil.jsx(
              "col",
              { gap: 1 },
              __dil.jsx("text", { color: "secondary", size: "sm", weight: "medium" }, label),
              __dil.jsx("text", { weight: "semibold" }, value),
            )
          : null;
      const actionButton = (label, ariaLabel, onClick) =>
        __dil.jsx(
          "pressable",
          {
            padding: { x: 2, y: 1 },
            radius: "full",
            background: "surface-tertiary",
            border: 1,
            borderColor: "default",
            ariaLabel: ariaLabel,
            onClick: onClick,
          },
          __dil.jsx("text", { size: "xs", weight: "medium", color: "secondary" }, label),
        );
      return __dil.jsx(
        "card",
        { size: "full" },
        __dil.jsx(
          "col",
          { gap: 2 },
          __dil.jsx(
            "row",
            { align: "center", justify: "space-between", gap: 2, width: "100%" },
            __dil.jsx("title", null, hasEmailFields ? "Email" : "Writing Block"),
            __dil.jsx(
              "row",
              { align: "center", gap: 1 },
              actionButton(copied ? "已复制" : "复制", "复制", copyText),
              actionButton(editing ? "✓ 完成" : "✎ 编辑", editing ? "完成编辑" : "编辑", toggleEdit),
            ),
          ),
          hasEmailFields
            ? __dil.jsx(
                __dil.Fragment,
                null,
                emailField("To", recipient),
                emailField("Cc", cc),
                emailField("Bcc", bcc),
                emailField("Subject", subject),
                __dil.jsx("divider", null),
              )
            : null,
          editing
            ? __dil.jsx("textarea", {
                value: body,
                rows: 6,
                autoFocus: true,
                placeholder: "输入写作内容…",
                onChange: function (value) {
                  setText(value);
                  if (copied) setCopied(false);
                },
              })
            : __dil.jsx("text", { preserveWhitespace: true }, body),
        ),
      );
    }

    //#endregion
    return WritingBlock;
  })();
  return __dilDefaultExport;
});
