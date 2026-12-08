(() => {
  "use strict";

  const API_BASE = "https://homepage-api.shiratama-kotone.workers.dev/api";
  const list = document.getElementById("opinion-list");
  const count = document.getElementById("opinion-count");
  const status = document.getElementById("opinion-status");
  const form = document.getElementById("opinion-form");
  const nameInput = document.getElementById("opinion-name");
  const contentInput = document.getElementById("opinion-content");
  const submitButton = document.getElementById("opinion-submit");
  const refreshButton = document.getElementById("opinion-refresh");
  const liveStatus = document.getElementById("opinion-connection-status");

  const savedName = localStorage.getItem("site-opinion-name");
  nameInput.value = savedName || "匿名";

  const dateFormatter = new Intl.DateTimeFormat("ja-JP", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit"
  });

  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "日時不明" : dateFormatter.format(date);
  }

  function addMeta(parent, name, date) {
    const meta = make("div", "opinion-meta");
    meta.append(make("span", "opinion-name", name));
    meta.append(make("time", "", formatDate(date)));
    parent.append(meta);
  }

  async function api(path, options = {}) {
    const response = await fetch(API_BASE + path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "通信に失敗したよ。");
    return data;
  }

  function createReplyForm(opinionId, container) {
    const replyForm = make("form", "opinion-reply-form");
    const nameLabel = make("label", "", "名前");
    const replyName = make("input");
    replyName.maxLength = 24;
    replyName.required = true;
    replyName.autocomplete = "nickname";
    replyName.value = nameInput.value.trim() || "匿名";
    const contentLabel = make("label", "", "返信");
    const replyContent = make("textarea");
    replyContent.maxLength = 1200;
    replyContent.required = true;
    replyContent.placeholder = "返信を書く";
    const send = make("button", "", "返信する");
    send.type = "submit";
    const message = make("p", "opinion-status");
    message.setAttribute("role", "status");
    nameLabel.append(replyName);
    contentLabel.append(replyContent);
    replyForm.append(nameLabel, contentLabel, send, message);
    replyForm.addEventListener("submit", async event => {
      event.preventDefault();
      const name = replyName.value.trim();
      const content = replyContent.value.trim();
      if (!name || !content) return;
      send.disabled = true;
      message.textContent = "送信中...";
      try {
        await api(`/opinions/${opinionId}/replies`, {
          method: "POST",
          body: JSON.stringify({ name, content })
        });
        localStorage.setItem("site-opinion-name", name);
        nameInput.value = name;
        replyContent.value = "";
        message.textContent = "返信できたよ。";
        await loadOpinions();
        container.hidden = true;
      } catch (error) {
        message.textContent = error.message || "返信できなかったよ。";
      } finally {
        send.disabled = false;
      }
    });
    return replyForm;
  }

  function renderOpinion(opinion, replies) {
    const article = make("article", "opinion-item");
    addMeta(article, opinion.name, opinion.created_at);
    article.append(make("p", "opinion-content", opinion.content));

    const actions = make("div", "opinion-actions");
    const replyButton = make("button", "", "返信する");
    replyButton.type = "button";
    const replyFormWrap = make("div");
    replyFormWrap.hidden = true;
    replyButton.addEventListener("click", () => {
      replyFormWrap.hidden = !replyFormWrap.hidden;
      if (!replyFormWrap.hidden) replyFormWrap.querySelector("textarea")?.focus();
    });
    actions.append(replyButton);
    article.append(actions);

    if (replies.length) {
      const replyList = make("div", "opinion-replies");
      for (const reply of replies) {
        const item = make("div", "opinion-reply");
        addMeta(item, reply.name, reply.created_at);
        item.append(make("p", "opinion-content", reply.content));
        replyList.append(item);
      }
      article.append(replyList);
    }

    replyFormWrap.append(createReplyForm(opinion.id, replyFormWrap));
    article.append(replyFormWrap);
    return article;
  }

  let loading = false;
  async function loadOpinions() {
    if (loading) return;
    loading = true;
    if (refreshButton) refreshButton.disabled = true;
    try {
      const { opinions, replies } = await api("/opinions");
      if (!opinions.length) {
        list.replaceChildren(make("div", "opinion-empty", "まだ投稿はないよ。最初の意見を書いてみてね。"));
        count.textContent = "投稿 0件";
        return;
      }

      const grouped = new Map();
      for (const reply of replies || []) {
        if (!grouped.has(reply.opinion_id)) grouped.set(reply.opinion_id, []);
        grouped.get(reply.opinion_id).push(reply);
      }

      const fragment = document.createDocumentFragment();
      for (const opinion of opinions) {
        fragment.append(renderOpinion(opinion, grouped.get(opinion.id) || []));
      }
      list.replaceChildren(fragment);
      count.textContent = `新しい順・最大60件（表示中 ${opinions.length}件）`;
    } catch (error) {
      if (!list.querySelector(".opinion-item")) {
        list.replaceChildren(make("div", "opinion-empty", "投稿を読み込めなかったよ。時間をおいて再読み込みしてね。"));
      }
      count.textContent = "読み込みに失敗しました";
    } finally {
      loading = false;
      if (refreshButton) refreshButton.disabled = false;
    }
  }

  let socket = null;
  let reconnectTimer = null;
  let fallbackTimer = null;
  let reconnectDelay = 2000;

  function startFallbackPolling() {
    if (fallbackTimer || document.visibilityState !== "visible") return;
    fallbackTimer = window.setInterval(loadOpinions, 60000);
  }

  function stopFallbackPolling() {
    if (fallbackTimer) window.clearInterval(fallbackTimer);
    fallbackTimer = null;
  }

  function scheduleReconnect() {
    if (reconnectTimer || document.visibilityState !== "visible") return;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connectLive();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 60000);
  }

  function connectLive() {
    if (document.visibilityState !== "visible" || socket) return;
    const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProtocol}//homepage-api.shiratama-kotone.workers.dev/api/live`;
    const current = new WebSocket(wsUrl);
    socket = current;

    current.addEventListener("open", () => {
      reconnectDelay = 2000;
      stopFallbackPolling();
      liveStatus.hidden = true;
      liveStatus.style.setProperty("display", "none", "important");
      loadOpinions();
    });

    current.addEventListener("message", event => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === "refresh") loadOpinions();
      } catch {}
    });

    current.addEventListener("close", () => {
      if (socket === current) socket = null;
      liveStatus.textContent = "再接続中（自動更新あり）";
      liveStatus.hidden = false;
      liveStatus.style.removeProperty("display");
      startFallbackPolling();
      scheduleReconnect();
    });

    current.addEventListener("error", () => current.close());
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
      stopFallbackPolling();
      if (socket) {
        const current = socket;
        socket = null;
        current.close(1000, "Page hidden");
      }
    } else {
      loadOpinions();
      connectLive();
    }
  });

  if (refreshButton) refreshButton.addEventListener("click", loadOpinions);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const content = contentInput.value.trim();
    if (!name || !content) {
      status.textContent = "名前とコメントを入力してね。";
      return;
    }
    submitButton.disabled = true;
    status.textContent = "投稿中...";
    try {
      await api("/opinions", {
        method: "POST",
        body: JSON.stringify({ name, content })
      });
      localStorage.setItem("site-opinion-name", name);
      contentInput.value = "";
      status.textContent = "投稿できたよ。";
      await loadOpinions();
    } catch (error) {
      status.textContent = error.message || "投稿できなかったよ。少し待ってからもう一度試してね。";
    } finally {
      submitButton.disabled = false;
    }
  });

  loadOpinions();
  connectLive();
})();
