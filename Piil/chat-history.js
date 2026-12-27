/* ============================================================================
   Piil 历史对话（独立文件，纯前端 localStorage 持久化，不改动对话模式请求逻辑）
   - 记录对话模式的用户 / 助手消息，按「今天 / 昨天 / 7 天内 / 30 天内 / 更早」分组
   - 标题自动取首条用户消息；支持重命名、单条删除、清空全部、新建与切换会话
   - 切换会话时先停止进行中的生成，不在历史中留下半截回复
   ============================================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'piil-chat-history-v1';
  var MAX_SESSIONS = 80;
  var MAX_MSG_CHARS = 20000;
  var GROUP_ORDER = ['今天', '昨天', '7 天内', '30 天内', '更早'];

  var state = { activeId: '', sessions: [] };
  var suppressStopRecord = false;
  var deleteArmedId = '';
  var deleteArmTimer = null;
  var clearArmed = false;
  var clearArmTimer = null;
  var els = {};

  function uid() {
    return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function safeGet() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function safeSet(value) {
    try { localStorage.setItem(STORAGE_KEY, value); return true; } catch (e) { return false; }
  }

  function load() {
    var raw = safeGet();
    if (!raw) return;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.sessions)) {
        state.sessions = parsed.sessions.filter(function (s) {
          return s && typeof s.id === 'string' && Array.isArray(s.messages);
        });
        state.activeId = typeof parsed.activeId === 'string' ? parsed.activeId : '';
      }
    } catch (e) { /* 数据损坏时忽略，不阻塞聊天 */ }
  }

  function save() {
    // 超出配额时逐步丢弃最旧会话再试
    for (var attempt = 0; attempt < 6; attempt++) {
      if (safeSet(JSON.stringify(state))) return;
      if (state.sessions.length <= 1) break;
      state.sessions.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      state.sessions.pop();
      if (state.activeId && !getSession(state.activeId)) state.activeId = state.sessions[0] ? state.sessions[0].id : '';
    }
  }

  function getSession(id) {
    for (var i = 0; i < state.sessions.length; i++) {
      if (state.sessions[i].id === id) return state.sessions[i];
    }
    return null;
  }

  function current() {
    return getSession(state.activeId) || null;
  }

  function makeTitle(text) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '新对话';
    return clean.length > 32 ? clean.slice(0, 32) + '…' : clean;
  }

  function ensureSession() {
    var session = current();
    if (session) return session;
    var now = Date.now();
    session = { id: uid(), title: '新对话', createdAt: now, updatedAt: now, messages: [] };
    state.sessions.unshift(session);
    state.activeId = session.id;
    return session;
  }

  function groupOf(ts) {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var day = 86400000;
    if (ts >= today) return '今天';
    if (ts >= today - day) return '昨天';
    if (ts >= today - 7 * day) return '7 天内';
    if (ts >= today - 30 * day) return '30 天内';
    return '更早';
  }

  function record(role, content, meta) {
    var text = String(content == null ? '' : content).trim();
    if (!text) return;
    var session = ensureSession();
    if (role === 'user' && !session.messages.length && (!session.title || session.title === '新对话')) {
      session.title = makeTitle(text);
    }
    session.messages.push({
      role: role === 'user' ? 'user' : 'assistant',
      content: text.slice(0, MAX_MSG_CHARS),
      meta: role === 'user' ? 'ok' : (meta || 'ok'),
      ts: Date.now()
    });
    session.updatedAt = Date.now();
    state.sessions.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (state.sessions.length > MAX_SESSIONS) state.sessions.length = MAX_SESSIONS;
    save();
    renderList();
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function renderMessages(session) {
    var chat = document.getElementById('chatContainer');
    var hint = document.getElementById('emptyHint');
    if (!chat) return;
    var fmt = window.PiilChatFormat || { escapeHtml: escapeHtml, formatAssistantHtml: function (s) { return '<p>' + escapeHtml(s) + '</p>'; } };
    // 仅移除消息节点，保留 #emptyHint 元素（它是 chatContainer 的子节点，不能随 innerHTML 一起清空）
    var oldRows = chat.querySelectorAll('.message');
    for (var k = 0; k < oldRows.length; k++) {
      if (oldRows[k].parentNode) oldRows[k].parentNode.removeChild(oldRows[k]);
    }
    if (!session || !session.messages.length) {
      if (hint) hint.style.display = '';
      return;
    }
    if (hint) hint.style.display = 'none';
    for (var i = 0; i < session.messages.length; i++) {
      var msg = session.messages[i];
      var row = document.createElement('div');
      row.className = 'message ' + (msg.role === 'user' ? 'user' : 'assistant');
      if (msg.role === 'assistant' && msg.meta === 'error') row.classList.add('error');
      if (msg.role === 'assistant' && msg.meta === 'stopped') row.classList.add('stopped');
      var bubble = document.createElement('div');
      bubble.className = 'bubble';
      if (msg.role === 'user') {
        bubble.innerHTML = fmt.escapeHtml(msg.content);
      } else if (msg.meta === 'error') {
        bubble.innerHTML =
          '<svg class="error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>' +
          '<span>' + fmt.escapeHtml(msg.content) + '</span>';
      } else if (msg.meta === 'stopped') {
        bubble.textContent = msg.content;
      } else {
        bubble.innerHTML = fmt.formatAssistantHtml(msg.content);
      }
      row.appendChild(bubble);
      chat.appendChild(row);
    }
    chat.scrollTop = chat.scrollHeight;
  }

  function leaveAgentMode() {
    try {
      if (document.body.classList.contains('agent-active')) {
        var toggle = document.getElementById('agentToggle');
        if (toggle) toggle.click();
      }
    } catch (e) { /* ignore */ }
  }

  function stopCurrentGeneration() {
    if (typeof window.PiilChatIsGenerating === 'function' && window.PiilChatIsGenerating()) {
      suppressStopRecord = true;
      try {
        var btn = document.getElementById('sendBtn');
        if (btn) btn.click();
      } finally {
        suppressStopRecord = false;
      }
    }
  }

  function renderList() {
    var list = els.list;
    if (!list) return;
    list.innerHTML = '';
    var sorted = state.sessions.slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (!sorted.length) {
      var empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = '暂无历史对话';
      list.appendChild(empty);
      return;
    }
    var groups = {};
    for (var i = 0; i < sorted.length; i++) {
      var item = sorted[i];
      var group = groupOf(item.updatedAt || item.createdAt || 0);
      if (!groups[group]) groups[group] = [];
      groups[group].push(item);
    }
    for (var g = 0; g < GROUP_ORDER.length; g++) {
      var name = GROUP_ORDER[g];
      if (!groups[name] || !groups[name].length) continue;
      var section = document.createElement('div');
      section.className = 'history-group';
      var heading = document.createElement('div');
      heading.className = 'history-group-title';
      heading.textContent = name;
      section.appendChild(heading);
      for (var j = 0; j < groups[name].length; j++) {
        section.appendChild(buildItem(groups[name][j]));
      }
      list.appendChild(section);
    }
  }

  function buildItem(session) {
    var row = document.createElement('div');
    row.className = 'history-item' + (session.id === state.activeId ? ' active' : '');
    row.dataset.id = session.id;
    row.setAttribute('role', 'button');
    row.setAttribute('tabindex', '0');

    var title = document.createElement('span');
    title.className = 'history-item-title';
    title.textContent = session.title || '新对话';
    title.title = session.title || '新对话';
    row.appendChild(title);

    var actions = document.createElement('div');
    actions.className = 'history-item-actions';

    var editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'history-item-action';
    editBtn.title = '重命名';
    editBtn.textContent = '✎';
    editBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      startRename(row, session);
    });
    actions.appendChild(editBtn);

    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'history-item-action' + (deleteArmedId === session.id ? ' confirm-delete' : '');
    delBtn.title = '删除';
    delBtn.textContent = deleteArmedId === session.id ? '确认' : '×';
    delBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (deleteArmedId === session.id) {
        clearTimeout(deleteArmTimer);
        deleteArmedId = '';
        deleteSession(session.id);
      } else {
        deleteArmedId = session.id;
        renderList();
        clearTimeout(deleteArmTimer);
        deleteArmTimer = setTimeout(function () { deleteArmedId = ''; renderList(); }, 4000);
      }
    });
    actions.appendChild(delBtn);
    row.appendChild(actions);

    row.addEventListener('click', function () { switchSession(session.id); });
    row.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchSession(session.id); }
    });
    return row;
  }

  function startRename(row, session) {
    var titleEl = row.querySelector('.history-item-title');
    if (!titleEl) return;
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'history-item-edit';
    input.value = session.title || '新对话';
    input.maxLength = 48;
    titleEl.parentNode.replaceChild(input, titleEl);
    input.focus();
    input.select();
    var finished = false;
    function commit(ok) {
      if (finished) return;
      finished = true;
      var val = input.value.trim();
      if (ok && val) {
        session.title = val.slice(0, 48);
        session.updatedAt = Date.now();
        save();
      }
      renderList();
    }
    input.addEventListener('click', function (e) { e.stopPropagation(); });
    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    });
    input.addEventListener('blur', function () { commit(true); });
  }

  function deleteSession(id) {
    state.sessions = state.sessions.filter(function (s) { return s.id !== id; });
    if (state.activeId === id) {
      state.activeId = state.sessions.length ? state.sessions[0].id : '';
      renderMessages(current());
    }
    save();
    renderList();
  }

  function switchSession(id) {
    if (id === state.activeId) { close(); return; }
    stopCurrentGeneration();
    leaveAgentMode();
    state.activeId = id;
    save();
    renderMessages(current());
    renderList();
    close();
  }

  function newSession() {
    stopCurrentGeneration();
    leaveAgentMode();
    var cur = current();
    if (cur && !cur.messages.length) { close(); return; }
    var now = Date.now();
    var session = { id: uid(), title: '新对话', createdAt: now, updatedAt: now, messages: [] };
    state.sessions.unshift(session);
    state.activeId = session.id;
    if (state.sessions.length > MAX_SESSIONS) state.sessions.length = MAX_SESSIONS;
    save();
    renderMessages(session);
    renderList();
    close();
    try { var input = document.getElementById('messageInput'); if (input) input.focus(); } catch (e) {}
  }

  function clearAll() {
    if (!clearArmed) {
      clearArmed = true;
      if (els.clearBtn) els.clearBtn.textContent = '再次点击确认清空';
      clearTimeout(clearArmTimer);
      clearArmTimer = setTimeout(function () {
        clearArmed = false;
        if (els.clearBtn) els.clearBtn.textContent = '清空全部对话';
      }, 4000);
      return;
    }
    clearTimeout(clearArmTimer);
    clearArmed = false;
    if (els.clearBtn) els.clearBtn.textContent = '清空全部对话';
    stopCurrentGeneration();
    leaveAgentMode();
    state.sessions = [];
    state.activeId = '';
    save();
    renderMessages(null);
    renderList();
    close();
  }

  function open() {
    if (!els.drawer) return;
    renderList();
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
    if (els.backdrop) els.backdrop.hidden = false;
  }

  function close() {
    if (!els.drawer) return;
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('aria-hidden', 'true');
    if (els.backdrop) els.backdrop.hidden = true;
    deleteArmedId = '';
  }

  function init() {
    els.drawer = document.getElementById('historyDrawer');
    els.backdrop = document.getElementById('historyBackdrop');
    els.list = document.getElementById('historyList');
    els.clearBtn = document.getElementById('historyClearBtn');
    var toggle = document.getElementById('historyToggle');
    var closeBtn = document.getElementById('historyCloseBtn');
    var newBtn = document.getElementById('historyNewBtn');
    if (!els.drawer || !toggle) return;

    toggle.addEventListener('click', function () {
      if (els.drawer.classList.contains('open')) close(); else open();
    });
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (els.backdrop) els.backdrop.addEventListener('click', close);
    if (newBtn) newBtn.addEventListener('click', newSession);
    if (els.clearBtn) els.clearBtn.addEventListener('click', clearAll);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.drawer.classList.contains('open')) close();
    });

    load();
    state.sessions.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (!getSession(state.activeId)) state.activeId = state.sessions.length ? state.sessions[0].id : '';
    if (state.activeId) renderMessages(current());
    renderList();
  }

  window.PiilChatHistory = {
    open: open,
    close: close,
    recordUser: function (text) { if (!suppressStopRecord) record('user', text, 'ok'); },
    recordAssistant: function (text, meta) { if (!suppressStopRecord) record('assistant', text, meta); },
    newSession: newSession,
    switchSession: switchSession,
    deleteSession: deleteSession,
    clearAll: clearAll,
    render: renderList
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
