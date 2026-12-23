/* ChatGPT Intelligent UI 通用组件：ArticlePreview
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("ArticlePreview", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region shared.dil.ts
    function hasImageSource(image) {
      return Boolean(image?.content_url || image?.thumbnail_url);
    }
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
    //#region ArticlePreview.dil.tsx
    function ArticlePreview(props) {
      const { state, resolutionComplete } = useResolvedComponentResult("ArticlePreview", props);
      const image = state?.image;
      const hero = hasImageSource(image)
        ? /* @__PURE__ */ __dil.jsx("search-image", {
            searchImage: image ?? void 0,
            alt: "",
            width: "100%",
            aspectRatio: "16:9",
            fit: "cover",
            radius: "none",
            attributionOverlay: false,
            hideOnFailure: true,
          })
        : !resolutionComplete
          ? /* @__PURE__ */ __dil.jsx("box", {
              width: "100%",
              aspectRatio: "16:9",
              background: "surface-tertiary",
            })
          : null;
      return /* @__PURE__ */ __dil.jsx(
        "col",
        {
          width: "100%",
          maxWidth: 300,
          padding: 0,
          radius: 24,
          background: "#373739",
          clip: true,
          disableAutoSpacing: true,
          gap: 0,
        },
        hero,
        /* @__PURE__ */ __dil.jsx(
          "col",
          {
            width: "100%",
            padding: {
              x: 5,
              y: 3,
            },
            gap: 0,
            disableAutoSpacing: true,
          },
          /* @__PURE__ */ __dil.jsx(
            "text",
            {
              color: "#ffffff",
              size: "md",
              weight: "medium",
              lineHeight: 22,
              maxLines: 2,
            },
            state?.title ?? props.title,
          ),
          /* @__PURE__ */ __dil.jsx(
            "text",
            {
              color: "#b7b7b9",
              size: "xs",
              lineHeight: 18,
              maxLines: 1,
              truncate: true,
            },
            state?.subtitle ?? props.subtitle,
          ),
        ),
      );
    }

    //#endregion
    return ArticlePreview;
  })();
  return __dilDefaultExport;
});
