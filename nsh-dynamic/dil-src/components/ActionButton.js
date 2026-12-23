/* ChatGPT Intelligent UI 通用组件：ActionButton
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("ActionButton", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region ActionButton.dil.tsx
    function ActionButton({ variant, style = "icon", revealOnHover = false }) {
      const isMobile = DIL.useIsMobile();
      if (variant !== "share" || !["icon", "icon-text"].includes(style)) return null;
      const label = "Share";
      const onClick = () => {};
      if (style === "icon-text")
        return /* @__PURE__ */ __dil.jsx(
          "button",
          {
            color: "secondary",
            size: "sm",
            variant: "soft",
            onClick,
          },
          /* @__PURE__ */ __dil.jsx("icon", {
            name: "share",
            size: "sm",
          }),
          label,
        );
      return /* @__PURE__ */ __dil.jsx(
        "pressable",
        {
          align: "center",
          ariaLabel: label,
          justify: "center",
          minSize: 32,
          onClick,
          revealOnHover: revealOnHover && !isMobile,
          padding: 0,
          radius: "full",
          size: 32,
          tooltip: label,
          variant: "ghost",
        },
        /* @__PURE__ */ __dil.jsx("icon", {
          color: "secondary",
          name: "share",
          size: "sm",
        }),
      );
    }

    //#endregion
    return ActionButton;
  })();
  return __dilDefaultExport;
});
