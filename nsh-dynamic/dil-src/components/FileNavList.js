/* ChatGPT Intelligent UI 通用组件：FileNavList
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("FileNavList", function (DIL, GenUI, __dil) {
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
    //#region FileNavList.dil.tsx
    function ResolvedFileNavList({ componentKey, items }) {
      const isSm = DIL.useBreakpoint("sm");
      return /* @__PURE__ */ __dil.jsx(
        "row",
        {
          gap: 2,
          width: "100%",
          wrap: "wrap",
        },
        items.map((item) =>
          /* @__PURE__ */ __dil.jsx(
            "pressable",
            {
              ariaLabel: item.name,
              key: item.id + ":" + item.item_index,
              onClick: () =>
                GenUI.dispatchAction({
                  handler: "client",
                  type: "open_file_navlist_item",
                  payload: {
                    component_key: componentKey,
                    item_index: item.item_index,
                  },
                }),
              width: isSm ? 320 : 205,
            },
            /* @__PURE__ */ __dil.jsx(
              "card",
              {
                background: "surface-primary",
                padding: 2.5,
                width: "100%",
              },
              /* @__PURE__ */ __dil.jsx(
                "row",
                {
                  align: "center",
                  gap: 2,
                  minWidth: 0,
                  width: "100%",
                  wrap: "nowrap",
                },
                /* @__PURE__ */ __dil.jsx(
                  "box",
                  {
                    align: "center",
                    ariaHidden: true,
                    flex: "0 0 auto",
                    height: 40,
                    justify: "center",
                    width: 40,
                  },
                  /* @__PURE__ */ __dil.jsx("icon", {
                    color: "secondary",
                    name: "document",
                    size: "2xl",
                  }),
                ),
                /* @__PURE__ */ __dil.jsx(
                  "col",
                  {
                    flex: 1,
                    gap: 0.5,
                    minWidth: 0,
                  },
                  /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      maxLines: 1,
                      size: "sm",
                      truncate: true,
                      weight: "semibold",
                    },
                    item.name,
                  ),
                  /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      maxLines: 1,
                      size: "sm",
                      truncate: true,
                    },
                    item.description,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }
    function FileNavList(props) {
      const hideInaccessibleFiles = DIL.useAppData((appData) => appData.opGenui?.hideInaccessibleFiles === true);
      const { resolutionComplete, state } = useResolvedComponentResult("FileNavList", props);
      if (!state) return resolutionComplete ? null : /* @__PURE__ */ __dil.jsx("loading", { label: "Loading files" });
      const items =
        state.items
          ?.map((item, item_index) => ({
            ...item,
            item_index,
          }))
          .filter(
            (item) => item.id && item.name && item.is_actionable && (!hideInaccessibleFiles || item.safe_file_url),
          ) ?? [];
      if (items.length === 0) return null;
      return /* @__PURE__ */ __dil.jsx(ResolvedFileNavList, {
        componentKey: props.__resolutionId ?? componentDataKey("FileNavList", props),
        items,
      });
    }

    //#endregion
    return FileNavList;
  })();
  return __dilDefaultExport;
});
