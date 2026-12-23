/* ChatGPT Intelligent UI 通用组件：Citation
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("Citation", function (DIL, GenUI, __dil) {
  var __dilDefaultExport = (function () {
    //#region internal/viewport-impression.dil.ts
    function useLinkViewportImpression(url, affordance) {
      const opGenui = DIL.useAppData((data) => data.opGenui);
      const seen = DIL.useRef([]);
      const shown = DIL.useRef([]);
      const placement = DIL.useId();
      const actions = opGenui?.supportedClientActions;
      if (!url.trim()) return;
      const canLogShown = affordance === "text" && actions?.includes("genui_link_impressions");
      const metadata = affordance === "pill" ? "search_citation" : opGenui?.linkMetadataByUrl?.[url.trim()]?.linkType;
      if (metadata !== void 0 && typeof metadata !== "string") return;
      const linkType = metadata?.toLowerCase() ?? "general_external";
      const canLogViewport =
        actions?.includes("genui_viewport_impressions") &&
        (linkType === "general_external" || linkType === "search_citation");
      if (!canLogShown && !canLogViewport) return;
      const record = (viewport) => {
        const history = viewport ? seen : shown;
        if (history.current.includes(url)) return;
        history.current = [...history.current, url];
        GenUI.dispatchAction({
          handler: "client",
          type: "log_event",
          payload: {
            event_name: viewport ? "genui_link_viewport_impression" : "genui_link_shown",
            event_data: {
              url,
              link_type: linkType,
              ...(viewport
                ? { link_affordance: affordance }
                : canLogViewport
                  ? { replaces_structured_shown: true }
                  : {}),
            },
          },
        });
      };
      const textKey = canLogViewport ? JSON.stringify([placement, url]) : url;
      return {
        onVisibleKey: affordance === "pill" ? `cite:${url}` : textKey,
        ...(canLogShown ? { onVisible: () => record(false) } : {}),
        ...(canLogViewport ? { onViewportImpression: () => record(true) } : {}),
      };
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
    //#region internal/citation-pill.dil.tsx
    function CitationPill({ count, interactive, label, url }) {
      const supportsCitationPill = DIL.useAppData(
        (data) => data.nativeComponentNames?.includes("citation-pill") === true,
      );
      const [hovered, setHovered] = DIL.useState(false);
      const color =
        interactive && hovered
          ? {
              light: "#e8e8e8",
              dark: "gray-300",
            }
          : {
              light: "gray-75",
              dark: "gray-400",
            };
      const onHover = interactive ? setHovered : void 0;
      if (supportsCitationPill)
        return /* @__PURE__ */ __dil.jsx("citation-pill", {
          color,
          count,
          label,
          onHover,
          url,
        });
      return /* @__PURE__ */ __dil.jsx(
        "badge",
        {
          color,
          maxWidth: 100,
          onHover,
          padding: {
            left: 1,
            right: 1.5,
            y: 1,
          },
          size: "sm",
          variant: "soft",
          weight: "normal",
        },
        url
          ? /* @__PURE__ */ __dil.jsx(
              "row",
              { flex: "none" },
              /* @__PURE__ */ __dil.jsx("favicon", {
                size: 12,
                url,
              }),
            )
          : null,
        /* @__PURE__ */ __dil.jsx(
          "row",
          {
            align: "center",
            flex: "0 1 auto",
            gap: 0.75,
            minWidth: 0,
          },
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
                size: "3xs",
                truncate: true,
              },
              label,
            ),
          ),
          count > 1
            ? /* @__PURE__ */ __dil.jsx(
                "row",
                { flex: "none" },
                /* @__PURE__ */ __dil.jsx(
                  "text",
                  {
                    color: "tertiary",
                    inline: true,
                    size: "3xs",
                  },
                  "+",
                  count - 1,
                ),
              )
            : null,
        ),
      );
    }

    //#endregion
    //#region Cite.dil.tsx
    function openCitation(item, linkAffordance, linkIndex) {
      if (item.file_action_payload) {
        GenUI.dispatchAction({
          handler: "client",
          type: "open_file_citation",
          payload: item.file_action_payload,
        });
        return;
      }
      if (!item.url) return;
      GenUI.dispatchAction({
        handler: "client",
        type: "open_url",
        payload: {
          url: item.url,
          link_type: "search_citation",
          link_affordance: linkAffordance,
          ...(linkIndex == null ? {} : { link_index: linkIndex }),
        },
      });
    }
    function clampedIndex(index, itemCount) {
      if (typeof index === "number" && Number.isInteger(index) && index >= 0 && index < itemCount) return index;
      return 0;
    }
    function ResolvedCite({ embedded, activeIndex: serverActiveIndex, items }) {
      const citationNumbersByUrl = DIL.useAppData((data) => data.opGenui?.citationNumbersByUrl);
      const supportedClientActions = DIL.useAppData((data) => data.opGenui?.supportedClientActions);
      const canLogImpressions = supportedClientActions?.includes("genui_link_impressions") === true;
      const linkMetadataEnabled = supportedClientActions?.includes("genui_link_metadata") === true;
      const shownUrls = DIL.useRef([]);
      const recordShown = (url$1, linkAffordance) => {
        if (!canLogImpressions || !url$1 || shownUrls.current.includes(url$1)) return;
        shownUrls.current = [...shownUrls.current, url$1];
        GenUI.dispatchAction({
          handler: "client",
          type: "log_event",
          payload: {
            event_name: "genui_link_shown",
            event_data: {
              url: url$1,
              link_type: "search_citation",
              link_affordance: linkAffordance,
              ...(linkAffordance === "pill" && viewport ? { replaces_structured_shown: true } : {}),
            },
          },
        });
      };
      const initialActiveIndex = clampedIndex(serverActiveIndex, items.length);
      const [activeIndex, setActiveIndex] = DIL.useState(initialActiveIndex);
      const isSm = DIL.useBreakpoint("sm");
      const isMobile = DIL.useIsMobile();
      DIL.useEffect(() => {
        setActiveIndex(initialActiveIndex);
      }, [serverActiveIndex, items.length]);
      const safeActiveIndex = clampedIndex(activeIndex, items.length);
      const activeItem = items[safeActiveIndex];
      const url = activeItem.url ?? "";
      const viewport = useLinkViewportImpression(embedded ? "" : url, "pill");
      const hasUrl = url !== "";
      const canOpen = hasUrl || Boolean(activeItem.file_action_payload);
      const hasDetails = [
        activeItem.title,
        getCitationMetadata(activeItem),
        activeItem.snippet,
        activeItem.thumbnail_url,
      ].some(Boolean);
      const showPopover =
        items.length > 1 ||
        items.some((item) => typeof citationNumbersByUrl?.[item.url?.trim() ?? ""] === "number") ||
        ((!isMobile || !hasUrl) && hasDetails);
      const isInteractive = showPopover || canOpen;
      const sourceLabel = activeItem.source_label ?? activeItem.title ?? "Source";
      const badgeContent = /* @__PURE__ */ __dil.jsx(CitationPill, {
        count: items.length,
        interactive: isInteractive,
        label: sourceLabel,
        url,
      });
      const badge =
        (canLogImpressions || viewport) && hasUrl
          ? /* @__PURE__ */ __dil.jsx(
              "box",
              {
                inline: true,
                key: url,
                onVisibleKey: `cite:${url}`,
                onVisible: canLogImpressions ? () => recordShown(url, "pill") : void 0,
                ...viewport,
              },
              badgeContent,
            )
          : badgeContent;
      if (!showPopover)
        return canOpen
          ? /* @__PURE__ */ __dil.jsx(
              "pressable",
              {
                ariaLabel: `Open ${sourceLabel}`,
                inline: true,
                onClick: () => openCitation(activeItem, "pill", linkMetadataEnabled ? safeActiveIndex : void 0),
              },
              badge,
            )
          : badge;
      return /* @__PURE__ */ __dil.jsx(
        "popover",
        {
          hoverOpenDelay: 80,
          showOnHover: true,
        },
        /* @__PURE__ */ __dil.jsx(
          "popover-trigger",
          {
            onClick: () =>
              !isMobile && isSm && canOpen
                ? openCitation(activeItem, "pill", linkMetadataEnabled ? safeActiveIndex : void 0)
                : void 0,
          },
          badge,
        ),
        /* @__PURE__ */ __dil.jsx(
          "popover-content",
          {
            align: "start",
            showCloseButton: isMobile ? false : void 0,
            side: "bottom",
            sideOffset: 8,
          },
          isMobile
            ? /* @__PURE__ */ __dil.jsx(MobileCitationSources, {
                citationNumbersByUrl,
                items,
                recordShown,
                linkMetadataEnabled,
              })
            : /* @__PURE__ */ __dil.jsx(DesktopCitationSources, {
                citationNumbersByUrl,
                items,
                recordShown,
                linkMetadataEnabled,
              }),
        ),
      );
    }
    function getCitationMetadata(item) {
      const authors = item.authors?.map((author) => author.trim()).filter(Boolean);
      const authorLabel =
        authors == null || authors.length === 0
          ? void 0
          : authors.length === 1
            ? authors[0]
            : authors.length === 2
              ? authors.join(" & ")
              : `${authors[0]}, et al.`;
      return [item.source_name?.trim(), item.metadata_label, authorLabel].filter(Boolean).join(" · ");
    }
    function getCitationDetail(item) {
      return [getCitationMetadata(item), item.snippet].filter(Boolean).join(" — ");
    }
    function DesktopCitationSources({ citationNumbersByUrl, items, recordShown, linkMetadataEnabled }) {
      return /* @__PURE__ */ __dil.jsx(
        "col",
        {
          gap: 0,
          maxHeight: 320,
          maxWidth: "100%",
          padding: {
            bottom: 2,
            top: 2,
            x: 5,
          },
          scrollable: true,
          width: 384,
        },
        items.map((item, index) => {
          const itemUrl = item.url ?? "";
          const itemSourceLabel = item.source_label ?? item.title ?? "Source";
          const itemTitle = item.title ?? "";
          const itemDetail = getCitationDetail(item);
          const citationNumber = citationNumbersByUrl?.[itemUrl.trim()];
          const source = /* @__PURE__ */ __dil.jsx(
            "box",
            {
              border:
                index === 0
                  ? void 0
                  : {
                      top: {
                        color: "default",
                        size: 1,
                      },
                    },
              gap: 1.5,
              onVisible: itemUrl ? () => recordShown(itemUrl) : void 0,
              onVisibleKey: `cite:${itemUrl}`,
              padding: { y: 3 },
              width: "100%",
            },
            /* @__PURE__ */ __dil.jsx(
              "row",
              {
                align: "center",
                gap: 2,
                minWidth: 0,
                width: "100%",
              },
              typeof citationNumber === "number"
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      inline: true,
                      size: "sm",
                    },
                    citationNumber,
                    ".",
                  )
                : null,
              itemUrl
                ? /* @__PURE__ */ __dil.jsx("favicon", {
                    size: 16,
                    url: itemUrl,
                  })
                : null,
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  color: "secondary",
                  inline: true,
                  maxLines: 1,
                  size: "xs",
                  truncate: true,
                },
                itemSourceLabel,
              ),
            ),
            itemTitle
              ? /* @__PURE__ */ __dil.jsx(
                  "text",
                  {
                    maxLines: 2,
                    size: "sm",
                    weight: "medium",
                  },
                  itemTitle,
                )
              : null,
            itemDetail || item.thumbnail_url
              ? /* @__PURE__ */ __dil.jsx(
                  "row",
                  {
                    align: "start",
                    gap: 4,
                    width: "100%",
                  },
                  /* @__PURE__ */ __dil.jsx(
                    "col",
                    {
                      flex: 1,
                      minWidth: 0,
                    },
                    itemDetail
                      ? /* @__PURE__ */ __dil.jsx(
                          "text",
                          {
                            color: "secondary",
                            maxLines: 3,
                            size: "sm",
                          },
                          itemDetail,
                        )
                      : null,
                  ),
                  item.thumbnail_url
                    ? /* @__PURE__ */ __dil.jsx("image", {
                        alt: "",
                        fit: "cover",
                        height: 56,
                        hideOnFailure: true,
                        radius: "xl",
                        src: item.thumbnail_url,
                        width: 56,
                      })
                    : null,
                )
              : null,
          );
          return itemUrl || item.file_action_payload
            ? /* @__PURE__ */ __dil.jsx(
                "pressable",
                {
                  ariaLabel: `Open ${itemSourceLabel}`,
                  key: `${itemUrl}:${index}`,
                  onClick: () =>
                    openCitation(item, linkMetadataEnabled ? "button" : void 0, linkMetadataEnabled ? index : void 0),
                  width: "100%",
                },
                source,
              )
            : /* @__PURE__ */ __dil.jsx(
                "col",
                {
                  key: `source:${index}`,
                  width: "100%",
                },
                source,
              );
        }),
      );
    }
    function MobileCitationSources({ citationNumbersByUrl, items, recordShown, linkMetadataEnabled }) {
      return /* @__PURE__ */ __dil.jsx(
        "col",
        {
          gap: 3,
          maxHeight: 560,
          scrollable: true,
          width: "100%",
        },
        items.map((item, index) => {
          const itemUrl = item.url ?? "";
          const itemSourceLabel = item.source_label ?? item.title ?? "Source";
          const itemTitle = item.title ?? "";
          const metadata = getCitationMetadata(item);
          const citationNumber = citationNumbersByUrl?.[itemUrl.trim()];
          const source = /* @__PURE__ */ __dil.jsx(
            "box",
            {
              gap: 1,
              onVisible: itemUrl ? () => recordShown(itemUrl) : void 0,
              onVisibleKey: `cite:${itemUrl}`,
              width: "100%",
            },
            /* @__PURE__ */ __dil.jsx(
              "row",
              {
                align: "center",
                gap: 2,
                minWidth: 0,
                width: "100%",
              },
              typeof citationNumber === "number"
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "secondary",
                      inline: true,
                      size: "sm",
                    },
                    citationNumber,
                    ".",
                  )
                : null,
              itemUrl
                ? /* @__PURE__ */ __dil.jsx("favicon", {
                    size: 16,
                    url: itemUrl,
                  })
                : null,
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  size: "sm",
                  weight: "semibold",
                },
                itemSourceLabel,
              ),
            ),
            itemTitle ? /* @__PURE__ */ __dil.jsx("text", { size: "sm" }, itemTitle) : null,
            metadata ? /* @__PURE__ */ __dil.jsx("caption", null, metadata) : null,
          );
          return /* @__PURE__ */ __dil.jsx(
            "col",
            {
              gap: 3,
              key: `${itemUrl}:${index}`,
              width: "100%",
            },
            index > 0 ? /* @__PURE__ */ __dil.jsx("divider", { color: "subtle" }) : null,
            itemUrl || item.file_action_payload
              ? /* @__PURE__ */ __dil.jsx(
                  "pressable",
                  {
                    ariaLabel: `Open ${itemSourceLabel}`,
                    onClick: () =>
                      openCitation(item, linkMetadataEnabled ? "button" : void 0, linkMetadataEnabled ? index : void 0),
                    width: "100%",
                  },
                  source,
                )
              : source,
          );
        }),
      );
    }
    function Cite({ __embedded, ...props }) {
      const { resolutionComplete, state } = useResolvedComponentResult("Cite", props);
      if (!state)
        return resolutionComplete
          ? null
          : /* @__PURE__ */ __dil.jsx(
              "text",
              { inline: true },
              /* @__PURE__ */ __dil.jsx("loading", { label: "Loading citations" }),
            );
      const items = state.items ?? [];
      if (!items.length) return null;
      return /* @__PURE__ */ __dil.jsx(
        "text",
        { inline: true },
        /* @__PURE__ */ __dil.jsx(ResolvedCite, {
          embedded: __embedded,
          activeIndex: state.active_index,
          items,
        }),
      );
    }

    //#endregion
    //#region Citation.dil.tsx
    function Citation(props) {
      const { resolutionComplete, state } = useResolvedComponentResult("Citation", props);
      if (!state)
        return resolutionComplete
          ? null
          : /* @__PURE__ */ __dil.jsx(
              "text",
              { inline: true },
              /* @__PURE__ */ __dil.jsx("loading", { label: "Loading citation" }),
            );
      return /* @__PURE__ */ __dil.jsx(Cite, {
        ...props,
        __state: state,
      });
    }

    //#endregion
    return Citation;
  })();
  return __dilDefaultExport;
});
