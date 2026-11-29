const app = document.getElementById('app');
app.innerHTML = `
  <main>
    <h1>Nova 看板</h1>
    <p>这是只存在于浏览器里的正文：任务、时间线、成员与自动化规则都在客户端渲染。</p>
    <p>不执行 JavaScript 的抓取器看到的只是一个空的 div，因此这段内容无法被检索或引用。</p>
  </main>
`;
export default app;