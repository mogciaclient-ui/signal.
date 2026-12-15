"use client";
import {confirmAction} from "./confirm-action";
import PostThumbnail from "./post-thumbnail";
import type {Post} from "../lib/model";
import {SidebarIcon} from "../components/SidebarIcon";
import { SignalLoader } from "../components/SignalLoader";
import { useState,useEffect } from "react";
import type { CommentPost, Comment } from "../lib/instagram-engagement";
async function request(path: string, body: unknown) {
  const r = await fetch(`/api/instagram/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "読み込めませんでした。");
  return data;
}
function Reply({
  comment,
  onSent,
  post,
  accountId,
  canReply,
  demo,
}: {
  comment: Comment;
  onSent:()=>void;
  post: CommentPost;
  accountId: string;
  canReply: boolean;
  demo: boolean;
}) {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState(""),
    [sent, setSent] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [expanded, setExpanded] = useState(false),
    [replies, setReplies] = useState(comment.replies || []),
    [cursor, setCursor] = useState<string>(),
    [hasMore, setHasMore] = useState(!!comment.repliesHasMore);
  async function loadReplies() {
    setBusy(true);
    setResult("");
    try {
      const r = await request("thread", {
        accountId,
        postId: post.id,
        proof: post.proof,
        commentId: comment.id,
        cursor,
      });
      setReplies(
        (old) =>
          [
            ...new Map([...old, ...r.comments].map((c) => [c.id, c])).values(),
          ] as Comment[],
      );
      setCursor(r.pagination?.cursor);
      setHasMore(!!r.pagination?.hasMore);
      setExpanded(true);
    } catch (e) {
      setResult((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (
      !message.trim() ||
      !(await confirmAction(
        `@${comment.from?.username || comment.from?.name || "コメント投稿者"}に次の内容で公開返信します。\n\n${message.trim()}`,))
    )
      return;
    setBusy(true);
    setResult("");
    try {
      await request("reply", {
        accountId,
        postId: post.id,
        proof: post.proof,
        commentId: comment.id,
        message,
        requestId: crypto.randomUUID(),
      });
      setSent(true);onSent();
      setResult("返信を送信しました。");
    } catch (e) {
      setUncertain(true);
      setResult((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="comment-card">
      <b>
        {comment.from?.username || comment.from?.name || "Instagramユーザー"}
      </b>
      <p className="comment-message">{comment.message}</p>
      {comment.createdTime && (
        <small>
          {new Date(comment.createdTime).toLocaleString("ja-JP", {
            timeZone: "Asia/Tokyo",
          })}
        </small>
      )}
      {replies.length > 0 && (
        <div className="comment-replies">
          {replies.map((r) => (
            <div key={r.id}>
              <b>{r.from?.username || r.from?.name || "返信"}</b>
              <p className="comment-message">{r.message}</p>
            </div>
          ))}
        </div>
      )}
      {(hasMore || (!expanded && comment.repliesHasMore)) && (
        <button className="button" disabled={busy} onClick={loadReplies}>
          返信をさらに読む
        </button>
      )}
      {canReply && comment.canReply && !sent && (
        <div className="comment-reply-form">
          <label>
            公開返信
            <textarea
              value={message}
              disabled={busy || uncertain || demo}
              maxLength={2200}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            disabled={busy || uncertain || demo || !message.trim()}
            onClick={send}
          >
            {demo
              ? "サンプル環境では送信しません"
              : busy
                ? <SignalLoader size="inline" />
                : "内容を確認して返信"}
          </button>
        </div>
      )}
      {result && <p role="status">{result}</p>}
    </article>
  );
}
export default function InstagramComments({
  accountId,
  localPosts=[],
  canReply,
  demo,
}: {
  accountId: string;
  localPosts?:Post[];
  canReply: boolean;
  demo: boolean;
}) {
  const [posts, setPosts] = useState<CommentPost[]>([]),
    [selected, setSelected] = useState<CommentPost>(),
    [comments, setComments] = useState<Comment[]>([]),
    [cursor, setCursor] = useState<string>(),
    [threadCursor, setThreadCursor] = useState<string>(),
    [hasMore, setHasMore] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loaded, setLoaded] = useState(false),
    [onlyComments, setOnlyComments] = useState(true),
    [search, setSearch] = useState("");
  const [capturedAt,setCapturedAt]=useState("");
  useEffect(()=>{let active=true;request("comments",{accountId,cached:true}).then(r=>{if(active){setPosts(r.posts||[]);setCursor(r.nextCursor);setLoaded(true);setCapturedAt(r.capturedAt||"")}if(r.cached&&Date.now()-Date.parse(r.capturedAt)>300000)request("comments",{accountId}).then(fresh=>{if(active){setPosts(fresh.posts||[]);setCursor(fresh.nextCursor);setCapturedAt(fresh.capturedAt||"")}}).catch(()=>{});}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[accountId]);
  const visiblePosts = posts.filter(post => (!onlyComments || post.commentCount > 0) && post.content.toLowerCase().includes(search.toLowerCase()));
  async function load(more = false) {
    setBusy(true);
    setError("");
    try {
      const r = await request("comments", {
        accountId,
        cursor: more ? cursor : undefined,
      });
      setPosts((old) =>
        more
          ? ([
              ...new Map([...old, ...r.posts].map((p) => [p.id, p])).values(),
            ] as CommentPost[])
          : r.posts,
      );
      setCursor(r.nextCursor);setCapturedAt(r.capturedAt||new Date().toISOString());
      if (!more) { setSelected(undefined); setComments([]); setThreadCursor(undefined); setHasMore(false); }
      setLoaded(true);
      if (r.partial)
        setError(
          "一部のデータを取得できませんでした。Zernioの接続権限を確認してください。",
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function thread(post: CommentPost, more = false) {
    setBusy(true);
    setError("");
    if (!more) {
      setSelected(undefined);
      setComments([]);
    }
    try {
      const r = await request("thread", {
        accountId,
        postId: post.id,
        proof: post.proof,
        cursor: more ? threadCursor : undefined,
      });
      if(r.unreplied)setPosts(old=>old.map(p=>p.id===post.id?{...p,unreplied:r.unreplied}:p));
      setSelected(post);
      setComments((old) =>
        more
          ? ([
              ...new Map(
                [...old, ...r.comments].map((c) => [c.id, c]),
              ).values(),
            ] as Comment[])
          : r.comments,
      );
      setThreadCursor(r.pagination?.cursor);
      setHasMore(!!r.pagination?.hasMore);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel inbox-panel">
      <div className="section-title">
        <h2>コメントの管理</h2>
        <button className="button primary" onClick={() => void load()} disabled={busy}>
          {busy ? <SignalLoader size="inline" /> : loaded ? "更新する" : "コメントを取得"}
        </button>
      </div>
      <p className="note">
        {capturedAt?`最終取得：${new Date(capturedAt).toLocaleString("ja-JP")} · `:""}未返信数は投稿を開いて返信状況を取得すると表示します。取得範囲が不足する場合は未確認と表示します。SNSから取得できる直近の投稿を表示します。Studioの取得範囲とは異なる場合があります。新しいコメントの反映には最大10分かかる場合があります。
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      <div className="engagement-grid">
        <div className="inbox-posts">
          <div className="inbox-list-tools">
            <div className="inbox-filters" aria-label="投稿の絞り込み">
              <button type="button" aria-pressed={onlyComments} onClick={() => setOnlyComments(true)}>コメントあり <span>{posts.filter(p => p.commentCount > 0).length}</span></button>
              <button type="button" aria-pressed={!onlyComments} onClick={() => setOnlyComments(false)}>すべて <span>{posts.length}</span></button>
            </div>
            <input type="search" aria-label="投稿を検索" placeholder="投稿を検索" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="inbox-post-list">
          {visiblePosts.map((post) => (
            <button
              key={post.id}
              className={`comment-post ${selected?.id === post.id ? "selected" : ""}`}
              disabled={busy}
              aria-pressed={selected?.id === post.id}
              onClick={() => void thread(post)}
            >
              <span className="comment-post-thumbnail"><PostThumbnail src={localPosts.find(p=>p.externalId===post.id||p.zernioPostId===post.id)?.media.find(m=>m.mime.startsWith("image/")&&!m.removedAt)?.url} label="投稿"/></span>
              <span className="comment-post-title">{post.content.trim().split(/\r?\n/).find(Boolean)?.slice(0,90) || "投稿"}</span>
              <span className="comment-post-meta">{(()=>{const at=localPosts.find(p=>p.externalId===post.id||p.zernioPostId===post.id)?.publishedAt;return at?<time dateTime={at}>{new Date(at).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"})}</time>:null})()}<span className={post.commentCount > 0 ? "comment-count has-comments" : "comment-count"}>{post.commentCount}件</span><small className="comment-unreplied">未返信 {post.unreplied?.count==null?"未確認":`${post.unreplied.count}件${post.unreplied.partial?"以上":""}`}</small></span>
            </button>
          ))}
          {!visiblePosts.length && <div className="inbox-list-empty">{!loaded ? "取得すると投稿がここに表示されます。" : search ? "一致する投稿はありません。" : onlyComments ? "取得した投稿にコメントはありません。「すべて」で投稿を確認できます。" : "取得できる投稿はありません。"}</div>}
          </div>
          {cursor && (
            <div className="inbox-list-footer">
              <button
                className="button small"
                disabled={busy}
                onClick={() => void load(true)}
              >
                {busy ? <SignalLoader size="inline" /> : "投稿をさらに読む"}
              </button>
            </div>
          )}
        </div>
        <div className="inbox-thread">
          {!selected && (busy ? <SignalLoader size="section" /> : <div className="inbox-thread-empty"><span className="inbox-empty-icon" aria-hidden="true"><SidebarIcon path="/inbox" fallback=""/></span><h3>投稿を選んでコメントを確認</h3><p>投稿を選ぶと、<br/>コメントの確認・返信ができます。</p></div>)}
          {selected && (
            <>
              <div className="inbox-thread-header"><span className="eyebrow-label">SELECTED POST</span><h3 className="comment-thread-title">{selected.content.trim().split(/\r?\n/).find(Boolean) || "投稿へのコメント"}</h3><details className="inbox-caption"><summary>投稿本文を見る</summary><p className="comment-message">{selected.content}</p></details></div>
              {comments.map((comment) => (
                <Reply
                  key={`${selected.id}:${comment.id}`}
                  comment={comment}
                  onSent={()=>setPosts(old=>old.map(p=>p.id===selected.id?{...p,unreplied:undefined}:p))}
                  post={selected}
                  accountId={accountId}
                  canReply={canReply}
                  demo={demo}
                />
              ))}
              {!comments.length && <div className="inbox-thread-empty"><span className="inbox-empty-icon" aria-hidden="true">✓</span><h3>この投稿にコメントはありません</h3><p>新しいコメントが届いたら、ここで確認できます。</p></div>}
              {hasMore && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void thread(selected, true)}
                >
                  コメントをさらに読む
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
