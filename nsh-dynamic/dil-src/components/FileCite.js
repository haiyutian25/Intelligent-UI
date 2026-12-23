/* ChatGPT Intelligent UI 通用组件：FileCite
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("FileCite", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region internal/study-file-source.dil.ts
    function isStudyFileSource(source) {
      return (
        source?.kind === "file" &&
        typeof source.label === "string" &&
        source.label.length <= 512 &&
        source.label.trim().length > 0 &&
        typeof source.file_id === "string" &&
        source.file_id.length <= 256 &&
        /^file[_-][A-Za-z0-9_-]+$/.test(source.file_id)
      );
    }

    //#endregion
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
    //#region FileCite.dil.tsx
    function FileCite(props) {
      if ("savedSource" in props) {
        const state = savedSourceState(props.savedSource);
        return state
          ? /* @__PURE__ */ __dil.jsx(ResolvedFileCite, {
              compact: true,
              state,
            })
          : null;
      }
      return /* @__PURE__ */ __dil.jsx(FileReferenceCite, props);
    }
    function storedLocationLabel(payload) {
      const page = payload?.page_range_start;
      const lastPage = payload?.page_range_end;
      if (typeof page === "number" && Number.isInteger(page) && page > 0)
        return typeof lastPage === "number" && Number.isInteger(lastPage) && lastPage > page
          ? `Pages ${page}–${lastPage}`
          : `Page ${page}`;
      const line = payload?.input_pointer?.line_range_start;
      const lastLine = payload?.input_pointer?.line_range_end;
      if (typeof line === "number" && Number.isInteger(line) && line >= 0)
        return typeof lastLine === "number" && Number.isInteger(lastLine) && lastLine > line
          ? `Lines ${line}–${lastLine}`
          : `Line ${line}`;
      return null;
    }
    function ResolvedFileCite({ state, compact = false }) {
      const isMobile = DIL.useIsMobile();
      const isSm = DIL.useBreakpoint("sm");
      const [hovered, setHovered] = DIL.useState(false);
      const name = state.file_name ?? "Document";
      const payload = state.file_action_payload;
      const snippet =
        typeof payload?.snippet === "string"
          ? payload.snippet
          : typeof payload?.text === "string"
            ? payload.text
            : null;
      const locationLabel = storedLocationLabel(payload);
      const openFile = () => {
        if (payload)
          GenUI.dispatchAction({
            handler: "client",
            type: "open_file_citation",
            payload,
          });
        else if (state.safe_file_url) GenUI.openUrl(state.safe_file_url);
      };
      return /* @__PURE__ */ __dil.jsx(
        "popover",
        {
          hoverOpenDelay: 80,
          showOnHover: true,
        },
        /* @__PURE__ */ __dil.jsx(
          "popover-trigger",
          {
            ariaLabel: compact ? name : void 0,
            onClick: () => (!isMobile && isSm ? openFile() : void 0),
          },
          compact
            ? /* @__PURE__ */ __dil.jsx(
                "row",
                {
                  height: 44,
                  align: "center",
                  maxWidth: 124,
                },
                /* @__PURE__ */ __dil.jsx(
                  "badge",
                  {
                    color: hovered
                      ? {
                          light: "#dfdfdf",
                          dark: "#414141",
                        }
                      : {
                          light: "#ededed",
                          dark: "#303030",
                        },
                    maxWidth: "100%",
                    onHover: setHovered,
                    padding: {
                      x: 1.5,
                      y: 1,
                    },
                    pill: true,
                    size: "sm",
                    variant: "soft",
                    weight: "normal",
                  },
                  /* @__PURE__ */ __dil.jsx("icon", {
                    color: "secondary",
                    name: "document",
                    size: "sm",
                  }),
                  /* @__PURE__ */ __dil.jsx(
                    "row",
                    {
                      flex: "0 1 auto",
                      minWidth: 0,
                    },
                    /* @__PURE__ */ __dil.jsx(
                      "text",
                      {
                        color: "secondary",
                        inline: true,
                        maxLines: 1,
                        size: "xs",
                        truncate: true,
                      },
                      name.replace(/\.[a-z0-9]+$/i, "") || name,
                    ),
                  ),
                ),
              )
            : /* @__PURE__ */ __dil.jsx(
                LinkImpression,
                {
                  inline: true,
                  url: !payload ? state.safe_file_url : void 0,
                },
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
                      left: 1,
                      right: 1.5,
                      y: 1,
                    },
                    size: "sm",
                    variant: "soft",
                    weight: "normal",
                  },
                  /* @__PURE__ */ __dil.jsx("icon", {
                    color: "secondary",
                    name: "document",
                    size: "sm",
                  }),
                  /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      inline: true,
                      maxLines: 1,
                      size: "3xs",
                      truncate: true,
                    },
                    name,
                  ),
                ),
              ),
        ),
        /* @__PURE__ */ __dil.jsx(
          "popover-content",
          {
            align: compact ? "end" : "start",
            side: "bottom",
            sideOffset: 8,
          },
          /* @__PURE__ */ __dil.jsx(
            "col",
            {
              gap: 2,
              maxWidth: "100%",
              padding: 4,
              width: isMobile ? "100%" : 345,
            },
            /* @__PURE__ */ __dil.jsx(
              "pressable",
              {
                ariaLabel: `Open ${name}`,
                gap: 2,
                onClick: openFile,
              },
              /* @__PURE__ */ __dil.jsx(
                "row",
                {
                  align: "center",
                  gap: 2,
                },
                /* @__PURE__ */ __dil.jsx("icon", {
                  color: "secondary",
                  name: "document",
                  size: "md",
                }),
                /* @__PURE__ */ __dil.jsx(
                  "text",
                  {
                    maxLines: 2,
                    size: "sm",
                    weight: "semibold",
                  },
                  name,
                ),
              ),
              locationLabel
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      size: "xs",
                    },
                    locationLabel,
                  )
                : null,
              snippet
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      maxLines: 6,
                      size: "sm",
                    },
                    snippet,
                  )
                : null,
            ),
          ),
        ),
      );
    }
    function FileReferenceCite(props) {
      const { resolutionComplete, state } = useResolvedComponentResult("FileCite", props);
      if (!state)
        return resolutionComplete ? null : /* @__PURE__ */ __dil.jsx("loading", { label: "Loading file citation" });
      return state.file_name ? /* @__PURE__ */ __dil.jsx(ResolvedFileCite, { state }) : null;
    }
    function savedSourceState(source) {
      if (!isStudyFileSource(source)) return null;
      const validPage = (value) =>
        typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : void 0;
      const page = validPage(source.page_range_start);
      const lastPage = validPage(source.page_range_end);
      return {
        file_name: source.label,
        file_action_payload: {
          file_id: source.file_id,
          file_name: source.label,
          study_source: true,
          page_range_start: page,
          page_range_end: page !== void 0 && lastPage !== void 0 && lastPage >= page ? lastPage : void 0,
          snippet: typeof source.snippet === "string" ? source.snippet.slice(0, 200) : void 0,
        },
      };
    }

    //#endregion
    return FileCite;
  })();
  return __dilDefaultExport;
});
