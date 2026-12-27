// Piil 同源代理入口（Cloudflare Pages Functions）
// 浏览器请求 POST /api/chat/completions → 本函数通过 Service Binding 内部转发给 Worker（piil-api-proxy）
// 这样前端只访问同源 /api/chat/completions，不暴露 Worker 公网地址，也不需要浏览器直连上游。
//
// 文件位置（相对 Pages 项目根目录，不是构建输出目录）：functions/api/chat/completions.js
// Pages 项目「设置 → 绑定」需添加 Service Binding：变量名称必须为 CHAT_WORKER，服务选择 piil-api-proxy；
// 添加/修改绑定或修改本文件后，必须重新部署 Pages 才会生效。
export async function onRequest(context) {
  const { request, env } = context;
  return env.CHAT_WORKER.fetch(request);
}
