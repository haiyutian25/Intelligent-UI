import { expect, open, test } from "nsh/test";

const SPEC = {
  title: "回复卡片",
  subtitle: "副标题",
  badge: "NSH",
  metrics: [{ label: "模型", value: "deepseek-flash", hint: "DeepSeek" }],
  chips: ["Agent Loop"],
  actionLabel: "查看详情",
};

function message(id: string, role: "user" | "assistant", text: string, spec: unknown = null) {
  return { id, role, text, isSystemNote: false, spec };
}

test("renders the chat list from host params and follows host updates", async () => {
  const app = await open("./App.tsx", {
    host: {
      params: {
        dark: false,
        busy: false,
        messages: [
          message("1", "user", "hi"),
          message("2", "assistant", "你好", SPEC),
        ],
      },
      handlers: {
        "chat.action": { ok: true, message: "宿主已收到「查看详情」" },
      },
    },
  });

  expect(app.texts()).toContain("hi");
  expect(app.texts()).toContain("你好");
  expect(app.texts()).toContain("回复卡片");
  expect(app.texts()).toContain("deepseek-flash");

  await app.host.send("chat", {
    dark: false,
    busy: true,
    messages: [
      message("1", "user", "hi"),
      message("2", "assistant", "你好", SPEC),
      message("3", "assistant", ""),
    ],
  });
  expect(app.texts()).toContain("模型正在回复…");

  await app.host.send("chat", {
    dark: false,
    busy: true,
    messages: [
      message("1", "user", "hi"),
      message("2", "assistant", "你好", SPEC),
      message("3", "assistant", "流式内容"),
    ],
  });
  expect(app.texts()).toContain("流式内容");
  expect(app.texts()).not.toContain("模型正在回复…");

  await app.press("text:查看详情");
  expect(app.texts()).toContain("宿主已收到「查看详情」");
  expect(app.host.calls()).toEqual([
    { name: "chat.action", data: { title: "回复卡片", action: "查看详情" } },
  ]);
});
