/*
 * ============================================================================
 * Piil Agent 模式（纯前端实现，独立脚本）
 * ============================================================================
 *
 * 设计参考 DeepSeek Harness（dsh）的核心思想（不引入 dsh 运行时）：
 *   1. 工具以声明式 schema 注册；执行经过 pre-execute → 审批 → execute → post-execute 流水线
 *   2. Agent 轮次（turn）= 零个或多个步骤（step）；每个步骤 = 一次模型请求 + 它调用的工具
 *   3. 会话日志（session.messages）是模型可见上下文的唯一来源，按顺序记录 user / assistant / tool
 *   4. 取消：AbortController 中断模型请求与工具执行；未完成的步骤整体回滚，不留下半截工具结果
 *   5. 模型提供方抽象为适配器（OpenAI 兼容 / Anthropic 原生），协议可替换、可注册新适配器
 *
 * 移动端交互（排队消息 / 立即发送 / 撤回 / 工具审批卡 / 底部弹层 / 返回键关闭弹层）参考了
 * 第三方 Android 客户端 DSH Go 的对话交互思路，仅借鉴交互模式，未使用其任何代码、名称或美术资源。
 *
 * 对外扩展入口：window.PiilAgent（见文件末尾）
 *   - PiilAgent.tools.register(tool)     注册新工具
 *   - PiilAgent.adapters.register(name, adapter)  注册新模型适配器
 *   - PiilAgent.ui / engine / config / sessions   调试与集成
 * ============================================================================
 */
(function () {
  'use strict';

  /* ====================================================================== */
  /* 1. 常量与预设                                                          */
  /* ====================================================================== */

  var AGENT_MAX_STEPS = 12;            // 单轮最大步骤数（安全上限）
  var AGENT_MODEL_TIMEOUT_MS = 90000;  // 单次模型请求超时
  var AGENT_TOOL_TIMEOUT_MS = 15000;   // 单个工具默认超时
  var AGENT_TEST_TIMEOUT_MS = 10000;   // 连接测试 / 获取模型超时
  var AGENT_TOOL_RESULT_LIMIT = 4000;  // 工具结果最多回填 4000 字符
  var AGENT_MEMORY_VALUE_LIMIT = 2000; // save_memory 单条 value 长度上限
  var AGENT_MAX_SESSIONS = 20;         // 本地最多保留的会话数
  var AGENT_EXPORT_LIST_LIMIT = 20;    // read_memory 列表最多展示条数
  var LOGO_URL = 'https://www.pinkoc.top/logo.png';

  var STORAGE = {
    profiles: 'piil-agent-profiles-v1',   // { activeId, profiles: [...] }（含 API 密钥，仅本机）
    tools: 'piil-agent-tools-v1',         // { searchProvider, searchTemplate, proxyTemplate }
    approvals: 'piil-agent-approvals-v1', // { [toolName]: true } “始终允许”的工具
    sessions: 'piil-agent-sessions-v1',   // { activeId, sessions: [...] }
    memory: 'piil-agent-memory-v1',       // { [key]: { value, updatedAt } } 跨会话记忆
    onboarded: 'piil-agent-onboarded-v1'  // 首次进入 Agent 模式是否已引导配置
  };

  var OFFICIAL_PROFILE_ID = 'piil-official';

  // 常见模型服务商目录（参考 DSH Go / DeepSeek Harness 的渠道预设思路：选服务商后自动填充 Base URL）
  var PROVIDER_PRESETS = {
    piil: {
      label: 'Piil 官方',
      baseUrl: 'https://piil.pinkoc.top/v1',
      requiresKey: true,
      compat: true,
      hint: 'Piil 官方接口：OpenAI Chat Completions 兼容（POST /v1/chat/completions），需要填写你自己的 API 密钥。'
    },
    deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', requiresKey: true, compat: true, hint: 'OpenAI 兼容接口，模型示例：deepseek-chat、deepseek-reasoner。' },
    openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', requiresKey: true, compat: true, hint: 'OpenAI 官方接口，模型示例：gpt-4o、gpt-4o-mini。' },
    anthropic: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', requiresKey: true, compat: false, hint: '默认关闭“OpenAI 兼容模式”，按 Anthropic Messages 原生协议请求（/messages，x-api-key）；也可勾选兼容模式走兼容端点。' },
    openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', requiresKey: true, compat: true, hint: 'OpenAI 兼容聚合接口，模型名形如 provider/model。' },
    moonshot: { label: 'Moonshot（Kimi）', baseUrl: 'https://api.moonshot.cn/v1', requiresKey: true, compat: true, hint: 'OpenAI 兼容接口，模型示例：moonshot-v1-8k、kimi-latest。' },
    zhipu: { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', requiresKey: true, compat: true, hint: 'OpenAI 兼容接口，模型示例：glm-4-flash、glm-4-plus。' },
    dashscope: { label: '阿里云百炼', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', requiresKey: true, compat: true, hint: '百炼 OpenAI 兼容模式，模型示例：qwen-plus、qwen-turbo。' },
    siliconflow: { label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', requiresKey: true, compat: true, hint: 'OpenAI 兼容接口，模型名以服务商模型广场为准。' },
    ollama: { label: 'Ollama（本地）', baseUrl: 'http://localhost:11434/v1', requiresKey: false, compat: true, hint: '本机 Ollama 的 OpenAI 兼容端点，无需密钥。注意：Android 客户端默认禁止明文 HTTP，需使用 HTTPS 隧道或改用桌面端。' },
    custom: { label: '自定义', baseUrl: '', requiresKey: false, compat: true, hint: '请填写完整的 Base URL（以 /v1 结尾的 OpenAI 兼容根地址，或 Anthropic 原生根地址）。' }
  };

  var SEARCH_PROVIDERS = {
    duckduckgo: { label: 'DuckDuckGo 即时回答（默认，免密钥）' },
    wikipedia: { label: 'Wikipedia 搜索（中文，免密钥）' },
    pollinations: { label: 'Pollinations 搜索（免费额度有限）' },
    custom: { label: '自定义搜索 URL 模板' }
  };

  var POLLINATIONS_SEARCH_TEMPLATE = 'https://text.pollinations.ai/search?q={query}';

  var DEFAULT_TOOL_SETTINGS = {
    searchProvider: 'duckduckgo',
    searchTemplate: '',
    proxyTemplate: 'https://r.jina.ai/{url}'
  };

  var SAMPLE_PROMPTS = [
    '现在几点了？',
    '计算 (128 × 36 + 88) ÷ 4',
    '记住我偏好简洁的回答',
    '搜索：DeepSeek Harness 是什么'
  ];

  var SEND_ICON_SVG = '<line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline>';
  var STOP_ICON_SVG = '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"></rect>';

  /* ====================================================================== */
  /* 2. 通用工具函数                                                        */
  /* ====================================================================== */

  function newId(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isValidHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
      var parsed = new URL(value.trim());
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (err) {
      return false;
    }
  }

  function joinUrl(base, path) {
    var left = String(base || '').trim().replace(/\/+$/, '');
    var right = String(path || '').replace(/^\/+/, '');
    return left + '/' + right;
  }

  function safeParseObject(text) {
    if (isObject(text)) return text;
    if (typeof text === 'string' && text.trim()) {
      try {
        var parsed = JSON.parse(text);
        if (isObject(parsed)) return parsed;
      } catch (err) { /* ignore */ }
    }
    return {};
  }

  function looksLikeAbort(err) {
    return !!(err && (err.name === 'AbortError' || err.name === 'TimeoutError'));
  }

  function isSignalAbort(err, signal) {
    return !!(signal && signal.aborted) || !!(err && err.name === 'AbortError');
  }

  function normalizeAbortError(signal) {
    if (signal && signal.reason) return signal.reason;
    return new DOMException('操作已取消', 'AbortError');
  }

  function abortErrorFromSignal(signal) {
    if (signal && signal.reason) return signal.reason;
    return new DOMException('用户已停止', 'AbortError');
  }

  /** 带超时的 fetch：timeoutMs 触发 TimeoutError；parentSignal 触发 AbortError（用户停止） */
  function fetchWithTimeout(url, options, parentSignal, timeoutMs) {
    var controller = new AbortController();
    var timedOut = false;
    var timeoutReason = new DOMException('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）', 'TimeoutError');
    var timer = setTimeout(function () {
      timedOut = true;
      controller.abort(timeoutReason);
    }, timeoutMs);
    var onParentAbort = function () {
      controller.abort(new DOMException('用户已停止', 'AbortError'));
    };
    if (parentSignal) {
      if (parentSignal.aborted) onParentAbort();
      else parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    return fetch(url, Object.assign({}, options, { signal: controller.signal }))
      .catch(function (err) {
        if (timedOut) throw timeoutReason;
        throw err;
      })
      .finally(function () {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
      });
  }

  /** 在 timeoutMs 内运行 fn(signal)，超时通过 AbortController 传播给 fn */
  function withTimeout(fn, timeoutMs, label) {
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort(new DOMException((label || '操作') + '超时（' + Math.round(timeoutMs / 1000) + ' 秒）', 'TimeoutError'));
    }, timeoutMs);
    return Promise.resolve()
      .then(function () { return fn(controller.signal); })
      .catch(function (err) {
        if (controller.signal.aborted) throw normalizeAbortError(controller.signal);
        throw err;
      })
      .finally(function () { clearTimeout(timer); });
  }

  /** 等待 promise，同时响应取消信号（保证取消时立刻 reject，不留下悬挂等待） */
  function awaitWithAbort(promise, signal) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var onAbort = function () {
        if (settled) return;
        settled = true;
        reject(abortErrorFromSignal(signal));
      };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(function (value) {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      }, function (err) {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(err);
      });
    });
  }

  /** 错误信息脱敏：绝不把 API 密钥或 Bearer Token 暴露到界面 / 消息中 */
  function sanitizeError(err, profile) {
    var msg = err && err.message ? String(err.message) : String(err == null ? '未知错误' : err);
    var key = profile && profile.apiKey ? String(profile.apiKey) : '';
    if (key && key.length >= 4) msg = msg.split(key).join('***');
    msg = msg.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ***');
    msg = msg.replace(/sk-[A-Za-z0-9_\-]{8,}/g, 'sk-***');
    msg = msg.replace(/x-api-key["':\s]+[A-Za-z0-9._\-]+/gi, 'x-api-key: ***');
    return msg.length > 400 ? msg.slice(0, 400) + '…' : msg;
  }

  function createApiError(status, data, rawText) {
    var detail = '';
    if (data && data.error) {
      detail = typeof data.error === 'string' ? data.error : (data.error.message || JSON.stringify(data.error));
    } else if (data && data.message) {
      detail = String(data.message);
    }
    if (!detail && rawText) detail = String(rawText).replace(/\s+/g, ' ').trim().slice(0, 200);
    var err = new Error('HTTP ' + status + (detail ? '：' + detail : ''));
    err.status = status;
    return err;
  }

  function stripHtml(value) {
    return String(value == null ? '' : value).replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  }

  function formatDuration(ms) {
    if (ms == null || !isFinite(ms)) return '';
    if (ms < 1000) return Math.max(0, Math.round(ms)) + 'ms';
    return (ms / 1000).toFixed(1) + 's';
  }

  function readJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (err) {
      return fallback;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (err) {
      return false;
    }
  }

  /* ====================================================================== */
  /* 3. 存储层：模型配置 / 工具设置 / 审批 / 记忆                             */
  /* ====================================================================== */

  function createOfficialProfile() {
    return {
      id: OFFICIAL_PROFILE_ID,
      name: 'Piil 官方',
      provider: 'piil',
      baseUrl: PROVIDER_PRESETS.piil.baseUrl,
      apiKey: '',
      model: '',
      useOpenAICompat: true
    };
  }

  function normalizeProfile(profile) {
    return {
      id: typeof profile.id === 'string' && profile.id ? profile.id : AgentConfig.newId(),
      name: typeof profile.name === 'string' ? profile.name : '',
      provider: PROVIDER_PRESETS[profile.provider] ? profile.provider : 'custom',
      baseUrl: typeof profile.baseUrl === 'string' ? profile.baseUrl : '',
      apiKey: typeof profile.apiKey === 'string' ? profile.apiKey : '',
      model: typeof profile.model === 'string' ? profile.model : '',
      useOpenAICompat: profile.useOpenAICompat !== false
    };
  }

  function providerRequiresKey(profile) {
    var preset = PROVIDER_PRESETS[profile && profile.provider] || PROVIDER_PRESETS.custom;
    return preset.requiresKey === true;
  }

  /** 模型配置（多套配置，密钥仅保存在本机 localStorage） */
  var AgentConfig = {
    state: { activeId: OFFICIAL_PROFILE_ID, profiles: [createOfficialProfile()] },
    toolSettings: Object.assign({}, DEFAULT_TOOL_SETTINGS),

    load: function () {
      var saved = readJsonStorage(STORAGE.profiles, null);
      if (isObject(saved) && Array.isArray(saved.profiles) && saved.profiles.length) {
        var profiles = saved.profiles.filter(function (p) { return isObject(p) && p.id; }).map(normalizeProfile);
        if (profiles.length) {
          this.state.profiles = profiles;
          this.state.activeId = profiles.some(function (p) { return p.id === saved.activeId; }) ? saved.activeId : profiles[0].id;
        }
      }
      var tools = readJsonStorage(STORAGE.tools, null);
      if (isObject(tools)) {
        this.toolSettings = {
          searchProvider: SEARCH_PROVIDERS[tools.searchProvider] ? tools.searchProvider : DEFAULT_TOOL_SETTINGS.searchProvider,
          searchTemplate: typeof tools.searchTemplate === 'string' ? tools.searchTemplate : '',
          proxyTemplate: typeof tools.proxyTemplate === 'string' ? tools.proxyTemplate : DEFAULT_TOOL_SETTINGS.proxyTemplate
        };
      }
    },

    persist: function () {
      return writeJsonStorage(STORAGE.profiles, { activeId: this.state.activeId, profiles: this.state.profiles });
    },

    persistTools: function () {
      return writeJsonStorage(STORAGE.tools, this.toolSettings);
    },

    newId: function () { return newId('p'); },

    activeProfile: function () {
      return this.getProfile(this.state.activeId) || this.state.profiles[0] || null;
    },

    getProfile: function (id) {
      return this.state.profiles.find(function (p) { return p.id === id; }) || null;
    },

    addProfile: function (profile) {
      this.state.profiles.push(normalizeProfile(profile));
    },

    updateProfile: function (profile) {
      var index = this.state.profiles.findIndex(function (p) { return p.id === profile.id; });
      if (index >= 0) this.state.profiles[index] = normalizeProfile(profile);
      else this.addProfile(profile);
    },

    removeProfile: function (id) {
      this.state.profiles = this.state.profiles.filter(function (p) { return p.id !== id; });
      if (!this.state.profiles.length) this.state.profiles.push(createOfficialProfile());
      if (!this.state.profiles.some(function (p) { return p.id === this.activeId; }, this)) {
        this.state.activeId = this.state.profiles[0].id;
      }
    },

    setActive: function (id) {
      if (!this.getProfile(id)) return false;
      this.state.activeId = id;
      return true;
    },

    /** 配置是否完整可用：Base URL 合法、模型名非空、需要的服务商已填密钥 */
    isUsable: function (profile) {
      if (!profile) return false;
      if (!isValidHttpUrl(profile.baseUrl)) return false;
      if (!String(profile.model || '').trim()) return false;
      if (providerRequiresKey(profile) && !String(profile.apiKey || '').trim()) return false;
      return true;
    }
  };

  /** 跨会话记忆（save_memory / read_memory 工具使用） */
  var AgentMemory = {
    read: function () {
      var store = readJsonStorage(STORAGE.memory, {});
      return isObject(store) ? store : {};
    },
    write: function (store) {
      return writeJsonStorage(STORAGE.memory, store);
    }
  };

  /** 工具审批策略：记录用户选择“始终允许”的工具，可在配置 → 工具设置中撤销 */
  var AgentApprovals = {
    map: {},
    load: function () {
      var saved = readJsonStorage(STORAGE.approvals, {});
      this.map = {};
      if (isObject(saved)) {
        Object.keys(saved).forEach(function (name) { if (saved[name] === true) this.map[name] = true; }, this);
      }
    },
    save: function () { writeJsonStorage(STORAGE.approvals, this.map); },
    isAlways: function (name) { return this.map[name] === true; },
    allow: function (name) { this.map[name] = true; this.save(); },
    revoke: function (name) { delete this.map[name]; this.save(); },
    list: function () {
      var map = this.map || {};
      return Object.keys(map).filter(function (name) { return map[name] === true; });
    }
  };

  /* ====================================================================== */
  /* 4. 会话日志：内存数组模拟，持久化到 localStorage，可切换 / 清空 / 导出     */
  /* ====================================================================== */

  function normalizeStoredMessage(m) {
    var copy = {
      id: typeof m.id === 'string' ? m.id : newId('msg'),
      role: m.role,
      ts: Number(m.ts) || Date.now(),
      content: typeof m.content === 'string' ? m.content : ''
    };
    if (Array.isArray(m.tool_calls)) copy.tool_calls = m.tool_calls;
    if (m.tool_call_id) copy.tool_call_id = m.tool_call_id;
    if (m.name) copy.name = m.name;
    if (isObject(m.meta)) copy.meta = m.meta;
    if (m.isError) copy.isError = true;
    return copy;
  }

  var AgentSessions = {
    state: { sessions: [], activeId: null },

    load: function () {
      var saved = readJsonStorage(STORAGE.sessions, null);
      var loaded = false;
      if (isObject(saved) && Array.isArray(saved.sessions) && saved.sessions.length) {
        var sessions = saved.sessions.filter(function (s) { return isObject(s) && typeof s.id === 'string'; }).map(function (s) {
          return {
            id: s.id,
            title: typeof s.title === 'string' && s.title ? s.title : '新会话',
            profileId: typeof s.profileId === 'string' ? s.profileId : AgentConfig.state.activeId,
            createdAt: Number(s.createdAt) || Date.now(),
            updatedAt: Number(s.updatedAt) || Date.now(),
            messages: Array.isArray(s.messages) ? s.messages.filter(function (m) { return isObject(m) && typeof m.role === 'string'; }).map(normalizeStoredMessage) : []
          };
        });
        if (sessions.length) {
          this.state.sessions = sessions.slice(0, AGENT_MAX_SESSIONS);
          this.state.activeId = sessions.some(function (s) { return s.id === saved.activeId; }) ? saved.activeId : sessions[0].id;
          loaded = true;
        }
      }
      if (!loaded) this.create({ profileId: AgentConfig.state.activeId });
    },

    persist: function () {
      return writeJsonStorage(STORAGE.sessions, { activeId: this.state.activeId, sessions: this.state.sessions });
    },

    create: function (options) {
      var profileId = (options && options.profileId) || AgentConfig.state.activeId;
      var session = {
        id: newId('s'),
        title: '新会话',
        profileId: profileId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: []
      };
      this.state.sessions.unshift(session);
      if (this.state.sessions.length > AGENT_MAX_SESSIONS) this.state.sessions.length = AGENT_MAX_SESSIONS;
      this.state.activeId = session.id;
      this.persist();
      return session;
    },

    current: function () {
      var id = this.state.activeId;
      return this.state.sessions.find(function (s) { return s.id === id; }) || this.state.sessions[0] || null;
    },

    setActive: function (id) {
      if (this.state.sessions.some(function (s) { return s.id === id; })) {
        this.state.activeId = id;
        this.persist();
      }
      return this.current();
    },

    touch: function (session, titleFrom) {
      if (!session) return;
      session.updatedAt = Date.now();
      if (titleFrom && (!session.title || session.title === '新会话')) {
        var clean = String(titleFrom).replace(/\s+/g, ' ').trim();
        session.title = clean ? clean.slice(0, 24) + (clean.length > 24 ? '…' : '') : '新会话';
      }
    },

    label: function (session) {
      var title = session && session.title ? session.title : '新会话';
      var date = new Date((session && (session.updatedAt || session.createdAt)) || Date.now());
      var pad = function (n) { return String(n).padStart(2, '0'); };
      return title + ' · ' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    },

    /** 按完整会话日志构造导出 JSON（不包含 API 密钥） */
    buildExport: function (session) {
      var profile = AgentConfig.activeProfile();
      return {
        app: 'Piil',
        kind: 'agent-session',
        exportedAt: new Date().toISOString(),
        profile: profile ? {
          name: profile.name,
          provider: profile.provider,
          providerLabel: (PROVIDER_PRESETS[profile.provider] || PROVIDER_PRESETS.custom).label,
          baseUrl: profile.baseUrl,
          model: profile.model,
          protocol: AgentAdapters.protocolOf(profile),
          useOpenAICompat: profile.useOpenAICompat !== false
        } : null,
        session: {
          id: session.id,
          title: session.title,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          messages: session.messages
        }
      };
    }
  };

  /* ====================================================================== */
  /* 5. 模型适配器（可替换、可注册）                                         */
  /* ====================================================================== */

  function openAIHeaders(profile, withJson) {
    var headers = { Accept: 'application/json' };
    if (withJson) headers['Content-Type'] = 'application/json';
    if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
    return headers;
  }

  function toOpenAIMessage(m) {
    if (m.role === 'system') return { role: 'system', content: String(m.content || '') };
    if (m.role === 'user') return { role: 'user', content: String(m.content || '') };
    if (m.role === 'assistant') {
      var out = { role: 'assistant', content: String(m.content || '') };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        out.tool_calls = m.tool_calls.map(function (tc) {
          return { id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.arguments || '{}' } };
        });
      }
      return out;
    }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content || '') };
    return null;
  }

  function normalizeModelList(data) {
    var arr = [];
    if (Array.isArray(data)) arr = data;
    else if (isObject(data)) {
      if (Array.isArray(data.data)) arr = data.data;
      else if (Array.isArray(data.models)) arr = data.models;
    }
    return arr.map(function (item) {
      if (typeof item === 'string') return item;
      if (isObject(item)) return String(item.id || item.name || item.model || '');
      return '';
    }).filter(Boolean);
  }

  var AgentAdapters = {
    registry: {},

    /** 注册模型适配器；adapter 需实现 chat({ profile, messages, tools, signal, maxTokens })，可选 listModels(profile, signal) */
    register: function (name, adapter) {
      if (!name || !adapter || typeof adapter.chat !== 'function') {
        throw new Error('适配器无效：需要 { chat({ profile, messages, tools, signal, maxTokens }) }');
      }
      this.registry[name] = adapter;
      return function () { delete AgentAdapters.registry[name]; };
    },

    protocolOf: function (profile) {
      return profile && profile.useOpenAICompat === false ? 'anthropic' : 'openai';
    },

    forProfile: function (profile) {
      var name = this.protocolOf(profile);
      return this.registry[name] || this.registry.openai;
    },

    listModels: function (profile, timeoutMs) {
      var adapter = this.forProfile(profile);
      if (typeof adapter.listModels !== 'function') {
        return Promise.reject(new Error('当前适配器不支持读取模型列表，请手动填写模型名称'));
      }
      return withTimeout(function (signal) { return adapter.listModels(profile, signal); }, timeoutMs || AGENT_TEST_TIMEOUT_MS, '获取模型列表');
    },

    /**
     * 连接测试：优先读取 /models（不消耗 token）；服务未实现时退回一次最小对话请求（max_tokens = 1）。
     * 返回 { mode: 'models' | 'chat', models: string[] }
     */
    test: function (profile, timeoutMs) {
      var adapter = this.forProfile(profile);
      var limit = timeoutMs || AGENT_TEST_TIMEOUT_MS;
      return withTimeout(function (signal) {
        var tryChat = function () {
          return adapter.chat({
            profile: profile,
            messages: [{ role: 'system', content: 'You are a connection test.' }, { role: 'user', content: 'ping' }],
            tools: [],
            signal: signal,
            maxTokens: 1
          }).then(function () { return { mode: 'chat', models: [] }; });
        };
        if (typeof adapter.listModels !== 'function') {
          if (!profile.model) return Promise.reject(new Error('请先填写模型名称'));
          return tryChat();
        }
        return adapter.listModels(profile, signal).then(function (models) {
          return { mode: 'models', models: Array.isArray(models) ? models : [] };
        }, function (err) {
          if (!profile.model) throw err;
          var status = err && err.status;
          if (status === 400 || status === 404 || status === 405 || status === 501) return tryChat();
          throw err;
        });
      }, limit, '连接测试');
    }
  };

  // ---------- 适配器 1：OpenAI Chat Completions 兼容（Piil 官方 / DeepSeek / OpenAI / 大多数自定义端点） ----------
  AgentAdapters.register('openai', {
    label: 'OpenAI 兼容',
    chat: function (params) {
      var profile = params.profile;
      var messages = (params.messages || []).map(toOpenAIMessage).filter(Boolean);
      var body = { model: profile.model, messages: messages, stream: false };
      if (params.maxTokens) body.max_tokens = params.maxTokens;
      var tools = params.tools || [];
      if (tools.length) {
        body.tools = tools.map(function (t) {
          return { type: 'function', function: { name: t.name, description: t.description || '', parameters: t.parameters || { type: 'object', properties: {} } } };
        });
        body.tool_choice = 'auto';
      }
      return fetchWithTimeout(joinUrl(profile.baseUrl, '/chat/completions'), {
        method: 'POST',
        headers: openAIHeaders(profile, true),
        body: JSON.stringify(body)
      }, params.signal, AGENT_MODEL_TIMEOUT_MS).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok) throw createApiError(res.status, data, text);
          var message = data && Array.isArray(data.choices) && data.choices[0] && data.choices[0].message ? data.choices[0].message : null;
          if (!message) throw new Error('模型返回格式异常：缺少 choices[0].message');
          var toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls.map(function (tc, index) {
            return {
              id: tc && tc.id ? String(tc.id) : 'call_' + Date.now().toString(36) + '_' + index,
              name: tc && tc.function && tc.function.name ? String(tc.function.name) : (tc && tc.name ? String(tc.name) : ''),
              arguments: tc && tc.function && typeof tc.function.arguments === 'string'
                ? tc.function.arguments
                : JSON.stringify((tc && tc.function && tc.function.arguments) || {})
            };
          }) : [];
          var content = message.content;
          if (Array.isArray(content)) {
            content = content.map(function (part) {
              if (typeof part === 'string') return part;
              return part && typeof part.text === 'string' ? part.text : '';
            }).join('');
          }
          return { content: typeof content === 'string' ? content : '', toolCalls: toolCalls };
        });
      });
    },
    listModels: function (profile, signal) {
      return fetchWithTimeout(joinUrl(profile.baseUrl, '/models'), {
        method: 'GET',
        headers: openAIHeaders(profile, false),
        cache: 'no-store'
      }, signal, 20000).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok) throw createApiError(res.status, data, text);
          return normalizeModelList(data);
        });
      });
    }
  });

  // ---------- 适配器 2：Anthropic Messages 原生协议（/messages，x-api-key） ----------
  AgentAdapters.register('anthropic', {
    label: 'Anthropic 原生',
    headers: function (profile) {
      var headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      };
      if (profile.apiKey) headers['x-api-key'] = profile.apiKey;
      return headers;
    },
    chat: function (params) {
      var self = this;
      var profile = params.profile;
      var messages = params.messages || [];
      var systemParts = [];
      var converted = [];
      messages.forEach(function (m) {
        if (m.role === 'system') {
          if (m.content) systemParts.push(String(m.content));
          return;
        }
        if (m.role === 'user') {
          converted.push({ role: 'user', content: String(m.content || '') });
          return;
        }
        if (m.role === 'assistant') {
          var blocks = [];
          if (m.content) blocks.push({ type: 'text', text: String(m.content) });
          if (Array.isArray(m.tool_calls)) {
            m.tool_calls.forEach(function (tc) {
              blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: safeParseObject(tc.arguments) });
            });
          }
          if (!blocks.length) blocks.push({ type: 'text', text: '(empty)' });
          converted.push({ role: 'assistant', content: blocks });
          return;
        }
        if (m.role === 'tool') {
          var block = { type: 'tool_result', tool_use_id: m.tool_call_id, content: String(m.content || '') };
          if (m.isError) block.is_error = true;
          var prev = converted[converted.length - 1];
          if (prev && prev.role === 'user' && prev.__toolResults) prev.content.push(block);
          else converted.push({ role: 'user', content: [block], __toolResults: true });
        }
      });
      converted.forEach(function (m) { delete m.__toolResults; });
      var body = { model: profile.model, max_tokens: params.maxTokens || 4096, messages: converted };
      if (systemParts.length) body.system = systemParts.join('\n\n');
      var tools = params.tools || [];
      if (tools.length) {
        body.tools = tools.map(function (t) {
          return { name: t.name, description: t.description || '', input_schema: t.parameters || { type: 'object', properties: {} } };
        });
      }
      return fetchWithTimeout(joinUrl(profile.baseUrl, '/messages'), {
        method: 'POST',
        headers: self.headers(profile),
        body: JSON.stringify(body)
      }, params.signal, AGENT_MODEL_TIMEOUT_MS).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok) throw createApiError(res.status, data, text);
          var blocks = data && Array.isArray(data.content) ? data.content : [];
          var content = '';
          var toolCalls = [];
          blocks.forEach(function (b, index) {
            if (!isObject(b)) return;
            if (b.type === 'text' && typeof b.text === 'string') content += b.text;
            if (b.type === 'tool_use') {
              toolCalls.push({
                id: String(b.id || 'toolu_' + Date.now().toString(36) + '_' + index),
                name: String(b.name || ''),
                arguments: JSON.stringify(b.input == null ? {} : b.input)
              });
            }
          });
          return { content: content, toolCalls: toolCalls };
        });
      });
    },
    listModels: function (profile, signal) {
      var self = this;
      return fetchWithTimeout(joinUrl(profile.baseUrl, '/models'), {
        method: 'GET',
        headers: self.headers(profile),
        cache: 'no-store'
      }, signal, 20000).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok) throw createApiError(res.status, data, text);
          return normalizeModelList(data);
        });
      });
    }
  });

  /* ====================================================================== */
  /* 6. 工具注册表与执行流水线                                               */
  /* ====================================================================== */

  function validateToolArgs(schema, args) {
    var props = (schema && schema.properties) || {};
    var required = Array.isArray(schema && schema.required) ? schema.required : [];
    var missing = required.find(function (key) {
      var value = args[key];
      return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
    });
    if (missing) return { ok: false, error: '缺少必填参数 ' + missing };
    var keys = Object.keys(args);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      var spec = props[key];
      if (!spec) continue;
      var value = args[key];
      var type = spec.type;
      if ((type === 'number' || type === 'integer') && typeof value === 'string' && value.trim() !== '' && isFinite(Number(value))) {
        value = Number(value);
        args[key] = value;
      }
      if (type === 'string' && typeof value !== 'string') return { ok: false, error: '参数 ' + key + ' 应为字符串' };
      if (type === 'number' && (typeof value !== 'number' || !isFinite(value))) return { ok: false, error: '参数 ' + key + ' 应为数字' };
      if (type === 'integer' && !Number.isInteger(value)) return { ok: false, error: '参数 ' + key + ' 应为整数' };
      if (type === 'boolean' && typeof value !== 'boolean') return { ok: false, error: '参数 ' + key + ' 应为布尔值' };
    }
    return { ok: true };
  }

  function truncateToolResult(text, limit) {
    var str = String(text == null ? '' : text);
    if (str.length <= limit) return str;
    var suffix = '\n…[结果过长已截断，原长 ' + str.length + ' 字符]';
    var headLength = Math.max(0, limit - suffix.length);
    return str.slice(0, headLength) + suffix;
  }

  var AgentTools = {
    registry: new Map(),

    /**
     * 注册一个工具（声明式 schema）。
     * tool = {
     *   name: 'tool_name', label: '中文名', description: '给模型看的描述',
     *   parameters: JSON Schema（type: 'object'）,
     *   requiresApproval: false, approvalReason: '审批说明',
     *   timeoutMs: 15000, isAvailable: () => true,
     *   preExecute(args, ctx), execute(args, ctx) => string, postExecute(text, { isError, args })
     * }
     * 返回撤销函数。
     */
    register: function (tool) {
      if (!tool || !tool.name || typeof tool.execute !== 'function') {
        throw new Error('工具定义无效：需要 name 与 execute(args, ctx)');
      }
      var def = Object.assign({}, tool, {
        label: tool.label || tool.name,
        description: tool.description || '',
        parameters: tool.parameters || { type: 'object', properties: {} },
        requiresApproval: tool.requiresApproval === true,
        approvalReason: tool.approvalReason || '该工具需要访问外部资源或在本地执行敏感操作。',
        timeoutMs: tool.timeoutMs || AGENT_TOOL_TIMEOUT_MS,
        isAvailable: typeof tool.isAvailable === 'function' ? tool.isAvailable : function () { return true; },
        preExecute: typeof tool.preExecute === 'function' ? tool.preExecute : null,
        postExecute: typeof tool.postExecute === 'function' ? tool.postExecute : null
      });
      this.registry.set(def.name, def);
      return function () { AgentTools.registry.delete(def.name); };
    },

    get: function (name) { return this.registry.get(name) || null; },

    list: function () {
      var self = this;
      return Array.from(this.registry.values()).filter(function (t) { return t.isAvailable(); });
    },

    /** 投影为模型请求使用的工具 schema（只包含 name / description / parameters，不暴露执行细节） */
    schemas: function () {
      return this.list().map(function (t) {
        return { name: t.name, description: t.description, parameters: t.parameters };
      });
    },

    /**
     * 执行一次工具调用：pre-execute → 审批 → execute（超时 + 取消）→ post-execute（格式化 + 截断）
     * 返回 { isError, text, args, denied }；用户取消当前轮次时抛出 AbortError（由引擎回滚步骤）
     */
    execute: function (call, ctx) {
      var self = this;
      var parentSignal = ctx.signal;
      var def = this.registry.get(call && call.name);
      if (!def || !def.isAvailable()) {
        return Promise.resolve({ isError: true, denied: false, args: {}, text: '错误：未知或当前平台不可用的工具「' + (call && call.name) + '」。可用工具：' + this.list().map(function (t) { return t.name; }).join('、') });
      }

      // 解析参数（保留模型原始参数作为展示，规范化后的参数用于校验与执行）
      var args = {};
      var rawArgs = call.arguments;
      if (typeof rawArgs === 'string' && rawArgs.trim()) {
        try {
          args = JSON.parse(rawArgs);
        } catch (err) {
          return Promise.resolve({ isError: true, denied: false, args: {}, text: '错误：工具参数不是合法 JSON（' + err.message + '）' });
        }
      } else if (isObject(rawArgs)) {
        args = rawArgs;
      }
      if (!isObject(args)) {
        return Promise.resolve({ isError: true, denied: false, args: {}, text: '错误：工具参数必须是 JSON 对象' });
      }
      args = JSON.parse(JSON.stringify(args));

      // 阶段 1：pre-execute（参数校验 + 工具自定义预检查：裁剪 / 规范化 / 长度限制）
      var validation = validateToolArgs(def.parameters, args);
      if (!validation.ok) {
        return Promise.resolve({ isError: true, denied: false, args: args, text: '错误：参数校验失败：' + validation.error });
      }
      var prePromise = def.preExecute
        ? Promise.resolve().then(function () { return def.preExecute(args, ctx); }).then(function (prepared) { return isObject(prepared) ? prepared : args; })
        : Promise.resolve(args);

      return prePromise.then(function (execArgs) {
        if (parentSignal.aborted) throw abortErrorFromSignal(parentSignal);

        // 阶段 1.5：审批（首次调用外部/敏感工具时弹确认；可“始终允许”）
        var approvalStep = Promise.resolve('allow');
        if (def.requiresApproval && !AgentApprovals.isAlways(def.name)) {
          approvalStep = ctx.requestApproval({
            toolName: def.name,
            toolLabel: def.label,
            args: execArgs,
            reason: def.approvalReason
          }).then(function (decision) {
            if (decision === 'always') AgentApprovals.allow(def.name);
            return decision;
          });
        }

        return approvalStep.then(function (decision) {
          if (parentSignal.aborted) throw abortErrorFromSignal(parentSignal);
          if (decision === 'deny') {
            return { isError: true, denied: true, args: execArgs, text: '工具调用被用户拒绝，未执行。' };
          }

          // 阶段 2：execute（工具级超时 + 父级取消融合）
          var controller = new AbortController();
          var timedOut = false;
          var timeoutReason = new DOMException('工具执行超时（' + Math.round(def.timeoutMs / 1000) + ' 秒）', 'TimeoutError');
          var onParentAbort = function () { controller.abort(abortErrorFromSignal(parentSignal)); };
          if (parentSignal.aborted) onParentAbort();
          else parentSignal.addEventListener('abort', onParentAbort, { once: true });
          var timer = setTimeout(function () {
            timedOut = true;
            controller.abort(timeoutReason);
          }, def.timeoutMs);

          var toolCtx = Object.assign({}, ctx, { signal: controller.signal, args: execArgs });
          var run = Promise.resolve().then(function () { return def.execute(execArgs, toolCtx); });

          return awaitWithAbort(run, controller.signal).then(function (value) {
            return { ok: true, value: value };
          }, function (err) {
            if (parentSignal.aborted) throw abortErrorFromSignal(parentSignal);
            var message = timedOut ? timeoutReason.message : (err && err.message ? err.message : String(err));
            return { ok: false, error: message };
          }).then(function (outcome) {
            clearTimeout(timer);
            parentSignal.removeEventListener('abort', onParentAbort);
            if (parentSignal.aborted) throw abortErrorFromSignal(parentSignal);

            var isError = !outcome.ok;
            var text;
            if (outcome.ok) {
              text = typeof outcome.value === 'string' ? outcome.value : JSON.stringify(outcome.value, null, 2);
            } else {
              text = '错误：' + outcome.error;
            }

            // 阶段 3：post-execute（结果格式化 / 截断）
            if (def.postExecute) {
              try {
                var formatted = def.postExecute(text, { isError: isError, args: execArgs });
                if (typeof formatted === 'string') text = formatted;
              } catch (err) { /* 格式化失败时保留原始文本 */ }
            }
            text = truncateToolResult(text, AGENT_TOOL_RESULT_LIMIT);
            return { isError: isError, denied: false, args: execArgs, text: text };
          });
        });
      });
    }
  };

  /* ---------------------- 内置工具：数学表达式求值 ---------------------- */

  var MATH_FUNCTIONS = {
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    trunc: Math.trunc,
    sign: Math.sign,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    log: function (x) { return Math.log10(x); },
    ln: Math.log,
    log2: Math.log2,
    exp: Math.exp
  };

  /** 安全的数学表达式求值器（递归下降，不使用 eval / Function） */
  function evaluateMathExpression(input) {
    var source = String(input == null ? '' : input).trim();
    if (!source) throw new Error('表达式为空');
    if (source.length > 200) throw new Error('表达式过长（最多 200 字符）');
    source = source
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/（/g, '(').replace(/）/g, ')').replace(/，/g, ',').replace(/π/g, 'pi')
      .replace(/\*\*/g, '^');

    var tokens = [];
    var i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (/\s/.test(ch)) { i += 1; continue; }
      if (/[0-9.]/.test(ch)) {
        var j = i;
        var dotSeen = false;
        while (j < source.length && /[0-9.]/.test(source[j])) {
          if (source[j] === '.') {
            if (dotSeen) break;
            dotSeen = true;
          }
          j += 1;
        }
        var k = j;
        if (k < source.length && (source[k] === 'e' || source[k] === 'E')) {
          var m = k + 1;
          if (m < source.length && (source[m] === '+' || source[m] === '-')) m += 1;
          if (m < source.length && /[0-9]/.test(source[m])) {
            while (m < source.length && /[0-9]/.test(source[m])) m += 1;
            k = m;
          }
        }
        var num = Number(source.slice(i, k));
        if (!isFinite(num)) throw new Error('无效的数字：' + source.slice(i, k));
        tokens.push({ type: 'num', value: num });
        i = k;
        continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        var start = i;
        while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) i += 1;
        tokens.push({ type: 'ident', value: source.slice(start, i).toLowerCase() });
        continue;
      }
      if ('+-*/%^(),'.indexOf(ch) !== -1) {
        tokens.push({ type: ch });
        i += 1;
        continue;
      }
      throw new Error('不支持的字符：' + ch);
    }
    if (!tokens.length) throw new Error('表达式为空');

    var pos = 0;
    var peek = function () { return tokens[pos]; };
    var next = function () { return tokens[pos++]; };

    function parseExpression() {
      var value = parseTerm();
      while (peek() && (peek().type === '+' || peek().type === '-')) {
        var op = next().type;
        var right = parseTerm();
        value = op === '+' ? value + right : value - right;
      }
      return value;
    }

    function parseTerm() {
      var value = parseFactor();
      while (peek() && (peek().type === '*' || peek().type === '/' || peek().type === '%')) {
        var op = next().type;
        var right = parseFactor();
        if (op === '*') value *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('除数不能为 0');
          value /= right;
        } else {
          if (right === 0) throw new Error('取模除数不能为 0');
          value %= right;
        }
      }
      return value;
    }

    function parseFactor() {
      var base = parseUnary();
      if (peek() && peek().type === '^') {
        next();
        var exponent = parseFactor();
        var result = Math.pow(base, exponent);
        if (!isFinite(result)) throw new Error('幂运算结果无效');
        return result;
      }
      return base;
    }

    function parseUnary() {
      var token = peek();
      if (token && (token.type === '-' || token.type === '+')) {
        next();
        var value = parseUnary();
        return token.type === '-' ? -value : value;
      }
      return parsePrimary();
    }

    function parsePrimary() {
      var token = next();
      if (!token) throw new Error('表达式不完整');
      if (token.type === 'num') return token.value;
      if (token.type === '(') {
        var value = parseExpression();
        var close = next();
        if (!close || close.type !== ')') throw new Error('缺少右括号');
        return value;
      }
      if (token.type === 'ident') {
        var name = token.value;
        if (name === 'pi') return Math.PI;
        if (name === 'e') return Math.E;
        var fn = MATH_FUNCTIONS[name];
        if (!fn) throw new Error('未知的函数或常量：' + name);
        var open = next();
        if (!open || open.type !== '(') throw new Error('函数 ' + name + ' 后需要括号');
        var arg = parseExpression();
        var end = next();
        if (!end || end.type !== ')') throw new Error('函数 ' + name + ' 缺少右括号');
        var computed = fn(arg);
        if (!isFinite(computed)) throw new Error('函数 ' + name + ' 的结果无效');
        return computed;
      }
      throw new Error('表达式语法错误');
    }

    var finalValue = parseExpression();
    if (pos < tokens.length) throw new Error('表达式末尾有多余内容');
    if (!isFinite(finalValue)) throw new Error('计算结果不是有限数值');
    return finalValue;
  }

  /* ---------------------- 内置工具：搜索与网页读取 ---------------------- */

  function searchDuckDuckGo(query, count, signal) {
    var url = 'https://api.duckduckgo.com/?q=' + encodeURIComponent(query) + '&format=json&no_html=1&skip_disambig=1&no_redirect=1';
    return fetchWithTimeout(url, { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' }, signal, 12000).then(function (res) {
      if (!res.ok) throw new Error('DuckDuckGo 返回 HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      var lines = [];
      var heading = data.Heading || data.AbstractSource || '';
      if (data.AbstractText) {
        lines.push('摘要' + (heading ? '（' + heading + '）' : '') + '：' + stripHtml(String(data.AbstractText)) + (data.AbstractURL ? '（来源：' + data.AbstractURL + '）' : ''));
      }
      if (data.Answer) lines.push('直接回答：' + stripHtml(String(data.Answer)));
      var topics = [];
      var collect = function (arr) {
        if (!Array.isArray(arr)) return;
        arr.forEach(function (item) {
          if (!item) return;
          if (Array.isArray(item.Topics)) { collect(item.Topics); return; }
          if (item.Text) topics.push({ text: stripHtml(String(item.Text)), url: item.FirstURL || '' });
        });
      };
      if (Array.isArray(data.Results)) {
        data.Results.forEach(function (item) { if (item && item.Text) topics.unshift({ text: stripHtml(String(item.Text)), url: item.FirstURL || '' }); });
      }
      collect(data.RelatedTopics);
      var seen = {};
      var index = 0;
      topics.forEach(function (item) {
        if (index >= count || seen[item.text]) return;
        seen[item.text] = true;
        index += 1;
        lines.push(index + '. ' + item.text + (item.url ? '（' + item.url + '）' : ''));
      });
      if (!lines.length) {
        return '搜索「' + query + '」没有找到直接结果（DuckDuckGo 即时回答）。可以更换关键词，或在「配置 → 工具设置」中切换搜索接口（Wikipedia 搜索或自定义搜索 API）。';
      }
      return '搜索「' + query + '」结果（来源：DuckDuckGo 即时回答）：\n' + lines.join('\n');
    });
  }

  function searchWikipedia(query, count, signal) {
    var url = 'https://zh.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&utf8=1&srlimit=' + Math.max(1, Math.min(10, count)) + '&srsearch=' + encodeURIComponent(query);
    return fetchWithTimeout(url, { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' }, signal, 12000).then(function (res) {
      if (!res.ok) throw new Error('Wikipedia 返回 HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      var list = data && data.query && Array.isArray(data.query.search) ? data.query.search : [];
      if (!list.length) return '维基百科没有找到与「' + query + '」相关的条目。';
      var lines = list.map(function (item, index) {
        var title = String(item.title || '');
        var snippet = stripHtml(String(item.snippet || ''));
        return (index + 1) + '. ' + title + '：' + snippet + '（https://zh.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')) + '）';
      });
      return '搜索「' + query + '」结果（来源：中文维基百科）：\n' + lines.join('\n');
    });
  }

  function searchCustomTemplate(template, query, count, signal, sourceLabel) {
    var url = template.split('{query}').join(encodeURIComponent(query)).split('{count}').join(String(count));
    return fetchWithTimeout(url, { method: 'GET', headers: { Accept: 'application/json, text/plain, */*' }, cache: 'no-store' }, signal, 12000).then(function (res) {
      if (!res.ok) throw new Error(sourceLabel + ' 返回 HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      var data = null;
      try { data = JSON.parse(text); } catch (err) { data = null; }
      if (isObject(data)) {
        var candidates = [];
        var grab = function (obj) {
          if (!isObject(obj)) return;
          var arr = obj.results || obj.items || obj.organic || obj.value || (obj.data && (obj.data.results || obj.data.items || obj.data)) || (obj.web && obj.web.results);
          if (!Array.isArray(arr)) return;
          arr.forEach(function (item) {
            if (!item) return;
            if (typeof item === 'string') { candidates.push({ title: item, snippet: '', url: '' }); return; }
            if (!isObject(item)) return;
            var title = item.title || item.name || item.text || item.heading || '';
            if (!title) return;
            candidates.push({
              title: stripHtml(String(title)),
              snippet: stripHtml(String(item.snippet || item.description || item.content || item.body || item.text || '')),
              url: String(item.url || item.link || item.href || '')
            });
          });
        };
        grab(data);
        if (isObject(data.data)) grab(data.data);
        if (isObject(data.web)) grab(data.web);
        if (candidates.length) {
          var lines = candidates.slice(0, count).map(function (item, index) {
            return (index + 1) + '. ' + item.title + (item.url ? '（' + item.url + '）' : '') + (item.snippet ? '：' + item.snippet.slice(0, 300) : '');
          });
          return '搜索「' + query + '」结果（来源：' + sourceLabel + '）：\n' + lines.join('\n');
        }
      }
      var plain = String(text || '').replace(/\s+/g, ' ').trim();
      if (!plain) throw new Error(sourceLabel + ' 返回了空内容');
      return '搜索「' + query + '」结果（来源：' + sourceLabel + '）：\n' + plain.slice(0, 1500);
    });
  }

  function runWebSearch(query, count, signal) {
    var provider = AgentConfig.toolSettings.searchProvider || 'duckduckgo';
    if (provider === 'duckduckgo') return searchDuckDuckGo(query, count, signal);
    if (provider === 'wikipedia') return searchWikipedia(query, count, signal);
    if (provider === 'pollinations') return searchCustomTemplate(POLLINATIONS_SEARCH_TEMPLATE, query, count, signal, 'Pollinations 搜索');
    if (provider === 'custom') {
      var template = String(AgentConfig.toolSettings.searchTemplate || '').trim();
      if (!template || template.indexOf('{query}') === -1) {
        return Promise.reject(new Error('尚未配置自定义搜索 URL 模板（需包含 {query} 占位符），请在 Agent「配置 → 工具设置」中填写。'));
      }
      return searchCustomTemplate(template, query, count, signal, '自定义搜索');
    }
    return Promise.reject(new Error('未知的搜索接口：' + provider));
  }

  function extractReadableText(root) {
    var blockTags = { P: 1, DIV: 1, SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, MAIN: 1, ASIDE: 1, NAV: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, LI: 1, UL: 1, OL: 1, TR: 1, TABLE: 1, BLOCKQUOTE: 1, PRE: 1, HR: 1, DD: 1, DT: 1, FIGCAPTION: 1, FIGURE: 1 };
    var out = '';
    var walk = function (node) {
      if (!node) return;
      if (node.nodeType === 3) { out += String(node.nodeValue || '').replace(/\s+/g, ' '); return; }
      if (node.nodeType !== 1) return;
      var tag = node.tagName;
      if (tag === 'BR') { out += '\n'; return; }
      var isBlock = !!blockTags[tag];
      if (isBlock) out += '\n';
      var children = node.childNodes;
      for (var i = 0; i < children.length; i += 1) walk(children[i]);
      if (isBlock) out += '\n';
    };
    walk(root);
    return out;
  }

  function formatFetchedContent(url, raw, contentType, maxChars, viaLabel) {
    var title = '';
    var text = '';
    var looksHtml = /html|xml/i.test(contentType) || /^\s*<!doctype html/i.test(raw) || /<html[\s>]/i.test(String(raw).slice(0, 500));
    if (looksHtml) {
      try {
        var doc = new DOMParser().parseFromString(String(raw), 'text/html');
        var junk = doc.querySelectorAll('script,style,noscript,template,svg,iframe,canvas,form');
        for (var i = 0; i < junk.length; i += 1) junk[i].remove();
        title = String(doc.title || '').trim();
        text = extractReadableText(doc.body || doc.documentElement);
      } catch (err) {
        text = stripHtml(String(raw));
      }
    } else {
      text = String(raw || '');
    }
    text = text.replace(/[ \t\u00a0]+/g, ' ').split('\n').map(function (line) { return line.trim(); }).filter(Boolean).join('\n');
    if (!text) throw new Error('页面中没有可读取的文本内容');
    var clipped = text.length > maxChars ? text.slice(0, maxChars) + '\n…[正文已截断，完整正文约 ' + text.length + ' 字符]' : text;
    return '来源：' + url + '\n获取方式：' + viaLabel + (title ? '\n标题：' + title : '') + '\n正文：\n' + clipped;
  }

  /** read_url：直连优先；被 CORS / 网络拦截时走“工具设置”里的代理 URL 模板 */
  function readUrlAsText(url, maxChars, signal) {
    var errors = [];
    return fetchWithTimeout(url, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
      headers: { Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,text/plain;q=0.8,*/*;q=0.5' }
    }, signal, 12000).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !/text|json|xml|html|markdown/.test(contentType)) throw new Error('不支持的内容类型：' + contentType);
      return res.text().then(function (raw) {
        return formatFetchedContent(url, raw, contentType, maxChars, '直连');
      });
    }).catch(function (err) {
      if (isSignalAbort(err, signal)) throw err;
      errors.push('直连失败：' + (err && err.message ? err.message : String(err)));
      var proxyTemplate = String(AgentConfig.toolSettings.proxyTemplate || '').trim();
      if (!proxyTemplate || proxyTemplate.indexOf('{url}') === -1) {
        throw new Error('读取失败（' + errors.join('；') + '）。该站点可能限制了跨域访问（CORS）；可在 Agent「配置 → 工具设置」中配置网页代理 URL 模板（如 https://r.jina.ai/{url}），或改用 search_web 获取摘要。');
      }
      var proxyUrl = proxyTemplate.split('{url}').join(encodeURIComponent(url));
      var proxyLabel = proxyTemplate.indexOf('r.jina.ai') !== -1 ? 'r.jina.ai 阅读代理' : '代理';
      return fetchWithTimeout(proxyUrl, { method: 'GET', cache: 'no-store', headers: { Accept: 'text/plain, text/markdown, text/html, application/json, */*' } }, signal, 18000).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var contentType = String(res.headers.get('content-type') || '').toLowerCase();
        return res.text().then(function (raw) {
          var type = contentType || (/^\s*(<!doctype html|<html)/i.test(raw) ? 'text/html' : 'text/plain');
          return formatFetchedContent(url, raw, type, maxChars, proxyLabel);
        });
      }).catch(function (proxyErr) {
        if (isSignalAbort(proxyErr, signal)) throw proxyErr;
        errors.push('代理失败：' + (proxyErr && proxyErr.message ? proxyErr.message : String(proxyErr)));
        throw new Error('读取失败（' + errors.join('；') + '）。请在 Agent「配置 → 工具设置」中检查网页代理 URL 模板，或改用 search_web。');
      });
    });
  }

  /* ---------------------- 内置工具注册 ---------------------- */

  AgentTools.register({
    name: 'get_time',
    label: '获取当前时间',
    description: '获取当前本地日期、时间、星期与时区。回答与“现在 / 今天 / 几点了”相关的问题前可调用。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    requiresApproval: false,
    execute: function () {
      var now = new Date();
      var pad = function (n) { return String(n).padStart(2, '0'); };
      var weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
      var zone = '';
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (err) { zone = ''; }
      var localText = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
      return '当前本地时间：' + localText + '（' + weekdays[now.getDay()] + '）\nISO 时间：' + now.toISOString() + (zone ? '\n时区：' + zone : '') + '\n时间戳：' + now.getTime();
    }
  });

  AgentTools.register({
    name: 'calculator',
    label: '计算器',
    description: '对数学表达式求值。支持 + - * / % ^、括号、× ÷ 符号，以及 sqrt、cbrt、abs、floor、ceil、round、sin、cos、tan、asin、acos、atan、log、ln、log2、exp 函数与常量 pi、e（三角函数使用弧度）。',
    parameters: {
      type: 'object',
      properties: { expression: { type: 'string', description: '需要求值的数学表达式，例如 (128 * 36 + 88) / 4' } },
      required: ['expression'],
      additionalProperties: false
    },
    requiresApproval: false,
    preExecute: function (args) {
      var expression = String(args.expression || '').trim();
      if (!expression) throw new Error('expression 不能为空');
      if (expression.length > 200) throw new Error('表达式过长（最多 200 字符）');
      return { expression: expression };
    },
    execute: function (args) {
      var value = evaluateMathExpression(args.expression);
      var formatted = Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(12)));
      return '表达式：' + args.expression + '\n结果：' + formatted;
    }
  });

  AgentTools.register({
    name: 'save_memory',
    label: '保存记忆',
    description: '把一段简短信息按 key 保存到本地记忆（localStorage），供以后的会话通过 read_memory 读取。适合记录用户偏好、长期事实、称呼等。',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '记忆键名（最多 64 字符），例如 user-name' },
        value: { type: 'string', description: '要保存的内容（最多 2000 字符）' }
      },
      required: ['key', 'value'],
      additionalProperties: false
    },
    requiresApproval: false,
    preExecute: function (args) {
      var key = String(args.key || '').trim();
      if (!key) throw new Error('key 不能为空');
      if (key.length > 64) throw new Error('key 过长（最多 64 字符）');
      var value = typeof args.value === 'string' ? args.value : JSON.stringify(args.value);
      if (value.length > AGENT_MEMORY_VALUE_LIMIT) throw new Error('value 过长（最多 ' + AGENT_MEMORY_VALUE_LIMIT + ' 字符）');
      return { key: key, value: value };
    },
    execute: function (args) {
      var store = AgentMemory.read();
      store[args.key] = { value: args.value, updatedAt: new Date().toISOString() };
      if (!AgentMemory.write(store)) throw new Error('本地存储写入失败（可能空间已满）');
      return '已保存记忆「' + args.key + '」（' + args.value.length + ' 字符）。';
    }
  });

  AgentTools.register({
    name: 'read_memory',
    label: '读取记忆',
    description: '读取本地记忆中某个 key 的内容；省略 key 时列出全部已保存的记忆键与摘要。',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string', description: '可选；要读取的记忆键名' } },
      additionalProperties: false
    },
    requiresApproval: false,
    execute: function (args) {
      var store = AgentMemory.read();
      var keys = Object.keys(store);
      var key = args.key ? String(args.key).trim() : '';
      if (key) {
        var item = store[key];
        if (!item) return '未找到记忆「' + key + '」。当前已保存的记忆键：' + (keys.length ? keys.join('、') : '（无）');
        return '记忆「' + key + '」（更新于 ' + (item.updatedAt || '未知') + '）：\n' + item.value;
      }
      if (!keys.length) return '当前没有任何已保存的记忆。';
      var lines = keys.slice(0, AGENT_EXPORT_LIST_LIMIT).map(function (name) {
        var value = String((store[name] && store[name].value) || '').replace(/\s+/g, ' ');
        return '- ' + name + '（' + (value.length > 80 ? value.slice(0, 80) + '…' : value) + '）';
      });
      return '共 ' + keys.length + ' 条记忆' + (keys.length > AGENT_EXPORT_LIST_LIMIT ? '（仅展示前 ' + AGENT_EXPORT_LIST_LIMIT + ' 条）' : '') + '：\n' + lines.join('\n');
    }
  });

  AgentTools.register({
    name: 'search_web',
    label: '联网搜索',
    description: '通过搜索接口检索互联网信息，返回摘要与来源链接。适合需要实时信息、新闻或不确定的事实性问题。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词或问题' },
        count: { type: 'integer', description: '返回结果条数（1-10，默认 5）' }
      },
      required: ['query'],
      additionalProperties: false
    },
    requiresApproval: true,
    approvalReason: '联网搜索会把查询关键词发送给第三方搜索服务（当前搜索接口可在「配置 → 工具设置」中更改）。',
    timeoutMs: 15000,
    preExecute: function (args) {
      var query = String(args.query || '').trim();
      if (!query) throw new Error('query 不能为空');
      if (query.length > 200) query = query.slice(0, 200);
      var count = Number(args.count);
      count = isFinite(count) ? Math.trunc(count) : 5;
      count = Math.max(1, Math.min(10, count));
      return { query: query, count: count };
    },
    execute: function (args, ctx) {
      return runWebSearch(args.query, args.count, ctx.signal);
    }
  });

  AgentTools.register({
    name: 'read_url',
    label: '读取网页',
    description: '抓取指定网页并提取正文文本（HTML 会转为可读纯文本）。适合阅读搜索结果中的链接或用户给出的网址。直连失败且配置了代理模板时会经代理读取。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要读取的网页地址（http/https）' },
        max_chars: { type: 'integer', description: '返回正文的最大字符数（500-4000，默认 2000）' }
      },
      required: ['url'],
      additionalProperties: false
    },
    requiresApproval: true,
    approvalReason: '读取网页会把目标 URL 发送给目标站点；若直连受跨域（CORS）限制，还会经「工具设置」中配置的网页代理转发。',
    timeoutMs: 25000,
    preExecute: function (args) {
      var raw = String(args.url || '').trim();
      if (!raw) throw new Error('url 不能为空');
      if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
      var parsed;
      try { parsed = new URL(raw); } catch (err) { throw new Error('URL 格式无效'); }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('仅支持 http/https 链接');
      var maxChars = Number(args.max_chars);
      maxChars = isFinite(maxChars) ? Math.trunc(maxChars) : 2000;
      maxChars = Math.max(500, Math.min(4000, maxChars));
      return { url: parsed.toString(), max_chars: maxChars };
    },
    execute: function (args, ctx) {
      return readUrlAsText(args.url, args.max_chars, ctx.signal);
    }
  });

  AgentTools.register({
    name: 'open_external',
    label: '打开外部链接',
    description: '在系统默认浏览器（或新标签页）中打开一个 http/https 链接，供用户查看。',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: '要打开的外部链接（http/https）' } },
      required: ['url'],
      additionalProperties: false
    },
    requiresApproval: true,
    approvalReason: '将在系统默认浏览器中打开外部链接。',
    preExecute: function (args) {
      var raw = String(args.url || '').trim();
      if (!raw) throw new Error('url 不能为空');
      if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
      var parsed;
      try { parsed = new URL(raw); } catch (err) { throw new Error('URL 格式无效'); }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('仅支持 http/https 链接');
      return { url: parsed.toString() };
    },
    execute: function (args) {
      var url = args.url;
      if (window.piilDesktop && typeof window.piilDesktop.openExternal === 'function') {
        return Promise.resolve(window.piilDesktop.openExternal(url)).then(function (ok) {
          return ok ? '已在系统默认浏览器中打开：' + url : '打开失败（系统未允许），请手动访问：' + url;
        }, function () {
          return '打开失败，请手动访问：' + url;
        });
      }
      if (window.PiilNative && typeof window.PiilNative.openExternal === 'function') {
        try {
          window.PiilNative.openExternal(url);
          return '已在系统浏览器中打开：' + url;
        } catch (err) {
          return '打开失败：' + (err && err.message ? err.message : err) + '。请手动访问：' + url;
        }
      }
      var win = window.open(url, '_blank', 'noopener,noreferrer');
      return win ? '已在新标签页打开：' + url : '浏览器拦截了弹窗，请手动访问：' + url;
    }
  });

  AgentTools.register({
    name: 'read_local_file',
    label: '读取本地文件',
    description: '打开系统文件选择器，由用户选择一个文本文件并返回其内容。仅在 Piil 桌面客户端可用。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    requiresApproval: true,
    approvalReason: '将打开本地文件选择器，读取你在系统对话框中选择的文本文件（仅桌面客户端可用）。',
    timeoutMs: 120000,
    isAvailable: function () {
      return !!(window.piilDesktop && typeof window.piilDesktop.readLocalFile === 'function');
    },
    execute: function () {
      return Promise.resolve(window.piilDesktop.readLocalFile()).then(function (result) {
        if (!result || !result.ok) throw new Error((result && result.error) || '读取本地文件失败');
        return '文件：' + result.name + '（' + result.size + ' 字节）\n\n' + result.content;
      });
    }
  });

  /* ====================================================================== */
  /* 7. 运行状态与 Agent 循环                                                */
  /* ====================================================================== */

  var AgentState = {
    running: false,
    abortController: null,
    liveStatus: '',
    queue: [] // 待发送队列：{ id, text }
  };

  var pendingApprovals = new Map(); // approvalMsgId -> resolve
  var connState = { profileId: null, status: 'idle', message: '' };
  var connSeq = 0;
  var expandedTools = {}; // 用户手动展开过的工具卡片（msgId -> true）

  function buildSystemPrompt() {
    return [
      '你是 Piil Agent，运行在 Piil 客户端（由 Pinkoc 训练的 Piil 大模型生态）中的智能体。',
      '你可以调用工具完成任务：需要实时信息或不确定的事实时使用 search_web，需要阅读具体网页时使用 read_url；数学计算使用 calculator；查看当前时间使用 get_time；需要跨会话记住用户偏好或长期事实时使用 save_memory / read_memory；必要时用 open_external 打开链接供用户查看。',
      '工作方式：先判断是否需要工具；互不依赖的工具调用可以在同一个步骤中并行发起；工具失败或返回错误时，根据错误信息调整参数或换一种方式，不要编造工具结果；完成后给出简洁、结构清晰的最终回答。',
      '引用网页或搜索结果时请注明来源链接，不要声称访问过未能读取的页面。',
      '所有回答使用简体中文（用户使用其他语言时跟随用户语言）。'
    ].join('\n');
  }

  /** 会话日志 → 模型可见消息（notice 等 UI 记录不进入模型上下文） */
  function buildApiMessages(session) {
    var out = [{ role: 'system', content: buildSystemPrompt() }];
    session.messages.forEach(function (m) {
      if (m.role === 'user') out.push({ role: 'user', content: String(m.content || '') });
      else if (m.role === 'assistant') {
        var item = { role: 'assistant', content: String(m.content || '') };
        if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
          item.tool_calls = m.tool_calls.map(function (tc) {
            return { id: tc.id, name: tc.name, arguments: tc.arguments || '{}' };
          });
        }
        out.push(item);
      } else if (m.role === 'tool') {
        out.push({ role: 'tool', tool_call_id: m.tool_call_id, name: m.name, content: String(m.content || ''), isError: m.isError === true });
      }
    });
    return out;
  }

  function pushNotice(session, payload) {
    session.messages.push({
      id: newId('msg'),
      role: 'notice',
      content: payload.text || '',
      ts: Date.now(),
      meta: Object.assign({ kind: 'notice' }, payload)
    });
  }

  function stepStatusText(steps, phase) {
    if (phase === 'tool') return '正在调用工具…';
    if (steps === 0) return '正在思考…';
    return '正在思考（第 ' + (steps + 1) + ' 步）…';
  }

  /** 开始一个用户轮次：写入用户消息 → 运行 Agent 循环 */
  function startUserTurn(text) {
    var content = String(text || '').trim();
    if (!content || AgentState.running) return false;
    var profile = AgentConfig.activeProfile();
    if (!AgentConfig.isUsable(profile)) {
      openConfigSheet(profile ? profile.id : null);
      flashNotice('请先完成模型配置（Base URL、API 密钥、模型名称），再开始对话。');
      return false;
    }
    var session = AgentSessions.current();
    if (!session) return false;
    if (session.profileId !== profile.id) {
      // 会话与当前配置不一致：新建会话，避免上下文与模型错配
      session = AgentSessions.create({ profileId: profile.id });
    }
    session.messages.push({ id: newId('msg'), role: 'user', content: content, ts: Date.now() });
    AgentSessions.touch(session, content);
    AgentSessions.persist();
    render();
    runAgentLoop(session, profile).catch(function (err) {
      flashNotice('Agent 运行异常：' + sanitizeError(err, profile));
    });
    return true;
  }

  /**
   * Agent 循环：一次调用 = 一个轮次（turn），内部包含零个或多个步骤（step）。
   * 每个步骤 = 一次模型请求 + 它请求的工具调用；循环持续到模型不再请求工具、用户取消或达到最大步骤数。
   */
  function runAgentLoop(session, profile) {
    if (AgentState.running) return Promise.resolve();
    AgentState.running = true;
    var controller = new AbortController();
    AgentState.abortController = controller;
    var signal = controller.signal;
    var steps = 0;

    updateComposer();
    render();

    var loop = Promise.resolve();
    var guard = function () {
      if (signal.aborted) return Promise.reject(abortErrorFromSignal(signal));
      if (steps >= AGENT_MAX_STEPS) {
        pushNotice(session, { kind: 'notice', text: '已达到本轮最大步骤数（' + AGENT_MAX_STEPS + ' 步），自动结束。可发送“继续”让 Agent 接着完成。' });
        return Promise.reject({ __stop: true });
      }
      setLiveStatus(stepStatusText(steps, 'thinking'));
      var adapter = AgentAdapters.forProfile(profile);
      var schemas = AgentTools.schemas();
      return Promise.resolve().then(function () {
        return adapter.chat({ profile: profile, messages: buildApiMessages(session), tools: schemas, signal: signal });
      }).then(function (reply) {
        if (signal.aborted) throw abortErrorFromSignal(signal);
        var toolCalls = reply && Array.isArray(reply.toolCalls) ? reply.toolCalls.filter(function (tc) { return tc && tc.name; }) : [];
        var replyText = reply && reply.content ? String(reply.content).trim() : '';
        if (!toolCalls.length) {
          if (replyText) {
            session.messages.push({ id: newId('msg'), role: 'assistant', content: replyText, ts: Date.now() });
          } else {
            pushNotice(session, { kind: 'notice', text: '模型返回了空回复。' });
          }
          return { done: true };
        }
        return runStep(session, profile, replyText, toolCalls).then(function (outcome) {
          if (outcome.aborted) throw abortErrorFromSignal(signal);
          steps += 1;
          return { done: false };
        });
      }, function (err) {
        if (signal.aborted) throw abortErrorFromSignal(signal);
        // 模型请求失败：红色错误文本 + 重试按钮（不暴露密钥）
        pushNotice(session, { kind: 'error', text: '模型请求失败：' + sanitizeError(err, profile), retry: true });
        return { done: true, failed: true };
      });
    };

    // 依次执行步骤，直到 done / 取消 / 超出步骤上限
    var next = function () {
      return guard().then(function (result) {
        if (result && result.done) return null;
        AgentSessions.persist();
        render();
        return next();
      });
    };

    return loop.then(next).catch(function (err) {
      if (err && err.__stop) return null;
      if (signal.aborted || (err && err.name === 'AbortError')) return null;
      // 未预期的内部异常：给出错误提示而不是崩溃
      pushNotice(session, { kind: 'error', text: 'Agent 运行出错：' + sanitizeError(err, profile), retry: true });
      return null;
    }).then(function () {
      if (signal.aborted) pushNotice(session, { kind: 'notice', text: '已停止当前轮次。' });
    }).finally(function () {
      AgentState.running = false;
      AgentState.abortController = null;
      setLiveStatus('');
      AgentSessions.persist();
      updateComposer();
      render();
      flushQueue();
    });
  }

  /**
   * 执行一个步骤中的全部工具调用（步骤事务）：
   * - 助手消息（含 tool_calls）与全部工具结果作为一个事务提交；
   * - 用户取消时整体回滚到 checkpoint，不留下半截工具结果。
   * 返回值 Promise<{ aborted: boolean }>（取消时直接以 AbortError reject 更简单，这里统一返回 aborted）
   */
  function runStep(session, profile, replyText, toolCalls) {
    var signal = AgentState.abortController ? AgentState.abortController.signal : new AbortController().signal;
    var checkpoint = session.messages.length;
    var normalizedCalls = toolCalls.map(function (tc, index) {
      return {
        id: tc.id ? String(tc.id) : 'call_' + Date.now().toString(36) + '_' + index,
        name: String(tc.name || ''),
        arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments == null ? {} : tc.arguments)
      };
    });
    session.messages.push({ id: newId('msg'), role: 'assistant', content: replyText || '', tool_calls: normalizedCalls, ts: Date.now() });
    render();

    var aborted = false;
    var chain = Promise.resolve();
    normalizedCalls.forEach(function (call) {
      chain = chain.then(function () {
        if (aborted) return null;
        if (signal.aborted) { aborted = true; return null; }
        var parsedArgs;
        try { parsedArgs = JSON.parse(call.arguments || '{}'); } catch (err) { parsedArgs = call.arguments || '{}'; }
        var def = AgentTools.get(call.name);
        var toolMsg = {
          id: newId('msg'),
          role: 'tool',
          tool_call_id: call.id,
          name: call.name,
          content: '',
          ts: Date.now(),
          meta: {
            kind: 'tool',
            args: parsedArgs,
            rawArgs: call.arguments,
            status: 'running',
            startedAt: Date.now(),
            toolLabel: def ? def.label : call.name
          }
        };
        session.messages.push(toolMsg);
        setLiveStatus('正在调用工具 ' + call.name + '…');
        render();

        return AgentTools.execute(call, {
          signal: signal,
          session: session,
          profile: profile,
          requestApproval: function (req) { return requestApproval(req, signal); }
        }).then(function (outcome) {
          if (signal.aborted) { aborted = true; return; }
          toolMsg.content = outcome.text;
          toolMsg.meta.args = outcome.args || toolMsg.meta.args;
          toolMsg.meta.status = outcome.denied ? 'denied' : (outcome.isError ? 'error' : 'done');
          toolMsg.meta.durationMs = Date.now() - toolMsg.meta.startedAt;
          if (outcome.isError) toolMsg.isError = true;
          setLiveStatus(stepStatusText(0, 'tool'));
        }, function (err) {
          if (signal.aborted || (err && err.name === 'AbortError')) { aborted = true; return; }
          // 流水线自身异常也回填给模型，让模型决定重试或换路径
          toolMsg.content = '错误：' + (err && err.message ? err.message : String(err));
          toolMsg.isError = true;
          toolMsg.meta.status = 'error';
          toolMsg.meta.durationMs = Date.now() - toolMsg.meta.startedAt;
        }).then(function () {
          if (aborted) return;
          AgentSessions.touch(session);
          AgentSessions.persist();
          render();
        });
      });
    });

    return chain.then(function () {
      if (aborted || signal.aborted) {
        session.messages.length = checkpoint; // 回滚整个未完成步骤
        return { aborted: true };
      }
      return { aborted: false };
    });
  }

  /** 停止当前轮次：中断模型请求与正在执行的工具 */
  function stopAgentTurn() {
    if (!AgentState.running || !AgentState.abortController) return;
    try {
      AgentState.abortController.abort(new DOMException('用户已停止', 'AbortError'));
    } catch (err) {
      AgentState.abortController.abort();
    }
    setLiveStatus('正在停止…');
  }

  /** 重试最后一次失败的模型请求（从当前会话日志继续，不重复已完成的工具步骤） */
  function retryLastError() {
    if (AgentState.running) return;
    var session = AgentSessions.current();
    if (!session) return;
    var profile = AgentConfig.activeProfile();
    if (!AgentConfig.isUsable(profile)) {
      openConfigSheet(profile ? profile.id : null);
      flashNotice('请先完成模型配置，再重试。');
      return;
    }
    for (var i = session.messages.length - 1; i >= 0; i -= 1) {
      var m = session.messages[i];
      if (m.role === 'notice' && m.meta && m.meta.kind === 'error') {
        session.messages.splice(i, 1);
        break;
      }
    }
    AgentSessions.persist();
    render();
    runAgentLoop(session, profile).catch(function (err) {
      flashNotice('Agent 运行异常：' + sanitizeError(err, profile));
    });
  }

  /* ---------------------- 待发送队列（DSH Go 风格的运行中排队） ---------------------- */

  function enqueueMessage(text) {
    var content = String(text || '').trim();
    if (!content) return false;
    AgentState.queue.push({ id: newId('q'), text: content });
    renderQueue();
    updateComposer();
    return true;
  }

  function flushQueue() {
    if (AgentState.running || !AgentState.queue.length) return;
    var next = AgentState.queue.shift();
    renderQueue();
    if (!startUserTurn(next.text)) {
      AgentState.queue.unshift(next);
      renderQueue();
    }
  }

  function sendQueuedNow(id) {
    var index = AgentState.queue.findIndex(function (item) { return item.id === id; });
    if (index === -1) return;
    if (index > 0) {
      var moved = AgentState.queue.splice(index, 1)[0];
      AgentState.queue.unshift(moved);
      renderQueue();
    }
    if (AgentState.running) stopAgentTurn();
    else flushQueue();
  }

  function recallQueued(id) {
    var index = AgentState.queue.findIndex(function (item) { return item.id === id; });
    if (index === -1) return;
    var item = AgentState.queue.splice(index, 1)[0];
    renderQueue();
    var input = els.input;
    var existing = input.value.replace(/\s+$/, '');
    input.value = existing ? existing + '\n' + item.text : item.text;
    autoResizeAgentInput();
    updateComposer();
    try { input.focus(); } catch (err) { /* ignore */ }
  }

  /* ====================================================================== */
  /* 8. 更新连接状态（用于头部“连接状态”显示）                               */
  /* ====================================================================== */

  function resetConnState() {
    connSeq += 1;
    var p = AgentConfig.activeProfile();
    connState = { profileId: p ? p.id : null, status: 'idle', message: '' };
  }

  function autoTestConnection(force) {
    var p = AgentConfig.activeProfile();
    if (!p) return Promise.resolve();
    if (!AgentConfig.isUsable(p)) {
      connState = { profileId: p.id, status: 'unconfigured', message: '请先完成模型配置' };
      renderHeader();
      return Promise.resolve();
    }
    if (!force && connState.profileId === p.id && (connState.status === 'ok' || connState.status === 'testing')) return Promise.resolve();
    var seq = (connSeq += 1);
    connState = { profileId: p.id, status: 'testing', message: '正在测试连接…' };
    renderHeader();
    return AgentAdapters.test(p, AGENT_TEST_TIMEOUT_MS).then(function (result) {
      if (seq !== connSeq) return;
      connState = {
        profileId: p.id,
        status: 'ok',
        message: result.models.length ? '连接成功 · 可用模型 ' + result.models.length + ' 个' : '连接成功 · 最小请求已通过'
      };
      renderHeader();
    }, function (err) {
      if (seq !== connSeq) return;
      connState = { profileId: p.id, status: 'fail', message: sanitizeError(err, p) };
      renderHeader();
    });
  }

  /* ====================================================================== */
  /* 9. UI：模板、渲染、事件                                                 */
  /* ====================================================================== */

  var els = {};
  var pendingToastTimer = null;

  var PANEL_HTML = [
    '<div class="agent-header">',
    '  <div class="agent-header-row">',
    '    <div class="agent-profile-wrap" id="agentProfileWrap">',
    '      <button class="agent-profile-btn" id="agentProfileBtn" type="button" title="当前模型配置，点击切换">',
    '        <span class="agent-dot" id="agentDot" aria-hidden="true"></span>',
    '        <span class="agent-profile-text">',
    '          <span class="agent-provider" id="agentProviderText">未配置</span>',
    '          <span class="agent-model" id="agentModelText">点击配置模型</span>',
    '        </span>',
    '        <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    '      </button>',
    '      <div class="agent-profile-menu" id="agentProfileMenu" hidden></div>',
    '    </div>',
    '    <span class="agent-conn" id="agentConn" title="连接状态">未配置</span>',
    '    <div class="agent-header-actions">',
    '      <button class="pill-btn" id="agentConfigBtn" type="button">配置</button>',
    '      <button class="pill-btn" id="agentNewBtn" type="button">新建会话</button>',
    '    </div>',
    '  </div>',
    '  <div class="agent-header-row">',
    '    <select class="agent-input agent-session-select" id="agentSessionSelect" title="切换会话" aria-label="切换 Agent 会话"></select>',
    '    <div class="agent-header-actions">',
    '      <button class="pill-btn" id="agentExportBtn" type="button">导出</button>',
    '      <button class="pill-btn" id="agentClearBtn" type="button">清空</button>',
    '    </div>',
    '  </div>',
    '</div>',
    '<div class="agent-messages" id="agentMessages" aria-live="polite"></div>',
    '<div class="agent-queue" id="agentQueue" hidden>',
    '  <span class="agent-queue-title" id="agentQueueTitle">待发送消息</span>',
    '  <div class="agent-queue-list" id="agentQueueList"></div>',
    '</div>',
    '<div class="agent-composer">',
    '  <div class="composer">',
    '    <textarea id="agentInput" rows="1" placeholder="向 Piil Agent 发送任务，例如：搜索 DeepSeek Harness 是什么并总结要点" aria-label="Agent 输入框"></textarea>',
    '    <div class="composer-footer">',
    '      <div class="left-controls">',
    '        <span class="agent-step-hint" id="agentStepHint">Agent 模式 · 最多 ' + AGENT_MAX_STEPS + ' 步</span>',
    '      </div>',
    '      <div class="right-controls">',
    '        <button class="pill-btn" id="agentQueueBtn" type="button" title="本轮结束后自动发送" hidden>排队</button>',
    '        <button class="send-btn" id="agentSendBtn" type="button" title="发送" aria-label="发送">',
    '          <svg id="agentSendIcon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>',
    '        </button>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');

  var CONFIG_OVERLAY_HTML = [
    '<div class="agent-sheet" role="dialog" aria-modal="true" aria-labelledby="agentSheetTitle">',
    '  <div class="agent-sheet-head">',
    '    <h2 class="agent-sheet-title" id="agentSheetTitle">模型配置</h2>',
    '    <button class="pill-btn" id="agentConfigClose" type="button">关闭</button>',
    '  </div>',
    '  <div class="agent-sheet-body">',
    '    <div class="agent-profile-chips" id="agentProfileChips"></div>',
    '    <div class="agent-form">',
    '      <label class="agent-field">',
    '        <span class="agent-field-label">配置名称</span>',
    '        <input class="agent-input" id="cfgName" type="text" maxlength="40" placeholder="例如：Piil 官方 / DeepSeek 主力" autocomplete="off" />',
    '      </label>',
    '      <label class="agent-field">',
    '        <span class="agent-field-label">服务商</span>',
    '        <select class="agent-input" id="cfgProvider"></select>',
    '        <span class="agent-field-hint" id="cfgProviderHint"></span>',
    '      </label>',
    '      <label class="agent-field">',
    '        <span class="agent-field-label">Base URL</span>',
    '        <input class="agent-input" id="cfgBaseUrl" type="url" placeholder="https://piil.pinkoc.top/v1" autocomplete="off" spellcheck="false" />',
    '      </label>',
    '      <label class="agent-field">',
    '        <span class="agent-field-label">API 密钥</span>',
    '        <span class="agent-input-row">',
    '          <input class="agent-input" id="cfgKey" type="password" placeholder="填写你自己的 API Key（仅保存在本机存储中）" autocomplete="off" spellcheck="false" />',
    '          <button class="pill-btn" id="cfgKeyToggle" type="button">显示</button>',
    '        </span>',
    '      </label>',
    '      <label class="agent-field">',
    '        <span class="agent-field-label">模型名称</span>',
    '        <span class="agent-input-row">',
    '          <input class="agent-input" id="cfgModel" type="text" list="cfgModelList" placeholder="例如：piil-1.0-flash / deepseek-chat / gpt-4o" autocomplete="off" spellcheck="false" />',
    '          <button class="pill-btn" id="cfgFetchModels" type="button">获取模型</button>',
    '        </span>',
    '        <datalist id="cfgModelList"></datalist>',
    '        <select class="agent-input" id="cfgModelSelect" title="从获取到的模型中选择" hidden></select>',
    '        <span class="agent-field-hint" id="cfgModelsHint"></span>',
    '      </label>',
    '      <label class="agent-check">',
    '        <input type="checkbox" id="cfgCompat" checked />',
    '        <span>使用 OpenAI 兼容模式</span>',
    '      </label>',
    '      <p class="agent-field-hint" id="cfgCompatHint">保持开启时按 OpenAI Chat Completions 协议请求（POST /chat/completions）；取消勾选后按 Anthropic Messages 原生协议请求（POST /messages，x-api-key）。</p>',
    '      <div class="agent-test-row">',
    '        <button class="pill-btn" id="cfgTestBtn" type="button">测试连接</button>',
    '        <span class="agent-test-result" id="cfgTestResult" role="status"></span>',
    '      </div>',
    '    </div>',
    '    <details class="agent-sheet-section" id="cfgToolsSection">',
    '      <summary>工具设置（搜索接口 / 网页代理 / 始终允许）</summary>',
    '      <div class="agent-sheet-section-body">',
    '        <label class="agent-field">',
    '          <span class="agent-field-label">搜索接口（search_web）</span>',
    '          <select class="agent-input" id="toolSearchProvider"></select>',
    '        </label>',
    '        <label class="agent-field">',
    '          <span class="agent-field-label">自定义搜索 URL 模板</span>',
    '          <input class="agent-input" id="toolSearchTemplate" type="text" placeholder="https://example.com/search?q={query}" autocomplete="off" spellcheck="false" />',
    '          <span class="agent-field-hint">仅“自定义搜索”时使用；{query} 会替换为 URL 编码后的关键词，{count} 会替换为结果条数。返回 JSON（results / items / organic 等常见结构）或纯文本均可。</span>',
    '        </label>',
    '        <label class="agent-field">',
    '          <span class="agent-field-label">网页代理 URL 模板（read_url）</span>',
    '          <input class="agent-input" id="toolProxyTemplate" type="text" placeholder="https://r.jina.ai/{url}" autocomplete="off" spellcheck="false" />',
    '          <span class="agent-field-hint">read_url 会优先直连目标网页，被跨域（CORS）或网络限制拦截时再经此代理；{url} 会替换为 URL 编码后的目标地址。留空表示不使用代理。网页内容会经代理转发，请注意隐私。</span>',
    '        </label>',
    '        <div class="agent-approvals" id="toolApprovals"></div>',
    '      </div>',
    '    </details>',
    '  </div>',
    '  <div class="agent-sheet-foot">',
    '    <button class="pill-btn agent-danger" id="cfgDeleteBtn" type="button">删除此配置</button>',
    '    <div class="agent-sheet-foot-right">',
    '      <button class="pill-btn" id="cfgSaveOnlyBtn" type="button">仅保存</button>',
    '      <button class="pill-btn agent-primary" id="cfgSaveUseBtn" type="button">保存并使用</button>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');

  var EXPORT_OVERLAY_HTML = [
    '<div class="agent-sheet" role="dialog" aria-modal="true" aria-labelledby="agentExportTitle">',
    '  <div class="agent-sheet-head">',
    '    <h2 class="agent-sheet-title" id="agentExportTitle">导出会话</h2>',
    '    <button class="pill-btn" id="agentExportClose" type="button">关闭</button>',
    '  </div>',
    '  <div class="agent-sheet-body">',
    '    <p class="agent-field-hint">导出的 JSON 包含当前会话的完整消息与工具调用记录（含工具参数与结果），不包含 API 密钥。</p>',
    '    <textarea class="agent-export-text" id="agentExportText" readonly spellcheck="false" aria-label="导出的会话 JSON"></textarea>',
    '  </div>',
    '  <div class="agent-sheet-foot">',
    '    <span class="agent-test-result" id="agentExportStatus"></span>',
    '    <div class="agent-sheet-foot-right">',
    '      <button class="pill-btn" id="agentExportCopy" type="button">复制 JSON</button>',
    '      <button class="pill-btn agent-primary" id="agentExportDownload" type="button">下载文件</button>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');

  function byId(id) { return document.getElementById(id); }

  function mountAgentUI() {
    els.toggle = byId('agentToggle');
    if (!els.toggle) return false;

    var panel = document.createElement('section');
    panel.id = 'agentPanel';
    panel.className = 'agent-panel';
    panel.setAttribute('aria-label', 'Agent 模式');
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = PANEL_HTML;
    document.body.appendChild(panel);
    els.panel = panel;

    var configOverlay = document.createElement('div');
    configOverlay.id = 'agentConfigOverlay';
    configOverlay.className = 'agent-overlay';
    configOverlay.hidden = true;
    configOverlay.innerHTML = CONFIG_OVERLAY_HTML;
    document.body.appendChild(configOverlay);
    els.configOverlay = configOverlay;

    var exportOverlay = document.createElement('div');
    exportOverlay.id = 'agentExportOverlay';
    exportOverlay.className = 'agent-overlay';
    exportOverlay.hidden = true;
    exportOverlay.innerHTML = EXPORT_OVERLAY_HTML;
    document.body.appendChild(exportOverlay);
    els.exportOverlay = exportOverlay;

    var toast = document.createElement('div');
    toast.id = 'agentToast';
    toast.className = 'agent-toast';
    toast.setAttribute('role', 'status');
    document.body.appendChild(toast);
    els.toast = toast;

    [
      'agentProfileBtn', 'agentProfileMenu', 'agentDot', 'agentProviderText', 'agentModelText', 'agentConn',
      'agentConfigBtn', 'agentNewBtn', 'agentSessionSelect', 'agentExportBtn', 'agentClearBtn', 'agentMessages',
      'agentQueue', 'agentQueueTitle', 'agentQueueList', 'agentInput', 'agentStepHint', 'agentQueueBtn',
      'agentSendBtn', 'agentSendIcon',
      'agentConfigClose', 'agentProfileChips', 'cfgName', 'cfgProvider', 'cfgProviderHint', 'cfgBaseUrl', 'cfgKey',
      'cfgKeyToggle', 'cfgModel', 'cfgModelList', 'cfgFetchModels', 'cfgModelSelect', 'cfgModelsHint', 'cfgCompat',
      'cfgTestBtn', 'cfgTestResult', 'cfgToolsSection', 'toolSearchProvider', 'toolSearchTemplate', 'toolProxyTemplate',
      'toolApprovals', 'cfgDeleteBtn', 'cfgSaveOnlyBtn', 'cfgSaveUseBtn',
      'agentExportClose', 'agentExportText', 'agentExportStatus', 'agentExportCopy', 'agentExportDownload'
    ].forEach(function (id) {
      els[id] = byId(id);
    });
    // 常用别名
    els.profileBtn = els.agentProfileBtn;
    els.profileMenu = els.agentProfileMenu;
    els.dot = els.agentDot;
    els.providerText = els.agentProviderText;
    els.modelText = els.agentModelText;
    els.conn = els.agentConn;
    els.configBtn = els.agentConfigBtn;
    els.newBtn = els.agentNewBtn;
    els.sessionSelect = els.agentSessionSelect;
    els.exportBtn = els.agentExportBtn;
    els.clearBtn = els.agentClearBtn;
    els.messages = els.agentMessages;
    els.queue = els.agentQueue;
    els.queueTitle = els.agentQueueTitle;
    els.queueList = els.agentQueueList;
    els.input = els.agentInput;
    els.stepHint = els.agentStepHint;
    els.queueBtn = els.agentQueueBtn;
    els.sendBtn = els.agentSendBtn;
    els.sendIcon = els.agentSendIcon;
    els.exportText = els.agentExportText;
    els.exportStatus = els.agentExportStatus;
    return true;
  }

  /* ---------------------- 轻提示 ---------------------- */

  function flashNotice(text) {
    if (!els.toast) return;
    els.toast.textContent = String(text || '');
    els.toast.classList.add('show');
    if (pendingToastTimer) clearTimeout(pendingToastTimer);
    pendingToastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, 2800);
  }

  function setLiveStatus(text) {
    AgentState.liveStatus = text || '';
    var bubble = els.messages ? els.messages.querySelector('.agent-live .bubble') : null;
    if (bubble) bubble.textContent = AgentState.liveStatus || '正在思考…';
  }

  /* ---------------------- 头部 / 会话列表 / 队列渲染 ---------------------- */

  function renderHeader() {
    if (!els.providerText) return;
    var p = AgentConfig.activeProfile();
    var preset = p ? (PROVIDER_PRESETS[p.provider] || PROVIDER_PRESETS.custom) : null;
    els.providerText.textContent = p ? (p.name || (preset ? preset.label : '未配置')) : '未配置';
    els.modelText.textContent = p && p.model ? p.model : '未设置模型（点击配置）';

    var usable = AgentConfig.isUsable(p);
    var status = 'idle';
    var label = '未配置';
    var title = '请先完成模型配置';
    if (usable && connState.profileId === p.id) {
      if (connState.status === 'testing') { status = 'testing'; label = '连接中…'; title = '正在测试连接…'; }
      else if (connState.status === 'ok') { status = 'ok'; label = '已连接'; title = connState.message || '连接正常'; }
      else if (connState.status === 'fail') { status = 'fail'; label = '连接失败'; title = connState.message || '连接失败'; }
      else { label = '未连接'; title = '进入 Agent 模式或保存配置时会自动测试连接'; }
    } else if (usable) {
      label = '未连接';
      title = '尚未测试连接';
    }
    els.conn.textContent = label;
    els.conn.className = 'agent-conn' + (status === 'ok' ? ' is-ok' : status === 'fail' ? ' is-fail' : status === 'testing' ? ' is-testing' : '');
    els.conn.title = title;
    els.dot.className = 'agent-dot' + (status === 'ok' ? ' is-ok' : status === 'fail' ? ' is-fail' : status === 'testing' ? ' is-testing' : '');

    var running = AgentState.running;
    els.newBtn.disabled = running;
    els.exportBtn.disabled = running;
    els.clearBtn.disabled = running;
    els.sessionSelect.disabled = running;
  }

  function renderSessions() {
    if (!els.sessionSelect) return;
    els.sessionSelect.replaceChildren();
    AgentSessions.state.sessions.forEach(function (session) {
      var option = document.createElement('option');
      option.value = session.id;
      option.textContent = AgentSessions.label(session);
      els.sessionSelect.appendChild(option);
    });
    els.sessionSelect.value = AgentSessions.state.activeId || '';
  }

  function renderQueue() {
    if (!els.queue) return;
    var queue = AgentState.queue;
    els.queueList.replaceChildren();
    if (!queue.length) {
      els.queue.hidden = true;
      return;
    }
    els.queue.hidden = false;
    els.queueTitle.textContent = '待发送消息（' + queue.length + ' 条，本轮结束后自动发送）';
    queue.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'agent-queue-item';
      var text = document.createElement('span');
      text.className = 'agent-queue-text';
      text.textContent = item.text;
      var now = document.createElement('button');
      now.type = 'button';
      now.className = 'agent-mini-btn';
      now.dataset.action = 'now';
      now.dataset.id = item.id;
      now.textContent = '立即发送';
      now.title = '中断当前轮次并立即发送这条消息';
      var recall = document.createElement('button');
      recall.type = 'button';
      recall.className = 'agent-mini-btn';
      recall.dataset.action = 'recall';
      recall.dataset.id = item.id;
      recall.textContent = '撤回';
      recall.title = '撤回并放回输入框';
      row.append(text, now, recall);
      els.queueList.appendChild(row);
    });
  }

  /* ---------------------- 消息渲染 ---------------------- */

  var STATUS_TEXT = { running: '执行中…', done: '完成', error: '失败', denied: '已拒绝' };

  function buildEmptyState(profile) {
    var wrap = document.createElement('div');
    wrap.className = 'agent-empty';
    var logo = document.createElement('img');
    logo.className = 'agent-empty-logo';
    logo.src = LOGO_URL;
    logo.alt = 'Piil';
    logo.width = 48;
    logo.height = 48;
    logo.referrerPolicy = 'no-referrer';
    var title = document.createElement('h2');
    title.className = 'agent-empty-title';
    title.textContent = 'Piil Agent 模式';
    var desc = document.createElement('p');
    desc.className = 'agent-empty-desc';
    wrap.append(logo, title, desc);

    if (!AgentConfig.isUsable(profile)) {
      desc.textContent = '配置模型后即可开始：使用 Piil 官方接口并填写你自己的 API 密钥，或接入 DeepSeek、OpenAI、Anthropic 等自定义服务商。Agent 可以调用工具、联网搜索，并跨会话记住你的偏好。';
      var actions = document.createElement('div');
      actions.className = 'agent-empty-actions';
      var cta = document.createElement('button');
      cta.type = 'button';
      cta.className = 'agent-cta';
      cta.textContent = '配置模型';
      cta.addEventListener('click', function () { openConfigSheet(profile ? profile.id : null); });
      actions.appendChild(cta);
      wrap.appendChild(actions);
    } else {
      desc.textContent = '输入任务，Agent 会自行判断是否调用工具。支持联网搜索、读取网页、计算、跨会话记忆；访问外部资源前会先请求你的授权。';
      var suggestions = document.createElement('div');
      suggestions.className = 'agent-suggestions';
      SAMPLE_PROMPTS.forEach(function (text) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'agent-suggestion';
        btn.textContent = text;
        btn.addEventListener('click', function () {
          els.input.value = text;
          autoResizeAgentInput();
          updateComposer();
          try { els.input.focus(); } catch (err) { /* ignore */ }
        });
        suggestions.appendChild(btn);
      });
      wrap.appendChild(suggestions);
    }
    return wrap;
  }

  function buildUserNode(msg) {
    var wrap = document.createElement('div');
    wrap.className = 'message user';
    var bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = String(msg.content || '');
    wrap.appendChild(bubble);
    return wrap;
  }

  function buildAssistantNode(msg) {
    var text = String(msg.content || '').trim();
    if (!text) return null;
    var wrap = document.createElement('div');
    wrap.className = 'message assistant';
    var bubble = document.createElement('div');
    bubble.className = 'bubble agent-text';
    bubble.textContent = text;
    wrap.appendChild(bubble);
    return wrap;
  }

  function buildToolNode(msg) {
    var meta = msg.meta || {};
    var status = meta.status || 'done';
    var details = document.createElement('details');
    details.className = 'agent-tool';
    details.dataset.msgId = msg.id;
    if (status === 'running' || expandedTools[msg.id]) details.open = true;
    details.addEventListener('toggle', function () {
      // 运行中的工具卡片自动展开不计入“用户手动展开”，完成后仍会自动折叠
      if (status === 'running') return;
      if (details.open) expandedTools[msg.id] = true;
      else delete expandedTools[msg.id];
    });

    var summary = document.createElement('summary');
    summary.className = 'agent-tool-summary';
    var icon = document.createElement('span');
    icon.className = 'agent-tool-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '🔧';
    var title = document.createElement('span');
    title.className = 'agent-tool-title';
    var label = meta.toolLabel && meta.toolLabel !== msg.name ? '（' + meta.toolLabel + '）' : '';
    title.textContent = '调用 ' + msg.name + label;
    var badge = document.createElement('span');
    badge.className = 'agent-tool-status is-' + status;
    badge.textContent = (STATUS_TEXT[status] || status) + (meta.durationMs != null && status !== 'running' ? ' · ' + formatDuration(meta.durationMs) : '');
    summary.append(icon, title, badge);

    var body = document.createElement('div');
    body.className = 'agent-tool-body';
    var argsRow = document.createElement('div');
    argsRow.className = 'agent-tool-row';
    var argsLabel = document.createElement('span');
    argsLabel.className = 'agent-tool-label';
    argsLabel.textContent = '参数';
    var argsPre = document.createElement('pre');
    argsPre.className = 'agent-tool-pre';
    var argsText = typeof meta.args === 'string' ? meta.args : JSON.stringify(meta.args == null ? {} : meta.args, null, 2);
    argsPre.textContent = argsText.length > 1500 ? argsText.slice(0, 1500) + '\n…（参数展示已截断）' : argsText;
    argsRow.append(argsLabel, argsPre);

    var resultRow = document.createElement('div');
    resultRow.className = 'agent-tool-row';
    var resultLabel = document.createElement('span');
    resultLabel.className = 'agent-tool-label';
    resultLabel.textContent = '结果';
    var resultPre = document.createElement('pre');
    resultPre.className = 'agent-tool-pre' + (status === 'error' || status === 'denied' ? ' is-error' : '');
    if (status === 'running') resultPre.textContent = '执行中…';
    else resultPre.textContent = String(msg.content || '（无结果）');
    resultRow.append(resultLabel, resultPre);

    body.append(argsRow, resultRow);
    details.append(summary, body);
    return details;
  }

  function buildApprovalNode(msg) {
    var meta = msg.meta || {};
    var wrap = document.createElement('div');
    wrap.className = 'agent-approval';
    wrap.dataset.msgId = msg.id;
    var title = document.createElement('div');
    title.className = 'agent-approval-title';
    title.textContent = '🔐 需要授权：' + (meta.toolName || '工具') + (meta.toolLabel && meta.toolLabel !== meta.toolName ? '（' + meta.toolLabel + '）' : '');
    wrap.appendChild(title);
    if (meta.reason) {
      var reason = document.createElement('p');
      reason.className = 'agent-approval-reason';
      reason.textContent = String(meta.reason);
      wrap.appendChild(reason);
    }
    var pre = document.createElement('pre');
    pre.className = 'agent-tool-pre';
    var argsText = JSON.stringify(meta.args == null ? {} : meta.args, null, 2);
    pre.textContent = argsText.length > 1200 ? argsText.slice(0, 1200) + '\n…（参数展示已截断）' : argsText;
    wrap.appendChild(pre);

    if (meta.status === 'pending') {
      var actions = document.createElement('div');
      actions.className = 'agent-approval-actions';
      var allowOnce = document.createElement('button');
      allowOnce.type = 'button';
      allowOnce.className = 'pill-btn agent-primary';
      allowOnce.textContent = '本次允许';
      allowOnce.addEventListener('click', function () { resolveApproval(msg.id, 'once'); });
      var allowAlways = document.createElement('button');
      allowAlways.type = 'button';
      allowAlways.className = 'pill-btn';
      allowAlways.textContent = '始终允许';
      allowAlways.title = '以后不再询问该工具（可在「配置 → 工具设置」中撤销）';
      allowAlways.addEventListener('click', function () { resolveApproval(msg.id, 'always'); });
      var deny = document.createElement('button');
      deny.type = 'button';
      deny.className = 'pill-btn agent-danger';
      deny.textContent = '拒绝';
      deny.addEventListener('click', function () { resolveApproval(msg.id, 'deny'); });
      actions.append(allowOnce, allowAlways, deny);
      wrap.appendChild(actions);
    } else {
      var status = document.createElement('span');
      status.className = 'agent-approval-status';
      if (meta.status === 'allowed-once') { status.textContent = '已允许（仅本次）'; status.classList.add('is-ok'); }
      else if (meta.status === 'allowed-always') { status.textContent = '已允许（始终允许该工具）'; status.classList.add('is-ok'); }
      else if (meta.status === 'denied') { status.textContent = '已拒绝，工具未执行'; status.classList.add('is-deny'); }
      else { status.textContent = '已取消'; }
      wrap.appendChild(status);
    }
    return wrap;
  }

  function buildErrorNode(msg, session) {
    var meta = msg.meta || {};
    var wrap = document.createElement('div');
    wrap.className = 'agent-error';
    var text = document.createElement('div');
    text.className = 'agent-error-text';
    text.innerHTML = '<svg class="agent-error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg><span></span>';
    text.querySelector('span').textContent = String(meta.text || msg.content || '出错了');
    wrap.appendChild(text);
    if (meta.retry && !AgentState.running && session === AgentSessions.current()) {
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'pill-btn';
      retry.textContent = '重试';
      retry.addEventListener('click', function () { retryLastError(); });
      wrap.appendChild(retry);
    }
    return wrap;
  }

  function buildMessageNode(msg, session) {
    if (msg.role === 'user') return buildUserNode(msg);
    if (msg.role === 'assistant') return buildAssistantNode(msg);
    if (msg.role === 'tool') return buildToolNode(msg);
    if (msg.role === 'notice') {
      var meta = msg.meta || {};
      if (meta.kind === 'approval') return buildApprovalNode(msg);
      if (meta.kind === 'error') return buildErrorNode(msg, session);
      var notice = document.createElement('div');
      notice.className = 'agent-notice';
      notice.textContent = String(meta.text || msg.content || '');
      return notice;
    }
    return null;
  }

  function renderMessages() {
    if (!els.messages) return;
    var box = els.messages;
    var session = AgentSessions.current();
    box.replaceChildren();
    if (!session) return;
    if (session.messages.length === 0) {
      box.appendChild(buildEmptyState(AgentConfig.activeProfile()));
    } else {
      session.messages.forEach(function (msg) {
        var node = buildMessageNode(msg, session);
        if (node) box.appendChild(node);
      });
    }
    if (AgentState.running) {
      var live = document.createElement('div');
      live.className = 'message assistant loading agent-live';
      var bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.textContent = AgentState.liveStatus || '正在思考…';
      live.appendChild(bubble);
      box.appendChild(live);
    }
    box.scrollTop = box.scrollHeight;
  }

  function render() {
    if (!els.panel) return;
    renderHeader();
    renderSessions();
    renderMessages();
    renderQueue();
    updateComposer();
  }

  function autoResizeAgentInput() {
    if (!els.input) return;
    // 空输入时固定单行高度：避免长 placeholder 在窄屏换行后撑出滚动条
    if (!els.input.value) {
      els.input.style.height = '24px';
      return;
    }
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 128) + 'px';
  }

  function updateComposer() {
    if (!els.sendBtn) return;
    var running = AgentState.running;
    var hasText = !!els.input.value.trim();
    els.sendBtn.classList.toggle('stop', running);
    els.sendBtn.classList.toggle('ready', !running && hasText);
    els.sendBtn.title = running ? '停止当前轮次' : '发送';
    els.sendBtn.setAttribute('aria-label', running ? '停止' : '发送');
    els.sendIcon.innerHTML = running ? STOP_ICON_SVG : SEND_ICON_SVG;
    els.queueBtn.hidden = !(running && hasText);
    els.stepHint.textContent = running ? '运行中 · 输入后回车或点“排队”可稍后发送' : 'Agent 模式 · 最多 ' + AGENT_MAX_STEPS + ' 步';
  }

  /* ---------------------- 工具审批 ---------------------- */

  function requestApproval(req, signal) {
    return new Promise(function (resolve) {
      if (signal.aborted) { resolve('deny'); return; }
      var session = AgentSessions.current();
      var msg = {
        id: newId('msg'),
        role: 'notice',
        content: '',
        ts: Date.now(),
        meta: {
          kind: 'approval',
          toolName: req.toolName,
          toolLabel: req.toolLabel,
          args: req.args,
          reason: req.reason || '',
          status: 'pending'
        }
      };
      session.messages.push(msg);
      pendingApprovals.set(msg.id, resolve);
      setLiveStatus('等待工具授权…');
      var onAbort = function () {
        var fn = pendingApprovals.get(msg.id);
        if (!fn) return;
        pendingApprovals.delete(msg.id);
        msg.meta.status = 'cancelled';
        fn('deny');
      };
      signal.addEventListener('abort', onAbort, { once: true });
      render();
    });
  }

  function resolveApproval(msgId, decision) {
    var fn = pendingApprovals.get(msgId);
    if (!fn) return;
    pendingApprovals.delete(msgId);
    var session = AgentSessions.current();
    var msg = session ? session.messages.find(function (m) { return m.id === msgId; }) : null;
    if (msg && msg.meta) {
      msg.meta.status = decision === 'always' ? 'allowed-always' : (decision === 'once' ? 'allowed-once' : 'denied');
    }
    setLiveStatus(AgentState.running ? '正在继续…' : '');
    fn(decision);
    AgentSessions.persist();
    render();
  }

  /* ---------------------- 配置浮层 ---------------------- */

  var cfgEditingId = null; // 正在编辑的已保存配置 id；null 表示新建草稿
  var cfgDraft = null;     // 新建配置草稿
  var cfgBusy = false;     // 测试连接 / 获取模型中
  var cfgFromHistoryClose = false;

  function showOverlay(overlay, kind) {
    hideOverlay(els.configOverlay);
    hideOverlay(els.exportOverlay);
    overlay.hidden = false;
    try {
      if (window.history && typeof history.pushState === 'function') history.pushState({ piilAgentDialog: kind }, '');
    } catch (err) { /* 某些环境（如 file:// 受限）不支持 pushState，此时仅能用关闭按钮 / Esc 关闭 */ }
  }

  function hideOverlay(overlay) {
    if (overlay) overlay.hidden = true;
  }

  function closeOverlay(overlay) {
    if (!overlay || overlay.hidden) return;
    var hadState = !!(window.history && history.state && history.state.piilAgentDialog);
    hideOverlay(overlay);
    closeProfileMenu();
    if (hadState) {
      try { history.back(); } catch (err) { /* ignore */ }
    }
  }

  function setTestResult(text, type) {
    if (!els.cfgTestResult) return;
    els.cfgTestResult.textContent = text || '';
    els.cfgTestResult.className = 'agent-test-result' + (type === 'ok' ? ' is-ok' : type === 'error' ? ' is-error' : '');
  }

  function setCfgBusy(busy) {
    cfgBusy = !!busy;
    [els.cfgFetchModels, els.cfgTestBtn, els.cfgSaveOnlyBtn, els.cfgSaveUseBtn, els.cfgDeleteBtn].forEach(function (btn) {
      if (btn) btn.disabled = cfgBusy;
    });
    if (els.cfgFetchModels) els.cfgFetchModels.textContent = cfgBusy ? '处理中…' : '获取模型';
  }

  function updateProviderHint() {
    var provider = els.cfgProvider.value;
    var preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
    els.cfgProviderHint.textContent = preset.hint || '';
  }

  function fillConfigForm(profile) {
    els.cfgName.value = profile.name || '';
    els.cfgProvider.value = PROVIDER_PRESETS[profile.provider] ? profile.provider : 'custom';
    els.cfgBaseUrl.value = profile.baseUrl || '';
    els.cfgKey.value = profile.apiKey || '';
    els.cfgKey.type = 'password';
    els.cfgKeyToggle.textContent = '显示';
    els.cfgModel.value = profile.model || '';
    els.cfgCompat.checked = profile.useOpenAICompat !== false;
    els.cfgModelList.replaceChildren();
    els.cfgModelSelect.replaceChildren();
    els.cfgModelSelect.hidden = true;
    els.cfgModelsHint.textContent = '';
    els.cfgModelsHint.classList.remove('is-error');
    els.cfgDeleteBtn.textContent = cfgEditingId ? '删除此配置' : '放弃新配置';
    updateProviderHint();
  }

  function readConfigForm() {
    var provider = els.cfgProvider.value;
    var preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
    return {
      id: cfgEditingId || (cfgDraft && cfgDraft.id) || AgentConfig.newId(),
      name: els.cfgName.value.trim() || preset.label,
      provider: provider,
      baseUrl: els.cfgBaseUrl.value.trim(),
      apiKey: els.cfgKey.value.trim(),
      model: els.cfgModel.value.trim(),
      useOpenAICompat: els.cfgCompat.checked
    };
  }

  function renderProfileChips() {
    var wrap = els.agentProfileChips;
    wrap.replaceChildren();
    AgentConfig.state.profiles.forEach(function (p) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'agent-chip' + (cfgEditingId === p.id ? ' selected' : '');
      chip.textContent = (p.name || (PROVIDER_PRESETS[p.provider] || {}).label || '配置') + (AgentConfig.state.activeId === p.id ? ' · 当前' : '');
      chip.addEventListener('click', function () {
        cfgEditingId = p.id;
        cfgDraft = null;
        fillConfigForm(p);
        renderProfileChips();
        setTestResult('', '');
      });
      wrap.appendChild(chip);
    });
    if (!cfgEditingId && cfgDraft) {
      var draftChip = document.createElement('button');
      draftChip.type = 'button';
      draftChip.className = 'agent-chip selected';
      draftChip.textContent = '新配置（未保存）';
      draftChip.addEventListener('click', function () {
        fillConfigForm(cfgDraft);
        renderProfileChips();
        setTestResult('', '');
      });
      wrap.appendChild(draftChip);
    }
    var add = document.createElement('button');
    add.type = 'button';
    add.className = 'agent-chip agent-chip-new';
    add.textContent = '+ 新建配置';
    add.addEventListener('click', function () {
      cfgEditingId = null;
      cfgDraft = AgentConfig.createProfileDraft();
      fillConfigForm(cfgDraft);
      renderProfileChips();
      setTestResult('', '');
    });
    wrap.appendChild(add);
  }

  function fillToolSettingsForm() {
    els.toolSearchProvider.replaceChildren();
    Object.keys(SEARCH_PROVIDERS).forEach(function (key) {
      var option = document.createElement('option');
      option.value = key;
      option.textContent = SEARCH_PROVIDERS[key].label;
      els.toolSearchProvider.appendChild(option);
    });
    var settings = AgentConfig.toolSettings;
    els.toolSearchProvider.value = SEARCH_PROVIDERS[settings.searchProvider] ? settings.searchProvider : 'duckduckgo';
    els.toolSearchTemplate.value = settings.searchTemplate || '';
    els.toolProxyTemplate.value = settings.proxyTemplate || '';
    syncSearchTemplateState();
  }

  function syncSearchTemplateState() {
    var isCustom = els.toolSearchProvider.value === 'custom';
    els.toolSearchTemplate.disabled = !isCustom;
    els.toolSearchTemplate.placeholder = isCustom
      ? 'https://example.com/search?q={query}'
      : '（已选内置搜索接口，无需填写模板）';
  }

  function renderApprovalsList() {
    var wrap = els.toolApprovals;
    wrap.replaceChildren();
    var title = document.createElement('span');
    title.className = 'agent-field-label';
    title.textContent = '始终允许的工具';
    wrap.appendChild(title);
    var names = AgentApprovals.list();
    if (!names.length) {
      var empty = document.createElement('p');
      empty.className = 'agent-field-hint';
      empty.textContent = '暂无“始终允许”的工具，所有需要审批的工具都会在调用前询问。';
      wrap.appendChild(empty);
      return;
    }
    names.forEach(function (name) {
      var row = document.createElement('div');
      row.className = 'agent-approval-item';
      var label = document.createElement('span');
      var def = AgentTools.get(name);
      label.textContent = name + (def && def.label ? '（' + def.label + '）' : '');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agent-mini-btn';
      btn.textContent = '撤销';
      btn.addEventListener('click', function () {
        AgentApprovals.revoke(name);
        renderApprovalsList();
        flashNotice('已撤销对 ' + name + ' 的始终允许。');
      });
      row.append(label, btn);
      wrap.appendChild(row);
    });
  }

  function fillProviderOptions() {
    if (els.cfgProvider.options.length) return;
    els.cfgProvider.replaceChildren();
    Object.keys(PROVIDER_PRESETS).forEach(function (key) {
      var option = document.createElement('option');
      option.value = key;
      option.textContent = PROVIDER_PRESETS[key].label;
      els.cfgProvider.appendChild(option);
    });
  }

  function openConfigSheet(profileId) {
    if (!els.configOverlay) return;
    fillProviderOptions();
    var editing = profileId ? AgentConfig.getProfile(profileId) : null;
    if (editing) {
      cfgEditingId = editing.id;
      cfgDraft = null;
      fillConfigForm(editing);
    } else {
      cfgEditingId = null;
      cfgDraft = AgentConfig.createProfileDraft();
      fillConfigForm(cfgDraft);
    }
    renderProfileChips();
    fillToolSettingsForm();
    renderApprovalsList();
    setTestResult('', '');
    setCfgBusy(false);
    showOverlay(els.configOverlay, 'config');
    try { els.cfgName.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }

  function handleProviderChange() {
    var provider = els.cfgProvider.value;
    var preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
    if (preset.baseUrl) els.cfgBaseUrl.value = preset.baseUrl;
    els.cfgCompat.checked = preset.compat !== false;
    var currentName = els.cfgName.value.trim();
    var isPresetLabel = Object.keys(PROVIDER_PRESETS).some(function (key) { return PROVIDER_PRESETS[key].label === currentName; });
    if (!currentName || isPresetLabel || currentName === '新配置') els.cfgName.value = preset.label;
    els.cfgModelSelect.hidden = true;
    els.cfgModelsHint.textContent = '';
    els.cfgModelsHint.classList.remove('is-error');
    updateProviderHint();
  }

  function populateModelOptions(models, fillIfEmpty) {
    els.cfgModelList.replaceChildren();
    els.cfgModelSelect.replaceChildren();
    if (!models.length) {
      els.cfgModelSelect.hidden = true;
      return;
    }
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '选择模型（共 ' + models.length + ' 个）';
    els.cfgModelSelect.appendChild(placeholder);
    models.forEach(function (id) {
      var opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      els.cfgModelList.appendChild(opt);
      var opt2 = document.createElement('option');
      opt2.value = id;
      opt2.textContent = id;
      els.cfgModelSelect.appendChild(opt2);
    });
    els.cfgModelSelect.hidden = false;
    if (fillIfEmpty && !els.cfgModel.value.trim()) els.cfgModel.value = models[0];
  }

  function fetchModelsFromForm() {
    if (cfgBusy) return Promise.resolve();
    var profile = readConfigForm();
    if (!isValidHttpUrl(profile.baseUrl)) { setTestResult('请先填写合法的 Base URL（以 http:// 或 https:// 开头）。', 'error'); return Promise.resolve(); }
    if (providerRequiresKey(profile) && !profile.apiKey) { setTestResult('请先填写 API 密钥。', 'error'); return Promise.resolve(); }
    setCfgBusy(true);
    setTestResult('', '');
    els.cfgModelsHint.textContent = '正在获取模型列表…';
    els.cfgModelsHint.classList.remove('is-error');
    return AgentAdapters.listModels(profile, AGENT_TEST_TIMEOUT_MS).then(function (models) {
      if (!models.length) {
        els.cfgModelSelect.hidden = true;
        els.cfgModelsHint.textContent = '接口未返回模型列表，请手动填写模型名称。';
        return;
      }
      populateModelOptions(models, true);
      els.cfgModelsHint.textContent = '已获取 ' + models.length + ' 个模型，可在输入框直接输入或从下拉框选择。';
    }, function (err) {
      els.cfgModelsHint.textContent = '获取模型列表失败：' + sanitizeError(err, profile);
      els.cfgModelsHint.classList.add('is-error');
    }).then(function () { setCfgBusy(false); });
  }

  function testConnectionFromForm() {
    if (cfgBusy) return Promise.resolve();
    var profile = readConfigForm();
    if (!isValidHttpUrl(profile.baseUrl)) { setTestResult('请先填写合法的 Base URL（以 http:// 或 https:// 开头）。', 'error'); return Promise.resolve(); }
    if (providerRequiresKey(profile) && !profile.apiKey) { setTestResult('请先填写 API 密钥。', 'error'); return Promise.resolve(); }
    if (!profile.model) { setTestResult('请先填写模型名称（或点击“获取模型”选择）。', 'error'); return Promise.resolve(); }
    setCfgBusy(true);
    setTestResult('正在测试连接…', '');
    return AgentAdapters.test(profile, AGENT_TEST_TIMEOUT_MS).then(function (result) {
      if (result.models.length) {
        populateModelOptions(result.models, false);
        setTestResult('连接成功 · 找到 ' + result.models.length + ' 个模型（' + (result.mode === 'models' ? '模型列表接口' : '最小请求') + '）', 'ok');
      } else {
        setTestResult('连接成功 · 最小对话请求已通过（' + (AgentAdapters.protocolOf(profile) === 'anthropic' ? 'Anthropic 原生协议' : 'OpenAI 兼容协议') + '）', 'ok');
      }
    }, function (err) {
      setTestResult('连接失败：' + sanitizeError(err, profile), 'error');
    }).then(function () { setCfgBusy(false); });
  }

  function readToolSettingsForm() {
    return {
      searchProvider: els.toolSearchProvider.value || 'duckduckgo',
      searchTemplate: els.toolSearchTemplate.value.trim(),
      proxyTemplate: els.toolProxyTemplate.value.trim()
    };
  }

  function validateToolSettings(settings) {
    if (settings.searchProvider === 'custom') {
      if (!settings.searchTemplate || settings.searchTemplate.indexOf('{query}') === -1) {
        return '自定义搜索 URL 模板必须包含 {query} 占位符。';
      }
      if (!isValidHttpUrl(settings.searchTemplate.split('{query}').join('test'))) {
        return '自定义搜索 URL 模板需为 http:// 或 https:// 地址。';
      }
    }
    if (settings.proxyTemplate) {
      if (settings.proxyTemplate.indexOf('{url}') === -1) return '网页代理 URL 模板必须包含 {url} 占位符。';
      if (!isValidHttpUrl(settings.proxyTemplate.split('{url}').join('https%3A%2F%2Fexample.com'))) {
        return '网页代理 URL 模板需为 http:// 或 https:// 地址。';
      }
    }
    return '';
  }

  function saveConfigForm(useNow) {
    if (cfgBusy) return;
    var form = readConfigForm();
    if (!isValidHttpUrl(form.baseUrl)) {
      setTestResult('Base URL 需以 http:// 或 https:// 开头。', 'error');
      els.cfgBaseUrl.focus();
      return;
    }
    if (providerRequiresKey(form) && !form.apiKey) {
      setTestResult('请填写 API 密钥（该服务商需要密钥）。', 'error');
      els.cfgKey.focus();
      return;
    }
    if (!form.model) {
      setTestResult('请填写模型名称（可点击“获取模型”拉取列表）。', 'error');
      els.cfgModel.focus();
      return;
    }
    var toolSettings = readToolSettingsForm();
    var toolError = validateToolSettings(toolSettings);
    if (toolError) {
      setTestResult(toolError, 'error');
      if (els.cfgToolsSection) els.cfgToolsSection.open = true;
      return;
    }

    var previousActive = AgentConfig.state.activeId;
    var wasActive = previousActive === form.id;
    if (useNow && !wasActive && AgentState.running) {
      setTestResult('Agent 正在运行，请先停止当前轮次再切换配置（可先点击“仅保存”）。', 'error');
      return;
    }
    if (useNow && !wasActive) {
      var currentSession = AgentSessions.current();
      if (currentSession && currentSession.messages.length > 0 && !window.confirm('切换模型配置会新建一个 Agent 会话，是否继续？')) {
        setTestResult('已取消切换（配置尚未保存，可点击“仅保存”）。', '');
        return;
      }
    }

    AgentConfig.updateProfile(form);
    AgentConfig.toolSettings = toolSettings;
    AgentConfig.persist();
    AgentConfig.persistTools();

    var switched = false;
    if (useNow && !wasActive) {
      AgentConfig.setActive(form.id);
      AgentConfig.persist();
      var session = AgentSessions.current();
      if (session && session.messages.length === 0) {
        session.profileId = form.id;
        AgentSessions.persist();
      } else {
        AgentSessions.create({ profileId: form.id });
      }
      switched = true;
    }

    closeOverlay(els.configOverlay);
    resetConnState();
    autoTestConnection(true);
    render();
    if (useNow) flashNotice(switched ? '已保存并切换到配置「' + form.name + '」，已新建会话。' : '配置「' + form.name + '」已保存。');
    else flashNotice('配置「' + form.name + '」已保存' + (wasActive ? '，正在重新测试连接。' : '。'));
  }

  function deleteConfigProfile() {
    if (cfgBusy) return;
    if (!cfgEditingId) {
      closeOverlay(els.configOverlay);
      return;
    }
    if (AgentConfig.state.profiles.length <= 1) {
      setTestResult('至少需要保留一套模型配置，无法删除。', 'error');
      return;
    }
    var profile = AgentConfig.getProfile(cfgEditingId);
    if (!profile) return;
    if (!window.confirm('删除配置「' + (profile.name || '未命名配置') + '」？对应的 API 密钥也会从本机移除。')) return;
    var wasActive = AgentConfig.state.activeId === profile.id;
    if (wasActive && AgentState.running) {
      setTestResult('Agent 正在运行，请先停止当前轮次再删除当前配置。', 'error');
      return;
    }
    AgentConfig.removeProfile(profile.id);
    AgentConfig.persist();
    if (wasActive) {
      var next = AgentConfig.activeProfile();
      var session = AgentSessions.current();
      if (session && session.messages.length === 0) {
        session.profileId = next.id;
        AgentSessions.persist();
      } else {
        AgentSessions.create({ profileId: next.id });
      }
      resetConnState();
      autoTestConnection(true);
    }
    closeOverlay(els.configOverlay);
    render();
    flashNotice('已删除配置「' + (profile.name || '未命名配置') + '」。');
  }

  /* ---------------------- 配置切换弹出菜单 ---------------------- */

  function renderProfileMenu() {
    var menu = els.profileMenu;
    menu.replaceChildren();
    AgentConfig.state.profiles.forEach(function (p) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'agent-profile-item' + (p.id === AgentConfig.state.activeId ? ' current' : '');
      var name = document.createElement('span');
      name.className = 'agent-profile-item-name';
      name.textContent = (p.name || (PROVIDER_PRESETS[p.provider] || {}).label || '未命名配置') + (p.id === AgentConfig.state.activeId ? ' · 当前' : '');
      var sub = document.createElement('span');
      sub.className = 'agent-profile-item-sub';
      sub.textContent = (PROVIDER_PRESETS[p.provider] || PROVIDER_PRESETS.custom).label + ' · ' + (p.model || '未设置模型') + (AgentConfig.isUsable(p) ? '' : ' · 待完善');
      item.append(name, sub);
      item.addEventListener('click', function () { switchActiveProfile(p.id); });
      menu.appendChild(item);
    });
    var divider = document.createElement('div');
    divider.className = 'agent-profile-menu-divider';
    menu.appendChild(divider);
    var manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'agent-profile-manage';
    manage.textContent = '管理模型配置…';
    manage.addEventListener('click', function () {
      closeProfileMenu();
      openConfigSheet(AgentConfig.state.activeId);
    });
    menu.appendChild(manage);
  }

  function toggleProfileMenu() {
    if (!els.profileMenu.hidden) { closeProfileMenu(); return; }
    renderProfileMenu();
    els.profileMenu.hidden = false;
    els.profileBtn.classList.add('open');
  }

  function closeProfileMenu() {
    if (!els.profileMenu) return;
    els.profileMenu.hidden = true;
    els.profileBtn.classList.remove('open');
  }

  function switchActiveProfile(id) {
    if (!id || id === AgentConfig.state.activeId) { closeProfileMenu(); return; }
    var target = AgentConfig.getProfile(id);
    if (!target) return;
    if (AgentState.running) {
      closeProfileMenu();
      flashNotice('Agent 正在运行，请先停止当前轮次再切换配置。');
      return;
    }
    var session = AgentSessions.current();
    var hasMessages = !!(session && session.messages.length > 0);
    if (hasMessages && !window.confirm('切换模型配置会新建一个 Agent 会话，是否继续？')) {
      closeProfileMenu();
      return;
    }
    AgentConfig.setActive(id);
    AgentConfig.persist();
    if (session && session.messages.length === 0) {
      session.profileId = id;
      AgentSessions.persist();
    } else {
      AgentSessions.create({ profileId: id });
    }
    closeProfileMenu();
    resetConnState();
    autoTestConnection(true);
    render();
    flashNotice('已切换到配置「' + (target.name || '未命名配置') + '」' + (hasMessages ? '，并新建会话。' : '。'));
  }

  /* ---------------------- 会话操作 ---------------------- */

  function createNewSession() {
    if (AgentState.running) { flashNotice('Agent 正在运行，请先停止当前轮次再新建会话。'); return; }
    AgentSessions.create({ profileId: AgentConfig.state.activeId });
    render();
    flashNotice('已新建 Agent 会话。');
    try { els.input.focus(); } catch (err) { /* ignore */ }
  }

  function switchSession(id) {
    if (AgentState.running) { flashNotice('Agent 运行时不能切换会话，请先停止。'); renderSessions(); return; }
    var session = AgentSessions.setActive(id);
    if (!session) return;
    var profile = AgentConfig.getProfile(session.profileId);
    if (profile && AgentConfig.state.activeId !== profile.id) {
      AgentConfig.setActive(profile.id);
      AgentConfig.persist();
      resetConnState();
      autoTestConnection(false);
    }
    render();
  }

  function clearCurrentSession() {
    if (AgentState.running) { flashNotice('Agent 正在运行，请先停止当前轮次再清空会话。'); return; }
    var session = AgentSessions.current();
    if (!session || !session.messages.length) { flashNotice('当前会话为空。'); return; }
    if (!window.confirm('清空当前会话的全部消息？此操作不可恢复。')) return;
    session.messages = [];
    session.title = '新会话';
    session.updatedAt = Date.now();
    AgentSessions.persist();
    render();
    flashNotice('已清空当前会话。');
  }

  /* ---------------------- 导出浮层 ---------------------- */

  function openExportSheet() {
    var session = AgentSessions.current();
    if (!session) return;
    els.exportText.value = JSON.stringify(AgentSessions.buildExport(session), null, 2);
    els.exportStatus.textContent = '';
    els.exportStatus.className = 'agent-test-result';
    showOverlay(els.exportOverlay, 'export');
  }

  function downloadExport() {
    try {
      var blob = new Blob([els.exportText.value], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'piil-agent-session-' + Date.now() + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      els.exportStatus.textContent = '已开始下载；若当前环境拦截下载，可点击“复制 JSON”。';
      els.exportStatus.className = 'agent-test-result is-ok';
    } catch (err) {
      els.exportStatus.textContent = '下载失败：' + (err && err.message ? err.message : err);
      els.exportStatus.className = 'agent-test-result is-error';
    }
  }

  /* ---------------------- 模式切换 ---------------------- */

  function setAgentMode(active) {
    var isActive = !!active;
    if (!els.panel) return;
    document.body.classList.toggle('agent-active', isActive);
    els.toggle.classList.toggle('active', isActive);
    els.toggle.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    els.toggle.textContent = isActive ? '对话模式' : 'Agent 模式';
    els.toggle.title = isActive ? '返回对话模式' : '切换到 Agent 模式';
    els.panel.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    if (isActive) {
      render();
      autoTestConnection(false);
      var p = AgentConfig.activeProfile();
      var onboarded = false;
      try { onboarded = localStorage.getItem(STORAGE.onboarded) === '1'; } catch (err) { onboarded = false; }
      if (!onboarded) {
        try { localStorage.setItem(STORAGE.onboarded, '1'); } catch (err) { /* ignore */ }
        if (!AgentConfig.isUsable(p)) openConfigSheet(p ? p.id : null);
      }
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
        try { els.input.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    } else {
      closeOverlay(els.configOverlay);
      closeOverlay(els.exportOverlay);
      closeProfileMenu();
      var chatInput = document.getElementById('messageInput');
      if (chatInput && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
        try { chatInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }
  }

  /* ---------------------- 事件绑定 ---------------------- */

  function bindAgentUIEvents() {
    els.toggle.addEventListener('click', function () {
      setAgentMode(!document.body.classList.contains('agent-active'));
    });

    els.configBtn.addEventListener('click', function () { openConfigSheet(AgentConfig.state.activeId); });
    els.newBtn.addEventListener('click', createNewSession);
    els.exportBtn.addEventListener('click', openExportSheet);
    els.clearBtn.addEventListener('click', clearCurrentSession);
    els.sessionSelect.addEventListener('change', function () { switchSession(els.sessionSelect.value); });

    els.profileBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleProfileMenu();
    });
    els.profileMenu.addEventListener('click', function (event) { event.stopPropagation(); });

    document.addEventListener('click', function () {
      if (els.profileMenu && !els.profileMenu.hidden) closeProfileMenu();
    });

    els.input.addEventListener('input', function () {
      autoResizeAgentInput();
      updateComposer();
    });
    els.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (AgentState.running) enqueueFromInput();
        else submitAgentInput();
      }
    });
    els.sendBtn.addEventListener('click', function () {
      if (AgentState.running) stopAgentTurn();
      else submitAgentInput();
    });
    els.queueBtn.addEventListener('click', enqueueFromInput);
    els.queueList.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('button[data-action]') : null;
      if (!target) return;
      var id = target.dataset.id;
      if (target.dataset.action === 'now') sendQueuedNow(id);
      else if (target.dataset.action === 'recall') recallQueued(id);
    });

    // 配置浮层
    els.agentConfigClose.addEventListener('click', function () { closeOverlay(els.configOverlay); });
    els.configOverlay.addEventListener('click', function (event) {
      if (event.target === els.configOverlay) closeOverlay(els.configOverlay);
    });
    els.cfgProvider.addEventListener('change', handleProviderChange);
    els.cfgKeyToggle.addEventListener('click', function () {
      var show = els.cfgKey.type === 'password';
      els.cfgKey.type = show ? 'text' : 'password';
      els.cfgKeyToggle.textContent = show ? '隐藏' : '显示';
    });
    els.cfgFetchModels.addEventListener('click', function () { fetchModelsFromForm(); });
    els.cfgModelSelect.addEventListener('change', function () {
      if (els.cfgModelSelect.value) els.cfgModel.value = els.cfgModelSelect.value;
    });
    els.cfgTestBtn.addEventListener('click', function () { testConnectionFromForm(); });
    els.cfgSaveOnlyBtn.addEventListener('click', function () { saveConfigForm(false); });
    els.cfgSaveUseBtn.addEventListener('click', function () { saveConfigForm(true); });
    els.cfgDeleteBtn.addEventListener('click', deleteConfigProfile);
    els.toolSearchProvider.addEventListener('change', syncSearchTemplateState);

    // 导出浮层
    els.agentExportClose.addEventListener('click', function () { closeOverlay(els.exportOverlay); });
    els.exportOverlay.addEventListener('click', function (event) {
      if (event.target === els.exportOverlay) closeOverlay(els.exportOverlay);
    });
    els.agentExportCopy.addEventListener('click', function () {
      copyText(els.exportText.value).then(function (ok) {
        els.exportStatus.textContent = ok ? '已复制到剪贴板。' : '复制失败，请手动选择文本复制。';
        els.exportStatus.className = 'agent-test-result' + (ok ? ' is-ok' : ' is-error');
      });
    });
    els.agentExportDownload.addEventListener('click', downloadExport);

    // 返回键 / 浏览器后退：先关闭打开的浮层（Android WebView 的返回键会触发 history.back）
    window.addEventListener('popstate', function () {
      hideOverlay(els.configOverlay);
      hideOverlay(els.exportOverlay);
      closeProfileMenu();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (els.configOverlay && !els.configOverlay.hidden) { closeOverlay(els.configOverlay); return; }
      if (els.exportOverlay && !els.exportOverlay.hidden) { closeOverlay(els.exportOverlay); return; }
      if (els.profileMenu && !els.profileMenu.hidden) closeProfileMenu();
    });
  }

  function submitAgentInput() {
    if (AgentState.running) return;
    var input = els.input;
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    autoResizeAgentInput();
    updateComposer();
    var started = startUserTurn(text);
    if (!started) {
      input.value = text;
      autoResizeAgentInput();
      updateComposer();
    }
  }

  function enqueueFromInput() {
    if (!AgentState.running) { submitAgentInput(); return; }
    var input = els.input;
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    autoResizeAgentInput();
    enqueueMessage(text);
    flashNotice('已加入待发送队列，本轮结束后会自动发送。');
  }

  /* ====================================================================== */
  /* 10. 初始化与对外 API                                                   */
  /* ====================================================================== */

  /** Agent 模式仅在桌面 / Android 客户端启用（网页端只有对话模式） */
  function isClientEnvironment() {
    if (window.__piilInClient === true) return true;
    if (window.piilDesktop && window.piilDesktop.isDesktopClient) return true;
    if (typeof window.PiilNative !== 'undefined' && window.PiilNative !== null) return true;
    return false;
  }

  function initAgentMode() {
    if (!isClientEnvironment()) return;
    if (!mountAgentUI()) {
      console.warn('[PiilAgent] 未找到 #agentToggle，Agent 模式未初始化');
      return;
    }
    AgentConfig.load();
    AgentApprovals.load();
    // 兜底：load 后确保 activeId 有效
    if (!AgentConfig.getProfile(AgentConfig.state.activeId)) {
      AgentConfig.state.activeId = AgentConfig.state.profiles[0].id;
    }
    AgentSessions.load();
    bindAgentUIEvents();
    resetConnState();
    render();
  }

  // 供配置浮层“新建配置”使用的草稿工厂
  AgentConfig.createProfileDraft = function () {
    return {
      id: this.newId(),
      name: '新配置',
      provider: 'piil',
      baseUrl: PROVIDER_PRESETS.piil.baseUrl,
      apiKey: '',
      model: '',
      useOpenAICompat: true
    };
  };

  window.PiilAgent = {
    version: '1.0.0',
    storageKeys: STORAGE,
    providerPresets: PROVIDER_PRESETS,
    searchProviders: SEARCH_PROVIDERS,
    config: AgentConfig,
    sessions: AgentSessions,
    tools: AgentTools,
    adapters: AgentAdapters,
    approvals: AgentApprovals,
    memory: AgentMemory,
    engine: {
      state: AgentState,
      startUserTurn: startUserTurn,
      stop: stopAgentTurn,
      retryLastError: retryLastError,
      flushQueue: flushQueue,
      enqueue: enqueueMessage
    },
    ui: {
      render: render,
      setMode: setAgentMode,
      openConfigSheet: openConfigSheet,
      openExportSheet: openExportSheet,
      requestApproval: requestApproval,
      resolveApproval: resolveApproval,
      flash: flashNotice
    },
    math: { evaluate: evaluateMathExpression }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAgentMode);
  else initAgentMode();
})();
