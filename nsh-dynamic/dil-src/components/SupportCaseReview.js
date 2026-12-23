/* ChatGPT Intelligent UI 通用组件：SupportCaseReview
 * 来源：APK 内 DIL 组件源码，已移除 createComponent 包装并适配本地 DIL/NSH DSL（DIL hooks、GenUI、__dil.jsx）。
 */
__registerDilComponent("SupportCaseReview", function (DIL, GenUI, __dil) {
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
    //#region SupportCaseReview.dil.tsx
    function useServerActionsReady() {
      return DIL.useAppData((data) => data.opGenui?.nativeServerActions?.ready ?? false);
    }
    function Question({ state }) {
      const [answer, setAnswer] = DIL.useState("");
      const [sentOnRead, setSentOnRead] = DIL.useState("");
      const sendLock = DIL.useRef("");
      const serverActionsReady = useServerActionsReady();
      const question = state.question;
      if (!question || state.pending_input_request_id !== question.id) return null;
      if (!serverActionsReady) return /* @__PURE__ */ __dil.jsx("text", null, state.message);
      const choice = question.options.find((option) => option.id === answer);
      const text = question.type === "single_select" ? choice?.label : answer;
      return /* @__PURE__ */ __dil.jsx(
        "col",
        {
          align: "start",
          gap: 2,
        },
        question.type === "single_select"
          ? /* @__PURE__ */ __dil.jsx(
              "col",
              { gap: 2 },
              /* @__PURE__ */ __dil.jsx("text", null, state.message),
              /* @__PURE__ */ __dil.jsx(
                "radio-group",
                {
                  label: state.message,
                  direction: "col",
                  value: answer,
                  onChange: setAnswer,
                },
                question.options.map((option) =>
                  /* @__PURE__ */ __dil.jsx(
                    "radio",
                    {
                      key: option.id,
                      value: option.id,
                    },
                    option.label,
                  ),
                ),
              ),
            )
          : /* @__PURE__ */ __dil.jsx(
              "label",
              null,
              /* @__PURE__ */ __dil.jsx(
                "col",
                { gap: 2 },
                /* @__PURE__ */ __dil.jsx("text", null, state.message),
                /* @__PURE__ */ __dil.jsx("textarea", {
                  value: answer,
                  onChange: setAnswer,
                }),
              ),
            ),
        /* @__PURE__ */ __dil.jsx(
          "button",
          {
            pill: true,
            size: "md",
            color: "secondary",
            variant: "outline",
            disabled: !text?.trim() || sentOnRead === state.request_id,
            onClick: () => {
              if (!text?.trim() || sendLock.current === state.request_id) return;
              sendLock.current = state.request_id;
              setSentOnRead(state.request_id);
              Promise.resolve(
                GenUI.issueNewTurn(text, {
                  require_dispatch_acceptance: true,
                  followup_metadata: {
                    followups_v2_followup_clicked: true,
                    followups_v2_followup_source: "support",
                  },
                  append_to_current_leaf: true,
                }),
              ).then(
                (accepted) => {
                  if (accepted === false) {
                    sendLock.current = "";
                    setSentOnRead("");
                  }
                },
                () => {
                  sendLock.current = "";
                  setSentOnRead("");
                },
              );
            },
          },
          state.labels.continue,
        ),
      );
    }
    function Editor({ state }) {
      const [draft, setDraft] = DIL.useState(null);
      const [pending, setWaiting] = DIL.useState(false);
      const [notice, setNotice] = DIL.useState("");
      const lock = DIL.useRef(false);
      const waiting = pending && lock.current;
      const serverActionsReady = useServerActionsReady();
      const review = state.review;
      const labels = state.labels;
      const staleDraft = !!(draft && review && draft.reference !== review.review_reference);
      const claimed = state.submission_state !== "idle";
      const text = state.approved_issue_brief ?? draft?.text ?? review?.issue_brief ?? "";
      const tooLong = Array.from(text).length > 4e3;
      const lastStatusCheck = DIL.useRef("");
      async function dispatch(type, payload) {
        const result = await GenUI.dispatchAction({
          handler: "server",
          type,
          payload,
        });
        return result.status === "success" && result.response?.status === "success";
      }
      async function act(type) {
        if (lock.current || !serverActionsReady || !review) return;
        lock.current = true;
        setWaiting(true);
        setNotice("");
        lastStatusCheck.current = "";
        try {
          const payload = { displayed_review_reference: review.review_reference };
          if (
            !(await dispatch(
              type,
              type === "support_case_submit"
                ? {
                    ...payload,
                    issue_brief: text,
                  }
                : payload,
            ))
          )
            setNotice(labels.offline);
        } catch {
          setNotice(labels.offline);
        } finally {
          lock.current = false;
          setWaiting(false);
        }
      }
      DIL.useEffect(() => {
        if (!serverActionsReady || waiting || state.status !== "ready") return;
        if (!notice && (state.submission_state === "idle" || state.submission_state === "retryable")) return;
        const key = state.request_id + ":" + state.submission_state;
        if (lastStatusCheck.current === key) return;
        lastStatusCheck.current = key;
        dispatch("support_case_refresh", {}).then(
          (ok) => setNotice(ok ? "" : labels.offline),
          () => setNotice(labels.offline),
        );
      }, [serverActionsReady, waiting, state.status, state.request_id, state.submission_state, notice]);
      if (state.status === "submitted" && state.case)
        return /* @__PURE__ */ __dil.jsx(
          "card",
          { size: "full" },
          /* @__PURE__ */ __dil.jsx(
            "col",
            { gap: 2 },
            /* @__PURE__ */ __dil.jsx("title", { size: "md" }, `#${state.case.case_reference}`),
            /* @__PURE__ */ __dil.jsx("text", null, state.message),
            state.case.intake_status === "uncertain" &&
              /* @__PURE__ */ __dil.jsx("text", null, labels.intake_uncertain),
          ),
        );
      if (!review || state.status !== "ready") return /* @__PURE__ */ __dil.jsx("text", null, state.message);
      return /* @__PURE__ */ __dil.jsx(
        "col",
        { gap: 4 },
        /* @__PURE__ */ __dil.jsx(
          "card",
          {
            size: "full",
            padding: {
              x: 5,
              y: 3,
            },
            radius: 20,
            shadow: false,
          },
          /* @__PURE__ */ __dil.jsx(
            "label",
            null,
            /* @__PURE__ */ __dil.jsx(
              "col",
              { gap: 4 },
              /* @__PURE__ */ __dil.jsx(
                "text",
                {
                  size: "sm",
                  color: "secondary",
                },
                labels.title,
              ),
              /* @__PURE__ */ __dil.jsx("textarea", {
                name: "issue_brief",
                variant: "plain",
                rows: 5,
                autoResize: true,
                value: text,
                disabled: waiting || claimed || !!notice,
                invalid: tooLong,
                onChange: (value) =>
                  setDraft({
                    reference: draft?.reference ?? review.review_reference,
                    text: value,
                  }),
              }),
            ),
          ),
        ),
        tooLong && /* @__PURE__ */ __dil.jsx("text", null, labels.too_long),
        staleDraft &&
          !claimed &&
          /* @__PURE__ */ __dil.jsx(
            "col",
            { gap: 2 },
            /* @__PURE__ */ __dil.jsx("text", null, labels.changed),
            /* @__PURE__ */ __dil.jsx("text", null, review.issue_brief),
            /* @__PURE__ */ __dil.jsx(
              "row",
              { gap: 2 },
              /* @__PURE__ */ __dil.jsx("button", { onClick: () => setDraft(null) }, labels.use_current),
              /* @__PURE__ */ __dil.jsx(
                "button",
                {
                  onClick: () =>
                    setDraft({
                      reference: review.review_reference,
                      text,
                    }),
                },
                labels.keep,
              ),
            ),
          ),
        notice && /* @__PURE__ */ __dil.jsx("text", null, notice),
        /* @__PURE__ */ __dil.jsx(
          "row",
          { gap: 2 },
          /* @__PURE__ */ __dil.jsx(
            "button",
            {
              pill: true,
              size: "lg",
              color: "primary",
              variant: "solid",
              disabled:
                !serverActionsReady ||
                waiting ||
                !!notice ||
                (claimed && state.submission_state !== "retryable") ||
                staleDraft ||
                tooLong ||
                !text.trim(),
              onClick: () => act("support_case_submit"),
            },
            labels.submit,
          ),
          /* @__PURE__ */ __dil.jsx(
            "button",
            {
              pill: true,
              size: "lg",
              color: "secondary",
              variant: "outline",
              disabled:
                !serverActionsReady ||
                waiting ||
                (claimed && state.submission_state !== "discarding") ||
                (!!notice && state.submission_state !== "discarding"),
              onClick: () => act("support_case_discard"),
            },
            labels.discard,
          ),
        ),
        claimed &&
          state.submission_state !== "retryable" &&
          /* @__PURE__ */ __dil.jsx(
            "text",
            null,
            state.submission_state === "uncertain" ? labels.uncertain : labels.checking,
          ),
      );
    }
    function SupportCaseReview(props) {
      const { state, resolutionComplete } = useResolvedComponentResult("SupportCaseReview", props);
      if (!state)
        return resolutionComplete
          ? (props.fallback ?? null)
          : /* @__PURE__ */ __dil.jsx("loading-block", {
              width: "100%",
              height: 180,
            });
      if (state.question)
        return /* @__PURE__ */ __dil.jsx(Question, {
          key: state.question.id,
          state,
        });
      return /* @__PURE__ */ __dil.jsx(Editor, { state });
    }

    //#endregion
    return SupportCaseReview;
  })();
  return __dilDefaultExport;
});
