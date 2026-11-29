# 内容生成器

两个生成器：`generate-llms` 与 `generate-faq`。它们从**实际抓取到的页面**里提取内容，不编造。

```sh
dsh-geo generate-llms https://journal123.com --out llms.txt
dsh-geo generate-faq https://journal123.com --out faq.json
```

也可以在 MCP 里调用：`geo_generate_llms`、`geo_generate_faq`。

## 为什么不编造

生成器的诱惑是“看起来内容更完整”：补一段摘要、凑几条 FAQ。但这个工具的整个前提是**证据可追溯**。如果生成器输出了站点上不存在的文字，那就是在向模型misrepresent 一个站点——这正好是我们在审计里批评的行为。

所以两个生成器都只做提取：

- **llms.txt 的分节**来自页面真实存在的 `<h2>`/`<h3>`，带真实 `id` 锚点；
- **FAQ 的答案**是那个小节自己的正文，不是重写的；
- 页面没有 meta description 时，输出会**明确说明缺失**，而不是编一句；
- 站点没有“问句式标题 + 真实答案”时，**不生成 FAQ 文档**，退出码 `4`。

## llms.txt

结构：

```text
# <站点名>

> <入口页的 meta description；没有就说明缺失>

Note: Google Search does not use this file. ...

## Pages
- [页面标题](URL)

## Sections
- [真实标题](URL#anchor) — 该小节正文摘录

## Machine-readable resources
- [sitemap](URL)
- [robots.txt](URL)
```

**重要**：Google Search 明确不使用 `llms.txt`。它服务于其他选择读取它的 agent 与工具。这句话写在生成的文件里，不只是文档里。

## FAQ JSON-LD

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    { "@type": "Question", "name": "...", "acceptedAnswer": { "@type": "Answer", "text": "..." } }
  ]
}
```

**重要**：Google 在 2023-08 把 FAQ 富媒体搜索结果限制到权威政府与健康站点，绝大多数站点已不再获得该富媒体结果。这段标记仍然合法、是机器可读结构，但**不是富媒体机会**。这句话同样写在输出里。

参考：[Google: HowTo 和常见问题解答富媒体搜索结果方面的变化](https://developers.google.com/search/blog/2023/08/howto-faq-changes)

## 边界

- 生成器**不修改站点**，只输出文本或 JSON；
- 不发布、不写入站点仓库，你自己决定放哪里；
- 不生成内容、不扩充内容、不做“改写优化”；
- 产物需要人工审阅后再上线。

## 退出码

| 码 | 含义 |
|---|---|
| 0 | 生成成功 |
| 4 | 无法生成 FAQ（站点没有可用的问句标题与答案） |
