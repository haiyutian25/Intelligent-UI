/* ChatGPT Intelligent UI 通用组件：DotList
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("DotList", function (DIL, GenUI, __dil) {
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
    //#region internal/image-click-action.dil.ts
    function isRecord(value) {
      return typeof value === "object" && value !== null && !Array.isArray(value);
    }
    function isEntityResult(componentName, key) {
      if (componentName !== void 0) return componentName === "Entity";
      try {
        const parsed = JSON.parse(key);
        return Array.isArray(parsed) && parsed.length === 2 && parsed[0] === "Entity";
      } catch {
        return false;
      }
    }
    function entityTitle(results, productRef) {
      let title;
      for (const [key, result] of Object.entries(results)) {
        if (
          !isRecord(result) ||
          result.status !== "resolved" ||
          !isEntityResult(result.componentName, key) ||
          !isRecord(result.state)
        )
          continue;
        const action = result.state.action_payload;
        if (!isRecord(action) || action.category !== "product") continue;
        const params = action.extraParams;
        if (!isRecord(params) || params.productRef !== productRef) continue;
        const candidate = typeof params.displayTitle === "string" ? params.displayTitle.trim() : "";
        if (!candidate || candidate === action.query) continue;
        if (title !== void 0 && title !== candidate) return void 0;
        title = candidate;
      }
      return title;
    }
    function useDispatchImageAction() {
      const results = DIL.useAppData((appData) => appData.opGenui?.componentResults);
      return (action) => {
        const payload = action.payload;
        const params = isRecord(payload) ? payload.extraParams : void 0;
        if (
          !results ||
          action.type !== "open_entity_detail" ||
          !isRecord(payload) ||
          payload.category !== "product" ||
          !isRecord(params) ||
          params.displayTitle ||
          typeof params.productRef !== "string" ||
          !params.productRef
        )
          return GenUI.dispatchAction(action);
        const displayTitle = entityTitle(results, params.productRef);
        return GenUI.dispatchAction(
          displayTitle
            ? {
                ...action,
                payload: {
                  ...payload,
                  extraParams: {
                    ...params,
                    displayTitle,
                  },
                },
              }
            : action,
        );
      };
    }

    //#endregion
    //#region shared.dil.ts
    function hasImageSource(image) {
      return Boolean(image?.content_url || image?.thumbnail_url);
    }
    function imageKey(image) {
      return image?.content_url ?? image?.thumbnail_url ?? image?.url ?? "";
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
    //#region internal/image-shopping.dil.ts
    function imageShoppingAvailable(data) {
      return data.opGenui?.supportedClientActions?.includes("open_shop_image_sidebar") ?? false;
    }
    /** Only trusted native image components supply this separate image control. */
    function imageShoppingAction(image, componentName, componentKey, available) {
      if (!available || image?.shop_eligible !== true || !imageKey(image)) return void 0;
      return {
        label: "Shop",
        onClick: () =>
          GenUI.dispatchAction({
            handler: "client",
            type: "open_shop_image_sidebar",
            payload: {
              component_name: componentName,
              component_key: componentKey,
              image_key: imageKey(image),
            },
          }),
      };
    }

    //#endregion
    //#region product-interaction-analytics.dil.ts
    const GENUI_PRODUCT_INTERACTION_EVENT_NAME = "chatgpt_product_interaction";

    //#endregion
    //#region internal/product-analytics.dil.ts
    function record(value) {
      return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
    }
    function analyticsString(value) {
      return typeof value === "string" ? value : void 0;
    }
    /** Pick only the canonical product fields consumed by product interaction events. */
    function productAnalytics(value, productIndex) {
      const product = record(value);
      const productId = analyticsString(product?.id);
      if (!product || !productId?.trim()) return void 0;
      const metadataSources = product.metadata_sources;
      return {
        productId,
        productIndex,
        productEventUuid: analyticsString(product.product_event_uuid),
        productUrl: analyticsString(product.url),
        productTitle: analyticsString(product.title),
        productPrice: analyticsString(product.price),
        productMerchants: analyticsString(product.merchants),
        productProvider: Array.isArray(metadataSources) ? analyticsString(metadataSources[0]) : void 0,
      };
    }
    function productAnalyticsFromPayload(value, productIndex) {
      const payload = record(value);
      if (payload?.category !== "product") return void 0;
      return productAnalytics(record(payload.extraParams)?.product, productIndex);
    }
    function productAnalyticsFromAction(value, productIndex) {
      const action = record(value);
      if (action?.type !== "open_entity_detail") return void 0;
      return productAnalyticsFromPayload(action.payload, productIndex);
    }
    function logProductShown(product) {
      if (!product) return;
      try {
        Promise.resolve(
          GenUI.logEvent?.({
            event_name: GENUI_PRODUCT_INTERACTION_EVENT_NAME,
            event_data: {
              ...product,
              type: "shown",
            },
          }),
        ).catch(() => {});
      } catch {}
    }
    function productShownProps(product, ready) {
      return product && GenUI.logEvent
        ? {
            onVisible: () => logProductShown(product),
            onVisibleKey: product.productId,
            onVisibleWhen: ready,
          }
        : {};
    }

    //#endregion
    //#region AsyncImage.dil.tsx
    function isPixelDimension(value) {
      if (typeof value === "number") return Number.isFinite(value) && value >= 0;
      return typeof value === "string" && /^\d+(?:\.\d+)?(?:px)?$/.test(value.trim());
    }
    function normalizedDimension(value) {
      return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
    }
    function unresolvedAspectWidth(maxHeight, aspectRatio) {
      const [width, height = 1] = aspectRatio.split(/[/:]/).map(Number);
      return (Number.parseFloat(String(maxHeight)) * width) / height;
    }
    function containsSource(value, src) {
      if (value === src) return true;
      if (value === null || typeof value !== "object") return false;
      return Object.values(value).some((child) => containsSource(child, src));
    }
    function directImages(props, sourceAllowed) {
      if (!sourceAllowed || !props.src || props.query != null || props.ref != null) return [];
      return [
        {
          url: props.src,
          content_url: props.src,
          thumbnail_url: props.src,
          title: props.alt ?? "",
        },
      ];
    }
    function ImageContent(props) {
      return /* @__PURE__ */ __dil.jsx("search-image", props);
    }
    function shouldFlexInRow(props, state) {
      return (
        !("src" in props) &&
        props.width == null &&
        props.height == null &&
        props.minWidth == null &&
        props.minHeight == null &&
        props.maxWidth == null &&
        props.maxHeight == null &&
        props.aspectRatio == null &&
        (state?.frame_width == null || state.frame_width === "100%") &&
        (state?.frame_max_width == null || state.frame_max_width === "100%") &&
        (state?.frame_height == null || state.frame_height === "auto") &&
        state?.max_height == null
      );
    }
    function AsyncImage(props) {
      const interactive = props.interactive !== false;
      const dispatchImageAction = useDispatchImageAction();
      const canShopImage = DIL.useAppData(imageShoppingAvailable);
      const directSource = DIL.useAppData((appData) => {
        const { src } = props;
        const data = appData.opGenui;
        if (!src || !containsSource(data?.modelDataBindings, src)) return;
        return data?.componentResults &&
          Object.entries(data.modelDataBindingSafeUrls ?? {}).some(
            ([key, urls]) => data.modelDataBindings?.[key] !== void 0 && Array.isArray(urls) && urls.includes(src),
          )
          ? "approved"
          : "bound";
      });
      const resolved = useResolvedComponentResult("AsyncImage", props);
      const isDirect = "src" in props;
      const state = isDirect ? void 0 : resolved.state;
      const resolutionComplete = isDirect || resolved.resolutionComplete;
      const isLoading = state?.is_loading ?? !resolutionComplete;
      const showAuthoredFallback = props.fallback != null && state?.map_fallback_from_ref === false;
      const images = isDirect
        ? directImages(props, directSource !== void 0)
        : showAuthoredFallback
          ? []
          : (state?.images ?? []);
      const image = images[0];
      const resolvedImage = state?.images?.[0];
      const isMapFallback = resolvedImage?.is_map_fallback || !!resolvedImage?.map_dark_url;
      const alt = props.alt ?? image?.title ?? "";
      const actionDescription = props.alt || image?.title;
      const actionLabel = isMapFallback
        ? (state?.map_action_label ?? (resolvedImage?.title ? `Open map for ${resolvedImage.title}` : "Open map"))
        : actionDescription
          ? `Open ${actionDescription}`
          : "Open image";
      const hasImage = hasImageSource(image);
      const isProduct = image?.refs?.some((ref) => ref.ref_type === "product");
      const product = productAnalyticsFromAction(state?.default_on_click_action);
      const canJoinCarousel =
        interactive &&
        !isLoading &&
        hasImage &&
        (!isDirect || directSource === "approved") &&
        !state?.default_on_click_action &&
        !images.some((item) => item.is_sensitive);
      const widgetDIL = DIL;
      const getCarouselGallery = canJoinCarousel ? widgetDIL.bindCarouselImages?.(() => images) : void 0;
      const needsLocalSizing = state == null;
      const frameMaxWidth =
        state?.frame_max_width ?? normalizedDimension(props.maxWidth) ?? (needsLocalSizing ? "100%" : void 0);
      const frameAspectRatio = state?.frame_aspect_ratio ?? props.aspectRatio;
      const presentation = state?.presentation;
      const radius = presentation?.radius ?? props.radius ?? "xl";
      const hasAuthoredDimensions = props.width != null || props.height != null;
      const authoredMaxHeight = isPixelDimension(props.maxHeight) ? normalizedDimension(props.maxHeight) : void 0;
      const localMaxHeight = needsLocalSizing && !hasAuthoredDimensions ? authoredMaxHeight : void 0;
      const unresolvedSize = frameAspectRatio == null ? localMaxHeight : void 0;
      const unresolvedWidth =
        localMaxHeight != null && frameAspectRatio != null
          ? unresolvedAspectWidth(localMaxHeight, frameAspectRatio)
          : unresolvedSize;
      const fallbackElement =
        props.fallback ??
        /* @__PURE__ */ __dil.jsx(
          "box",
          {
            align: "center",
            ariaLabel: "Image unavailable",
            background: "surface-tertiary",
            height: "100%",
            justify: "center",
            role: "img",
            width: "100%",
          },
          /* @__PURE__ */ __dil.jsx("icon", {
            color: "tertiary",
            name: "image-square",
            size: "lg",
          }),
        );
      const imageElement = /* @__PURE__ */ __dil.jsx(
        ImageContent,
        {
          key: isDirect ? props.src : void 0,
          alt,
          aspectRatio: frameAspectRatio,
          attributionOverlay: isDirect ? false : interactive ? true : "always",
          background: isProduct ? "#f3f3f3" : void 0,
          bitmapBlendMode: isProduct ? "darken" : void 0,
          contentCropFit: props.fit,
          containOutsideAspectRatio:
            isProduct && props.fit == null
              ? {
                  min: 0.6,
                  max: 1.8,
                }
              : void 0,
          fallback: fallbackElement,
          fit:
            props.fit ??
            (isProduct ? "cover" : (state?.image_fit ?? (isDirect && frameAspectRatio == null ? "contain" : "cover"))),
          frame: (presentation?.frame ?? props.frame ?? true) && !isLoading && hasImage,
          height: "100%",
          hideOnFailure: true,
          hoverZoom: true,
          minHeight: isProduct ? 0 : void 0,
          position: isProduct ? "center" : void 0,
          radius,
          saveTarget: isDirect || isMapFallback ? void 0 : image,
          searchImage: image,
          upgradeToFullRes: isMapFallback || void 0,
          secondaryAction:
            isDirect || isMapFallback
              ? void 0
              : imageShoppingAction(
                  image,
                  "AsyncImage",
                  props.__resolutionId ?? componentDataKey("AsyncImage", props),
                  canShopImage,
                ),
          width: "100%",
        },
        interactive
          ? /* @__PURE__ */ __dil.jsx(
              LinkImpression,
              {
                action: state?.default_on_click_action,
                disabled: isLoading,
                width: "100%",
                height: "100%",
              },
              /* @__PURE__ */ __dil.jsx("pressable", {
                ariaLabel: actionLabel,
                background: "transparent",
                disabled: isLoading,
                height: "100%",
                onClick: () => {
                  if (state?.default_on_click_action) return dispatchImageAction(state.default_on_click_action);
                  const gallery = getCarouselGallery?.();
                  if (gallery)
                    return GenUI.dispatchAction({
                      handler: "client",
                      type: "open_image_lightbox",
                      payload: {
                        source: "carousel",
                        images: gallery.images,
                        selected_index: gallery.selectedIndex,
                      },
                    });
                  GenUI.openImageLightbox(images, 0);
                },
                radius: "none",
                width: "100%",
              }),
            )
          : null,
      );
      return /* @__PURE__ */ __dil.jsx(
        "box",
        {
          ...(product ? productShownProps(product, !isLoading && hasImage) : {}),
          imageFrame: true,
          imageObservation: !isLoading && !hasImage ? "unavailable" : "active",
          ariaLabel: isLoading ? "Loading image" : void 0,
          aspectRatio: frameAspectRatio,
          background: "surface-tertiary",
          clip: true,
          flex: isPixelDimension(frameMaxWidth) ? "0 0 auto" : void 0,
          flexInRow: shouldFlexInRow(props, state) ? "with-sibling" : void 0,
          height:
            state?.frame_height ??
            normalizedDimension(props.height) ??
            (props.width != null || frameAspectRatio != null ? void 0 : unresolvedSize),
          maxHeight:
            (state?.max_height !== void 0 ? (state.max_height ?? void 0) : authoredMaxHeight) ??
            (isProduct ? "100%" : void 0),
          maxWidth: frameMaxWidth,
          minHeight: presentation?.min_height ?? props.minHeight,
          minWidth: presentation?.min_width ?? props.minWidth ?? 0,
          radius,
          role: isLoading ? "status" : void 0,
          width: state?.frame_width ?? normalizedDimension(props.width) ?? unresolvedWidth ?? "100%",
        },
        !isLoading && !hasImage ? fallbackElement : imageElement,
      );
    }

    //#endregion
    //#region internal/DotItems.dil.tsx
    function initial(title) {
      if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function")
        return new Intl.Segmenter().segment(title).containing(0)?.segment;
      return /^[ -~]([ -~]|$)/.test(title) ? title[0] : "•";
    }
    function DotItemView({ item, image, carousel }) {
      const imageState = image && {
        images: image.images,
        image_fit: image.image_fit,
      };
      const canReply = DIL.useAppData((data) => data.opGenui?.supportedClientActions?.includes("issue_new_turn"));
      const action = item.on_click;
      const legacy = action ? void 0 : item;
      const reply = action?.type === "send_message" ? action.message : void 0;
      const url = action?.type === "open_url" ? action.url : legacy?.url;
      const entity = action?.type === "open_entity" ? action.entity : legacy?.entity;
      const media = imageState
        ? /* @__PURE__ */ __dil.jsx(AsyncImage, {
            __state: imageState,
            alt: item.title,
            aspectRatio: carousel ? "4:3" : "1:1",
            maxWidth: carousel ? void 0 : "64px",
            fit: "cover",
            fallback: carousel
              ? /* @__PURE__ */ __dil.jsx("box", {
                  width: "100%",
                  height: "100%",
                })
              : void 0,
            radius: carousel ? "none" : "12px",
            frame: carousel ? false : void 0,
          })
        : carousel
          ? /* @__PURE__ */ __dil.jsx("box", {
              width: "100%",
              aspectRatio: "4:3",
              ariaHidden: true,
            })
          : /* @__PURE__ */ __dil.jsx(
              "box",
              {
                width: 64,
                height: 64,
                radius: "12px",
                background: item.emoji && !item.svg_path ? (item.emoji_background ?? "surface-secondary") : void 0,
                border: {
                  size: 1,
                  color: "subtle",
                },
                align: "center",
                justify: "center",
                ariaHidden: !item.emoji && !item.svg_path,
                clip: true,
              },
              item.svg_path
                ? /* @__PURE__ */ __dil.jsx(
                    "svg",
                    {
                      width: 24,
                      height: 24,
                      viewBox: "0 0 24 24",
                    },
                    /* @__PURE__ */ __dil.jsx("path", { d: item.svg_path }),
                  )
                : /* @__PURE__ */ __dil.jsx("text", { size: "xl" }, item.emoji || initial(item.title)),
            );
      const content = carousel
        ? /* @__PURE__ */ __dil.jsx(
            "col",
            {
              height: "100%",
              gap: 0,
            },
            media,
            /* @__PURE__ */ __dil.jsx(
              "box",
              {
                padding: {
                  top: 3,
                  left: 4,
                  right: 4,
                  bottom: 4,
                },
                gap: 1,
              },
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  size: "md",
                  strong: true,
                  headingLevel: 4,
                  lineHeight: 20,
                },
                item.title,
              ),
              item.subtitle
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      size: "sm",
                      color: "secondary",
                    },
                    item.subtitle,
                  )
                : null,
              item.description
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      size: "sm",
                      color: "secondary",
                    },
                    item.description,
                  )
                : null,
            ),
          )
        : /* @__PURE__ */ __dil.jsx(
            "row",
            {
              align: "start",
              gap: 4,
            },
            media,
            /* @__PURE__ */ __dil.jsx(
              "box",
              {
                flex: 1,
                gap: 0,
                minHeight: 64,
                justify: "center",
              },
              /* @__PURE__ */ __dil.jsx("text", { maxLines: 2 }, item.title),
              item.subtitle
                ? /* @__PURE__ */ __dil.jsx(
                    "text",
                    {
                      size: "sm",
                      color: "tertiary",
                    },
                    item.subtitle,
                  )
                : null,
            ),
          );
      if (reply && !entity && !url && canReply)
        return /* @__PURE__ */ __dil.jsx(
          "pressable",
          {
            width: "100%",
            height: carousel ? "100%" : void 0,
            direction: "col",
            capture: true,
            ariaLabel: reply === item.title ? item.title : item.title + ". " + reply,
            onClick: () => GenUI.issueNewTurn(reply),
          },
          content,
        );
      if (reply || (!entity && !url)) return content;
      return /* @__PURE__ */ __dil.jsx(
        "pressable",
        {
          width: "100%",
          height: carousel ? "100%" : void 0,
          capture: true,
          onClick: () =>
            entity
              ? GenUI.openEntityDetail(entity.category, entity.value, { location: entity.location })
              : GenUI.openUrl(url),
        },
        content,
      );
    }

    //#endregion
    //#region DotList.dil.tsx
    function DotList(props) {
      const { state } = useResolvedComponentResult("DotList", props);
      if (!state) return props.fallback ?? null;
      return /* @__PURE__ */ __dil.jsx(
        "excerpt",
        {
          variant: "inline",
          width: "full",
          layout: "list",
        },
        /* @__PURE__ */ __dil.jsx(
          "bubble",
          {
            id: "0",
            title: Array.from(state.items.map((item) => item.title).join(", "))
              .slice(0, 256)
              .join(""),
          },
          /* @__PURE__ */ __dil.jsx(
            "card",
            {
              radius: "24px",
              gap: 0,
              padding: 4,
            },
            state.items.map((item, i) =>
              /* @__PURE__ */ __dil.jsx(
                "box",
                {
                  key: i,
                  gap: 0,
                },
                i > 0
                  ? /* @__PURE__ */ __dil.jsx(
                      "row",
                      {
                        gap: 4,
                        height: "16px",
                        align: "center",
                      },
                      /* @__PURE__ */ __dil.jsx("box", { width: 64 }),
                      /* @__PURE__ */ __dil.jsx("box", {
                        flex: 1,
                        height: "1px",
                        border: {
                          bottom: {
                            size: 1,
                            color: "subtle",
                          },
                        },
                      }),
                    )
                  : null,
                /* @__PURE__ */ __dil.jsx(DotItemView, {
                  item,
                  image: state.images[i],
                  carousel: false,
                }),
              ),
            ),
          ),
        ),
      );
    }

    //#endregion
    return DotList;
  })();
  return __dilDefaultExport;
});
