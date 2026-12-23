/* ChatGPT Intelligent UI 通用组件：OpGenuiResolvedComponentBoundary
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("OpGenuiResolvedComponentBoundary", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region link-children.dil.ts
    function hasLinkChildren(children) {
      if (Array.isArray(children)) return children.some(hasLinkChildren);
      return typeof children === "string"
        ? children.trim().length > 0
        : children != null && typeof children !== "boolean";
    }

    //#endregion
    //#region shared.dil.ts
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
    //#region internal/ResolvedComponentBoundary.dil.tsx
    function ResolvedComponentBoundary({ Component, componentName, componentProps }) {
      const opGenui = DIL.useAppData((appData) => appData.opGenui);
      if (componentProps.__state !== void 0) return /* @__PURE__ */ __dil.jsx(Component, componentProps);
      const result =
        (typeof componentProps.__resolutionId === "string"
          ? opGenui?.componentResults?.[componentProps.__resolutionId]
          : void 0) ?? opGenui?.componentResults?.[componentDataKey(componentName, componentProps)];
      const delegatesFailedResultToComponent =
        !opGenui?.showFailedComponents && (componentName === "AsyncImage" || componentName === "AsyncImageGroup");
      if (
        isComponentResultEnvelope(result) &&
        result.status === "failed" &&
        !delegatesFailedResultToComponent &&
        !(
          (componentName === "Link" || componentName === "LinkCard") &&
          typeof componentProps.url === "string" &&
          componentProps.url.length > 0 &&
          ((typeof componentProps.title === "string" && componentProps.title.length > 0) ||
            (componentName === "Link" && hasLinkChildren(componentProps.children)))
        )
      ) {
        if (componentProps.fallback != null) return componentProps.fallback;
        return opGenui?.showFailedComponents
          ? /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "danger",
                size: "sm",
              },
              `${componentName}: ${result.code}`,
            )
          : null;
      }
      return /* @__PURE__ */ __dil.jsx(Component, componentProps);
    }

    //#endregion
    return ResolvedComponentBoundary;
  })();
  return __dilDefaultExport;
});
