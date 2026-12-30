// Piil 同源联网搜索入口（Cloudflare Pages Functions）
// 浏览器请求 POST /api/search → 本函数通过 Service Binding 内部转发给 Worker（piil-api-proxy）
// 搜索与对话解耦：先获取实时搜索结果，再随 search_results 提交给 /api/chat/completions。
export async function onRequest(context) {
  const { request, env } = context;
  return env.CHAT_WORKER.fetch(request);
}
