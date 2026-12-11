# dsh-toolcall-id-guard

一些 OpenAI 兼容上游在流式返回 `tool_calls` 时不带 `id`。Pi-ai 会存下空字符串，DSH 又把它原样写进助手消息块、`tool/call` 事件和等待中的 `tool/result`，最后被 `@deepseek-ai/dsh-session-format-v3-to-v4` 拒绝：

```text
format v4 tool/result at seq N requires toolCallId matching its tool source
```

整轮对话因此失败，表现为“本轮运行失败”。

这个插件在 `llm/stream` 瀑布上包一层流转换：只给空 id 补一个 `call_` 加 24 位十六进制的 id，同一个块里的 delta 和收尾 block 共用一个 id，已有 id 一律不动，也不原地修改 chunk。补出来的 id 同时出现在助手消息、工具调用事件、工具结果事件和回传给上游的 transcript 里，四处保持一致。

## 安装

把仓库放到本机任意位置，然后在 `$DSH_HOME/cordis.patch.yml`（默认 `~/.dsh/cordis.patch.yml`）里加一行：

```yaml
- insert:
    - id: toolcall-id-guard
      name: '/absolute/path/to/dsh-toolcall-id-guard/index.js'
```

重启 DSH 后生效。这是加载器级的本地入口，不需要 `dsh plugin add`，也不进 profile 的 `package.json`。

## 验证

插件挂载时会往 `$DSH_HOME/toolcall-id-guard.log` 写一行：

```text
2026-12-11T11:50:19.614Z mounted pid=14565
```

只有当上游真的漏了 id，才会再出现 `filled ...`：

```text
2026-12-11T12:03:41.002Z filled call_... block=0 name=search stage=tool-call-delta
```

只有 `mounted` 没有 `filled` 是正常的，说明加载成功、这段流没缺 id。日志只在本机追加，不联网，不写会话内容。

## 兼容性

在 DSH `0.2.2-rc.5`（macOS arm64 桌面宿主）上运行验证：插件挂载成功，`llm/stream` 拦截生效，未出现 turn 中断。宿主侧依赖只有 `llm/stream` 这个公开拦截点和 Cordis 的 `ctx.on`，0.2.x 线没有改名。

## 测试

```bash
node --test test/*.test.mjs
```

覆盖：空 id 的 delta 与收尾 block 共用同一 id、真实 id 不被覆盖、不同块 id 不冲突、非工具块原样透传、`apply` 注册的是全局 `llm/stream` 瀑布。

## 许可

MIT
