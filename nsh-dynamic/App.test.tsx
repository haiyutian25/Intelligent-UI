import { expect, open, test } from "nsh/test";

function message(id: string, role: "user" | "assistant", text: string, segments: unknown[] = [], extra: Record<string, unknown> = {}) {
  return { id, role, text, isSystemNote: false, segments, ...extra };
}

const INITIAL = {
  dark: false,
  busy: false,
  messages: [
    message("1", "user", "hi"),
    message("2", "assistant", "# 今日总结\n正文 **加粗**\n\n- 项目一", [
      { id: "m2-b0", type: "markdown", text: "# 今日总结\n正文 **加粗**\n\n- 项目一", complete: true },
      {
        id: "m2-b1",
        type: "json",
        text: '{"total":25}',
        pretty: '{\n  "total": 25\n}',
        complete: true,
      },
    ]),
  ],
};

test("renders mixed markdown and json from host payload", async () => {
  const app = await open("./App.tsx", { host: { params: INITIAL } });
  const texts = app.texts();
  console.log("TEXTS", JSON.stringify(texts));
  expect(texts).toContain("hi");
  expect(texts).toContain("今日总结");
  expect(texts.some((text) => text.includes("正文"))).toBe(true);
  expect(texts.some((text) => text.includes("加粗"))).toBe(true);
  expect(texts.some((text) => text.includes("项目一"))).toBe(true);
  expect(texts.some((text) => text.includes("total"))).toBe(true);
  expect(texts).toContain("有效 JSON");
});

test("shows typing and placeholder while streaming, and renders compile errors", async () => {
  const app = await open("./App.tsx", { host: { params: INITIAL } });

  await app.host.send("chat", {
    dark: false,
    busy: true,
    messages: [
      message("1", "user", "hi"),
      message("2", "assistant", "", []),
    ],
  });
  expect(app.texts()).toContain("模型正在回复…");

  await app.host.send("chat", {
    dark: false,
    busy: true,
    messages: [
      message("1", "user", "hi"),
      message("2", "assistant", "```nsh\n<Card", [
        { id: "m2-b0", type: "nsh", source: "<Card", complete: false },
      ]),
    ],
  });
  expect(app.texts()).toContain("正在编译动态界面…");
  expect(app.texts()).not.toContain("模型正在回复…");

  await app.host.send("chat", {
    dark: false,
    busy: false,
    messages: [
      message("1", "user", "hi"),
      message("2", "assistant", "```nsh\n<Card>\n```", [
        { id: "m2-b0", type: "nsh", source: "<Card>", error: "标签 <Card> 尚未闭合", complete: true },
      ]),
    ],
  });
  expect(app.texts()).toContain("动态界面编译失败");
  expect(app.texts().some((text) => text.includes("尚未闭合"))).toBe(true);
});

test("renders and updates nsh program in the single chat runtime", async () => {
  const app = await open("./App.tsx", {
    host: {
      params: {
        dark: false,
        busy: true,
        messages: [
          message("1", "assistant", "", [
            {
              id: "m1-b0",
              type: "nsh",
              source: "<card><text>第一版</text></card>",
              program: 'return __ui("card", { "gap": (2) }, __ui("text", {}, "第一版"));',
              complete: false,
            },
          ]),
        ],
      },
    },
  });
  expect(app.texts()).toContain("第一版");

  await app.host.send("chat", {
    dark: false,
    busy: true,
    messages: [
      message("1", "assistant", "", [
        {
          id: "m1-b0",
          type: "nsh",
          source: "<card><text>第二版</text></card>",
          program: 'return __ui("card", { "gap": (2) }, __ui("text", {}, "第二版"));',
          complete: false,
        },
      ]),
    ],
  });
  expect(app.texts()).toContain("第二版");
  expect(app.texts()).not.toContain("第一版");
});

test("renders restored DIL components and hook state in the chat runtime", async () => {
  const app = await open("./App.tsx", {
    host: {
      params: {
        dark: false,
        busy: true,
        messages: [
          message("1", "assistant", "", [
            {
              id: "m1-b0",
              type: "nsh",
              source: '<card><ChecklistWidget sections={[{name:"任务",items:["需求分析"]}]} /></card>',
              program:
                'return __ui("card", { "gap": (2) }, __ui("ChecklistWidget", { "sections": [{ "name": "任务", "items": ["需求分析", "界面设计"] }] }), __ui("text", {}, "完成度：60%"));',
              complete: true,
            },
          ]),
          message("2", "assistant", "", [
            {
              id: "m2-b0",
              type: "nsh",
              source: "function Counter(){...}",
              program:
                'function Counter() { const [count, setCount] = DIL.useState(0); return __ui("row", { "gap": (1) }, __ui("text", {}, count), __ui("button", { "onClick": (() => setCount(count + 1)) }, "加一")); } return __ui((typeof Counter !== "undefined" ? Counter : "Counter"), {  });',
              complete: true,
            },
          ]),
        ],
      },
    },
  });
  const texts = app.texts();
  expect(texts).toContain("任务");
  expect(texts).toContain("需求分析");
  expect(texts).toContain("完成度：60%");
  expect(texts).toContain("0");
  expect(texts).toContain("加一");
});

test("dynamic input keeps state and dispatches GenUI action with per-block id", async () => {
  const program = [
    'function Form() {',
    '  const [name, setName] = DIL.useState("");',
    '  const [saved, setSaved] = DIL.useState(false);',
    '  return __ui("card", { "gap": (2) },',
    '    __ui("input", { "value": name, "placeholder": "昵称", "onChange": (v) => setName(v) }),',
    '    __ui("text", {}, name ? ("当前：" + name) : "未填写"),',
    '    __ui("button", { "onClick": () => { setSaved(true); GenUI.dispatchAction({ "type": "set_nickname", "payload": { "name": name } }); } }, saved ? "已保存" : "保存"));',
    '}',
    'return __ui((typeof Form !== "undefined" ? Form : "Form"), {  });',
  ].join("\n");
  const app = await open("./App.tsx", {
    host: {
      params: {
        dark: false,
        busy: false,
        messages: [
          message("1", "assistant", "", [
            { id: "m1-b0", type: "nsh", source: "<Form />", program, complete: true },
          ]),
        ],
      },
      handlers: { "ui.action": (data: unknown) => data },
    },
  });
  expect(app.texts()).toContain("未填写");
  await app.type("text:昵称", "milk");
  expect(app.texts()).toContain("当前：milk");
  await app.press("text:保存");
  expect(app.texts()).toContain("已保存");
  const calls = app.host.calls();
  const actionCall = calls.find((call) => call.name === "ui.action");
  expect(actionCall).toBeTruthy();
  expect((actionCall!.data as Record<string, unknown>).blockId).toBe("m1-b0");
  expect((actionCall!.data as Record<string, unknown>).action).toBe("set_nickname");
});

test("dynamic button state update re-renders", async () => {
  const program = [
    'function Counter() {',
    '  const [count, setCount] = DIL.useState(0);',
    '  return __ui("col", { "gap": (1) }, __ui("text", {}, "计数：" + count), __ui("button", { "onClick": () => setCount(count + 1) }, "加一"));',
    '}',
    'return __ui((typeof Counter !== "undefined" ? Counter : "Counter"), {  });',
  ].join("\n");
  const app = await open("./App.tsx", {
    host: {
      params: {
        dark: false,
        busy: false,
        messages: [
          message("1", "assistant", "", [
            { id: "m1-b0", type: "nsh", source: "<Counter />", program, complete: true },
          ]),
        ],
      },
      handlers: { "ui.action": (data: unknown) => data },
    },
  });
  expect(app.texts()).toContain("计数：0");
  await app.press("text:加一");
  expect(app.texts()).toContain("计数：1");
});
