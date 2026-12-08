(() => {
  "use strict";

  const SUPABASE_URL = "https://tehhdaavqmoxkimxwxci.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Ec9GDxbf_anwGrliihbn2A_8nUylfy6";
  const { createClient } = window.supabase || {};
  const list = document.getElementById("opinion-list");
  const count = document.getElementById("opinion-count");
  const status = document.getElementById("opinion-status");
  const form = document.getElementById("opinion-form");
  const nameInput = document.getElementById("opinion-name");
  const contentInput = document.getElementById("opinion-content");
  const submitButton = document.getElementById("opinion-submit");

  if (!createClient) {
    list.textContent = "投稿機能を読み込めなかったよ。ページを再読み込みしてね。";
    return;
  }

  const client = createClient(SUPABASE_URL, SUPABASE_KEY);
  const savedName = localStorage.getItem("site-opinion-name");
  if (savedName) nameInput.value = savedName;
  else nameInput.value = "匿名";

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
      const { error } = await client.from("site_opinion_replies").insert({
        opinion_id: opinionId, name, content
      });
      send.disabled = false;
      if (error) {
        message.textContent = "返信できなかったよ。少し待ってからもう一度試してね。";
        return;
      }
      localStorage.setItem("site-opinion-name", name);
      nameInput.value = name;
      replyContent.value = "";
      message.textContent = "返信したよ。";
      await loadOpinions();
      container.hidden = true;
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

  async function loadOpinions() {
    const { data: opinions, error } = await client
      .from("site_opinions")
      .select("id,name,content,created_at")
      .order("created_at", { ascending: false })
      .limit(60);

    if (error) {
      list.textContent = "投稿を読み込めなかったよ。時間をおいて再読み込みしてね。";
      count.textContent = "";
      return;
    }

    if (!opinions.length) {
      list.replaceChildren(make("div", "opinion-empty", "まだ投稿はないよ。最初の意見を書いてみてね。"));
      count.textContent = "投稿 0件";
      return;
    }

    const ids = opinions.map(item => item.id);
    const { data: replies, error: replyError } = await client
      .from("site_opinion_replies")
      .select("id,opinion_id,name,content,created_at")
      .in("opinion_id", ids)
      .order("created_at", { ascending: true });

    if (replyError) {
      list.textContent = "返信を読み込めなかったよ。時間をおいて再読み込みしてね。";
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
  }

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
    const { error } = await client.from("site_opinions").insert({ name, content });
    submitButton.disabled = false;
    if (error) {
      status.textContent = "投稿できなかったよ。少し待ってからもう一度試してね。";
      return;
    }
    localStorage.setItem("site-opinion-name", name);
    contentInput.value = "";
    status.textContent = "投稿できたよ。";
    await loadOpinions();
  });

  client.channel("site-opinions-live")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "site_opinions" }, loadOpinions)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "site_opinion_replies" }, loadOpinions)
    .subscribe();

  loadOpinions();
})();
