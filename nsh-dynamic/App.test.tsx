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
