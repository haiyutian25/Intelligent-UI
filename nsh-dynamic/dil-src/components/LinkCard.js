/* ChatGPT Intelligent UI 通用组件：LinkCard
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("LinkCard", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region internal/LinkImpression.dil.tsx
    /** Observe the rendered link without invoking its click action. */
    function useLinkImpression({ url, action, careProvider, disabled, unlessSupportedAction }) {
      const opGenui = DIL.useAppData((data) => data.opGenui);
      const shownUrls = DIL.useRef([]);
      const payload = action?.payload;
      const actionUrl =
        action?.type === "open_url" &&
        (action.handler === void 0 || action.handler === "client") &&
        !(
          typeof payload === "object" &&
          payload !== null &&
          "action" in payload &&
          typeof payload.action === "string" &&
          payload.action !== "open_url"
        ) &&
        typeof payload === "object" &&
        payload !== null &&
        "url" in payload &&
        typeof payload.url === "string"
          ? payload.url
          : void 0;
      const destination = action ? actionUrl : url;
      if (
        disabled ||
        (unlessSupportedAction && opGenui?.supportedClientActions?.includes(unlessSupportedAction)) ||
        typeof destination !== "string" ||
        !destination.trim() ||
        !opGenui?.supportedClientActions?.includes("genui_link_impressions")
      )
        return;
      const linkType = opGenui.linkMetadataByUrl?.[destination.trim()]?.linkType;
      if (linkType !== void 0 && typeof linkType !== "string") return;
      return {
        onVisibleKey: destination,
        onVisible: () => {
          if (shownUrls.current.includes(destination)) return;
          const careOrigin = careProvider ? /^(https?):\/\/(?:[^\\/?#]*@)?([^\\/?#]+)/i.exec(destination.trim()) : null;
          if (careProvider && !careOrigin) return;
          const telemetryUrl = careOrigin ? `${careOrigin[1]}://${careOrigin[2]}` : destination;
          shownUrls.current = [...shownUrls.current, destination];
          GenUI.dispatchAction({
            handler: "client",
            type: "log_event",
            payload: {
              event_name: "genui_link_shown",
              event_data: {
                url: telemetryUrl,
                is_care_provider_link: careProvider,
                link_type: linkType?.toLowerCase() ?? "general_external",
              },
            },
          });
        },
      };
    }
    function LinkImpression({ children, url, action, careProvider, disabled, unlessSupportedAction, ...boxProps }) {
      const visibility = useLinkImpression({
        url,
        action,
        careProvider,
        disabled,
        unlessSupportedAction,
      });
      return visibility
        ? /* @__PURE__ */ __dil.jsx(
            "box",
            {
              ...boxProps,
              ...visibility,
            },
            children,
          )
        : /* @__PURE__ */ __dil.jsx(__dil.Fragment, null, children);
    }

    //#endregion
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
    //#region LinkCard.dil.tsx
    function LinkCard(props) {
      const needsResolution = !props.url || !props.title;
      const { resolutionComplete, state } = useResolvedComponentResult("LinkCard", props);
      if (!state && needsResolution)
        return resolutionComplete ? null : /* @__PURE__ */ __dil.jsx("loading", { label: "Loading link" });
      const title = state?.title ?? props.title ?? props.url ?? "Link";
      const url = state?.url ?? props.url ?? "";
      const source = state?.source_label ?? props.subtitle;
      const snippet = state?.snippet ?? props.snippet;
      return /* @__PURE__ */ __dil.jsx(
        LinkImpression,
        { url },
        /* @__PURE__ */ __dil.jsx(
          "pressable",
          {
            ariaLabel: `Open ${title}`,
            onClick: () => GenUI.openUrl(url),
          },
          /* @__PURE__ */ __dil.jsx(
            "card",
            {
              gap: 2,
              size: "sm",
            },
            /* @__PURE__ */ __dil.jsx(
              "row",
              {
                align: "center",
                gap: 2,
                minWidth: 0,
                width: "100%",
              },
              /* @__PURE__ */ __dil.jsx("favicon", {
                frame: true,
                size: 20,
                url,
              }),
              source
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      maxLines: 1,
                      size: "xs",
                      truncate: true,
                    },
                    source,
                  )
                : null,
            ),
            /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "prose",
                maxLines: 2,
                size: "sm",
                truncate: true,
                weight: "medium",
              },
              title,
            ),
            snippet
              ? /* @__PURE__ */ __dil.jsx(
                  "text",
                  {
                    color: "secondary",
                    maxLines: 2,
                    size: "sm",
                    truncate: true,
                  },
                  snippet,
                )
              : null,
          ),
        ),
      );
    }

    //#endregion
    return LinkCard;
  })();
  return __dilDefaultExport;
});
