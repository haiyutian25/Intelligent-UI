/* ChatGPT Intelligent UI 通用组件：CodeCite
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("CodeCite", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region shared.dil.ts
    function useResolvedComponentResult(componentName, props) {
      const opGenui = DIL.useAppData((appData) => appData.opGenui);
      if (props.__state !== void 0)
        return {
          status: "resolved",
          resolutionComplete: true,
          state: props.__state,
        };
      const key = componentDataKey(componentName, props);
      const result =
        (typeof props.__resolutionId === "string" ? opGenui?.componentResults?.[props.__resolutionId] : void 0) ??
        opGenui?.componentResults?.[key];
      if (isComponentResultEnvelope(result)) {
        if (result.status === "pending")
          return {
            status: "pending",
            resolutionComplete: false,
            state: void 0,
          };
        return result.status === "resolved"
          ? {
              status: "resolved",
              resolutionComplete: true,
              state: result.state,
            }
          : {
              status: "failed",
              resolutionComplete: true,
              state: void 0,
            };
      }
      const legacyState = opGenui?.componentData?.[key];
      if (legacyState !== void 0)
        return {
          status: "resolved",
          resolutionComplete: true,
          state: legacyState,
        };
      if (opGenui?.componentResults !== void 0)
        return {
          status: "failed",
          resolutionComplete: true,
          state: void 0,
        };
      if (opGenui?.componentData !== void 0)
        return {
          status: "resolved",
          resolutionComplete: true,
          state: void 0,
        };
      return {
        status: "pending",
        resolutionComplete: false,
        state: void 0,
      };
    }
    function isComponentResultEnvelope(value) {
      if (typeof value !== "object" || value == null || Array.isArray(value)) return false;
      const result = value;
      if (result.status === "pending") return true;
      if (result.status === "resolved")
        return typeof result.state === "object" && result.state != null && !Array.isArray(result.state);
      return (
        result.status === "failed" &&
        (result.code === "component_unavailable" ||
          result.code === "tool_failed" ||
          result.code === "invalid_tool_result") &&
        typeof result.retryable === "boolean"
      );
    }
    function componentDataKey(componentName, props) {
      return JSON.stringify([componentName, normalizeComponentProps(props)]);
    }
    function normalizeComponentProps(props) {
      const normalized = {};
      for (const key of Object.keys(props).sort()) {
        if (key === "__resolutionId" || key === "__state" || key === "children" || key === "fallback") continue;
        const value = normalizeComponentValue(props[key]);
        if (value !== void 0) normalized[key] = value;
      }
      return normalized;
    }
    function normalizeComponentValue(value) {
      if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string")
        return value;
      if (Array.isArray(value)) return value.map(normalizeComponentValue);
      if (typeof value === "object") {
        const normalized = {};
        for (const key of Object.keys(value).sort()) {
          const nestedValue = normalizeComponentValue(value[key]);
          if (nestedValue !== void 0) normalized[key] = nestedValue;
        }
        return normalized;
      }
    }

    //#endregion
    //#region CodeCite.dil.tsx
    function ResolvedCodeCite({ componentKey, state }) {
      const isMobile = DIL.useIsMobile();
      const [hovered, setHovered] = DIL.useState(false);
      const label = state.display_label;
      const openCitation = () =>
        GenUI.dispatchAction({
          handler: "client",
          type: "open_coding_citation",
          payload: { component_key: componentKey },
        });
      return /* @__PURE__ */ __dil.jsx(
        "popover",
        {
          hoverOpenDelay: 0,
          showOnHover: true,
        },
        /* @__PURE__ */ __dil.jsx(
          "popover-trigger",
          { onClick: openCitation },
          /* @__PURE__ */ __dil.jsx(
            "badge",
            {
              color: hovered
                ? {
                    light: "#e8e8e8",
                    dark: "gray-300",
                  }
                : {
                    light: "gray-75",
                    dark: "gray-400",
                  },
              onHover: setHovered,
              padding: {
                x: 1,
                y: 1,
              },
              size: "sm",
              variant: "soft",
              weight: "normal",
            },
            /* @__PURE__ */ __dil.jsx(
              "row",
              {
                align: "center",
                ariaLabel: label,
                role: "img",
              },
              /* @__PURE__ */ __dil.jsx("icon", {
                color: "secondary",
                name: "file-code",
                size: "md",
              }),
            ),
          ),
        ),
        /* @__PURE__ */ __dil.jsx(
          "popover-content",
          {
            align: "start",
            side: "bottom",
            sideOffset: 4,
          },
          /* @__PURE__ */ __dil.jsx(
            "col",
            {
              gap: 3,
              maxWidth: "100%",
              padding: 3,
              width: isMobile ? "100%" : 324,
            },
            /* @__PURE__ */ __dil.jsx(
              "pressable",
              {
                ariaLabel: label,
                gap: 2,
                onClick: openCitation,
              },
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  color: "secondary",
                  size: "xs",
                  weight: "medium",
                },
                state.preview_label,
              ),
              /* @__PURE__ */ __dil.jsx("divider", null),
              /* @__PURE__ */ __dil.jsx(
                "box",
                {
                  background: "surface-tertiary",
                  padding: 2,
                  radius: "md",
                },
                /* @__PURE__ */ __dil.jsx("code", null, state.highlighted_text),
              ),
            ),
          ),
        ),
      );
    }
    function CodeCite(props) {
      const { resolutionComplete, state } = useResolvedComponentResult("CodeCite", props);
      if (!state)
        return resolutionComplete ? null : /* @__PURE__ */ __dil.jsx("loading", { label: "Loading code citation" });
      return state.highlighted_text
        ? /* @__PURE__ */ __dil.jsx(ResolvedCodeCite, {
            componentKey: props.__resolutionId ?? componentDataKey("CodeCite", props),
            state,
          })
        : null;
    }

    //#endregion
    return CodeCite;
  })();
  return __dilDefaultExport;
});
