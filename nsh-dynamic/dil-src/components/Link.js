/* ChatGPT Intelligent UI 通用组件：Link
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("Link", function (DIL, GenUI, __dil) {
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
    //#region internal/ImpressionLink.dil.tsx
    /** Preserve inline layout even when the renderer cannot observe link visibility. */
    function ImpressionLink({ href, onClick, children }) {
      const visibility = useLinkViewportImpression(href, "text");
      return /* @__PURE__ */ __dil.jsx(
        "link",
        {
          href,
          onClick,
          ...visibility,
        },
        children,
      );
    }

    //#endregion
    //#region link-children.dil.ts
    function hasLinkChildren(children) {
      if (Array.isArray(children)) return children.some(hasLinkChildren);
      return typeof children === "string"
        ? children.trim().length > 0
        : children != null && typeof children !== "boolean";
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
    //#region Link.dil.tsx
    const fragmentType = /* @__PURE__ */ __dil.jsx(__dil.Fragment, null).type;
    function hasVisibleLinkContent(child) {
      if (Array.isArray(child)) return child.some(hasVisibleLinkContent);
      if (child === null || typeof child !== "object") return hasLinkChildren(child);
      const element = child;
      switch (element.type) {
        case fragmentType:
        case "text":
        case "bold":
        case "italic":
        case "underline":
        case "strikethrough":
        case "code":
        case "caption":
        case "label":
        case "title":
          return hasLinkChildren(element.props?.value) || hasVisibleLinkContent(element.children);
        default:
          return true;
      }
    }
    function Link(props) {
      const opGenui = DIL.useAppData((data) => data.opGenui);
      const isMobile = DIL.useIsMobile();
      const linkLabels = DIL.useAppData((appData) => appData.opGenui?.linkLabels);
      const hostLinkUrls = DIL.useAppData((appData) => appData.opGenui?.hostLinkUrls);
      const hasAuthoredChildren = hasLinkChildren(props.children);
      const needsResolution = !(
        typeof props.url === "string" &&
        props.url.length > 0 &&
        ((typeof props.title === "string" && props.title.length > 0) || hasAuthoredChildren)
      );
      const { resolutionComplete, state } = useResolvedComponentResult("Link", props);
      if (!state && needsResolution)
        return resolutionComplete ? null : /* @__PURE__ */ __dil.jsx("loading", { label: "Loading link" });
      const url = state?.url ?? props.url ?? "";
      const isContact = typeof url === "string" && /^(tel|mailto):/i.test(url);
      const candidateTitle = state?.title ?? props.title;
      const fallbackTitle =
        typeof candidateTitle === "string" && candidateTitle.trim() ? candidateTitle : url || "Link";
      const hasChildren = opGenui?.linkStyle === "entity" ? hasVisibleLinkContent(props.children) : hasAuthoredChildren;
      const visibleLabel = hasChildren ? props.children : fallbackTitle;
      if (isContact && opGenui?.contactLinkMode !== "action")
        return opGenui?.contactLinkMode === "anchor"
          ? /* @__PURE__ */ __dil.jsx("link", { href: url }, visibleLabel)
          : /* @__PURE__ */ __dil.jsx("text", { inline: true }, visibleLabel);
      const isSandboxDownload =
        opGenui?.supportsSandboxDownloadIntent === true &&
        url.startsWith("sandbox:") &&
        typeof visibleLabel === "string" &&
        /^download(?:\s|$)/i.test(visibleLabel.trim());
      const openUrl = () => {
        if (isSandboxDownload || isContact) {
          GenUI.dispatchAction({
            handler: "client",
            type: "open_url",
            payload: isSandboxDownload
              ? {
                  url,
                  download_intent: true,
                }
              : { url },
          });
          return;
        }
        const metadata = typeof url === "string" ? opGenui?.linkMetadataByUrl?.[url.trim()] : void 0;
        if (
          metadata?.activationEvent &&
          metadata.activationSurface &&
          metadata.activationSurface === opGenui?.interactionSurface
        )
          GenUI.logEvent?.({ event_name: metadata.activationEvent });
        GenUI.openUrl(url);
      };
      if (!isContact && hostLinkUrls?.includes(url))
        return /* @__PURE__ */ __dil.jsx("link", { href: url }, visibleLabel);
      const title = hasChildren ? "" : fallbackTitle;
      if (!isMobile && typeof url === "string" && /^https?:\/\//i.test(url))
        return /* @__PURE__ */ __dil.jsx(
          "popover",
          {
            hoverOpenDelay: 150,
            showOnHover: true,
          },
          /* @__PURE__ */ __dil.jsx(
            "popover-trigger",
            { role: "presentation" },
            /* @__PURE__ */ __dil.jsx(
              ImpressionLink,
              {
                href: url,
                onClick: openUrl,
              },
              hasChildren ? props.children : title,
            ),
          ),
          /* @__PURE__ */ __dil.jsx(
            "popover-content",
            {
              align: "center",
              side: "top",
              sideOffset: 8,
            },
            /* @__PURE__ */ __dil.jsx(
              "row",
              {
                align: "center",
                gap: 2,
                maxWidth: "100%",
                minHeight: 40,
                padding: {
                  x: 3,
                  y: 1.5,
                },
                width: "max-content",
              },
              /* @__PURE__ */ __dil.jsx("favicon", {
                size: 16,
                url,
              }),
              /* @__PURE__ */ __dil.jsx(
                "box",
                { minWidth: 0 },
                /* @__PURE__ */ __dil.jsx(
                  "link",
                  {
                    href: url,
                    onClick: openUrl,
                    title: url,
                  },
                  /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      color: "primary",
                      inline: true,
                      size: "xs",
                    },
                    url.length > 40 ? `${url.slice(0, 40)}...` : url,
                  ),
                ),
              ),
              /* @__PURE__ */ __dil.jsx(
                "tooltip",
                { content: linkLabels?.copy ?? "Copy" },
                /* @__PURE__ */ __dil.jsx(
                  "button",
                  {
                    color: "secondary",
                    label: linkLabels?.copyUrl ?? "Copy URL",
                    onClick: () =>
                      GenUI.dispatchAction({
                        handler: "client",
                        type: "copy",
                        payload: {
                          value: url,
                          format: "url",
                        },
                      }),
                    pill: false,
                    size: "xs",
                    uniform: true,
                    variant: "ghost",
                  },
                  /* @__PURE__ */ __dil.jsx("icon", {
                    name: "copy",
                    size: "sm",
                  }),
                ),
              ),
            ),
          ),
        );
      if (typeof url === "string" && /^https?:\/\//i.test(url))
        return /* @__PURE__ */ __dil.jsx(
          ImpressionLink,
          {
            href: url,
            onClick: openUrl,
          },
          hasChildren ? props.children : title,
        );
      const actionLabel = isSandboxDownload ? title : `Open ${title}`;
      const childLabel = typeof props.children === "string" ? props.children : void 0;
      return /* @__PURE__ */ __dil.jsx(
        "pressable",
        {
          ariaLabel: hasChildren ? childLabel : actionLabel,
          inline: true,
          onClick: openUrl,
          role: "link",
        },
        opGenui?.linkStyle === "entity"
          ? /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "inherit",
                inline: true,
                underline: "dotted",
              },
              visibleLabel,
            )
          : renderLabelWithArrow(title, props.children),
      );
    }
    function renderLabelWithArrow(title, children) {
      const finalWordStart = /\S+\s*$/u.exec(title)?.index ?? 0;
      const leadingTitle = title.slice(0, finalWordStart);
      const trailingTitle = title.slice(finalWordStart);
      return hasLinkChildren(children)
        ? /* @__PURE__ */ __dil.jsx(
            "text",
            { inline: true },
            /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "inherit",
                inline: true,
                underline: "dotted",
              },
              children,
            ),
            /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "inherit",
                inline: true,
                width: "max-content",
              },
              "⁠",
              /* @__PURE__ */ __dil.jsx("icon", {
                inline: true,
                name: "arrow-up-right-link",
              }),
            ),
          )
        : /* @__PURE__ */ __dil.jsx(
            "text",
            { inline: true },
            leadingTitle
              ? /* @__PURE__ */ __dil.jsx(
                  "text",
                  {
                    color: "inherit",
                    inline: true,
                    underline: "dotted",
                  },
                  leadingTitle,
                )
              : null,
            /* @__PURE__ */ __dil.jsx(
              "text",
              {
                color: "inherit",
                inline: true,
                width: "max-content",
              },
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  color: "inherit",
                  inline: true,
                  underline: "dotted",
                },
                trailingTitle,
              ),
              "⁠",
              /* @__PURE__ */ __dil.jsx("icon", {
                inline: true,
                name: "arrow-up-right-link",
              }),
            ),
          );
    }

    //#endregion
    return Link;
  })();
  return __dilDefaultExport;
});
