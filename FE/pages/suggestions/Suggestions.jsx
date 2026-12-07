import { useEffect, useRef, useState } from "react";
import { suggestionPagePath } from "../../api/suggestions.js";
import { useCachedAccountData } from "../../api/use-cached-account-data.js";
import { Button, Form, Panel } from "../../components/common.jsx";

const maxImageBytes = 5_000_000;
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" });

function LoadingState({ error, retry }) {
  return error ? <div>
    <p className="error" role="alert">{error}</p>
    <Button variant="secondary" onClick={retry}>다시 시도</Button>
  </div> : <p className="muted" role="status">불러오는 중이에요.</p>;
}

function SuggestionList({ requests, page, onPage, onOpen }) {
  const { data, error, retry } = useCachedAccountData(requests, suggestionPagePath(page));
  if (!data) return <LoadingState error={error} retry={retry} />;
  if (!data.posts.length) return <p className="empty">등록된 건의글이 없어요.</p>;
  return <>
    <table className="suggestions-table">
      <thead><tr><th scope="col">건의명</th><th scope="col">등록일</th></tr></thead>
      <tbody>{data.posts.map(post => <tr key={post.id}>
        <td>
          <Button variant="suggestion-title" onClick={() => onOpen(post, data.page)}
            onPointerEnter={() => requests.prefetch(`/${post.id}`)}
            onFocus={() => requests.prefetch(`/${post.id}`)}>{post.title}</Button>
          {post.isOwner && <span className="small muted">내 글</span>}
          {post.hasImage && <span className="small muted">이미지</span>}
        </td>
        <td><time dateTime={new Date(post.createdAt).toISOString()}>{dateFormat.format(post.createdAt)}</time></td>
      </tr>)}</tbody>
    </table>
    <nav className="suggestions-pagination" aria-label="건의게시판 페이지">
      <Button variant="secondary" disabled={data.page === 1} onClick={() => onPage(data.page - 1)}>이전</Button>
      <span role="status">{data.page} / {data.totalPages} 페이지</span>
      <Button variant="secondary" disabled={data.page === data.totalPages} onClick={() => onPage(data.page + 1)}>다음</Button>
    </nav>
  </>;
}

function SuggestionForm({ api, onCancel, onCreated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [image, setImage] = useState(null);
  const [dragging, setDragging] = useState(false);

  function selectImage(files) {
    if (busy || !files.length) return;
    const file = files[0];
    if (files.length !== 1 || !imageTypes.includes(file.type) || !file.size) {
      setImage(null);
      setError("JPEG, PNG, WebP 이미지 1개를 첨부할 수 있어요.");
    } else if (file.size > maxImageBytes) {
      setImage(null);
      setError("이미지는 5 MB 이하로 첨부해 주세요.");
    } else {
      setImage(file);
      setError("");
    }
  }

  async function submit(event) {
    const data = new FormData(event.currentTarget);
    if (!data.get("title").trim() || !data.get("body").trim()) {
      setError("건의명과 건의 내용을 입력해 주세요.");
      return;
    }
    if (image) data.set("image", image);
    setBusy(true);
    setError("");
    try {
      const post = await api("", { method: "POST", body: data });
      onCreated(post.id);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <Form className="suggestion-form" busy={busy} onSubmit={submit}>
    <label htmlFor="suggestion-title">건의명</label>
    <input id="suggestion-title" name="title" maxLength={100} required disabled={busy} />
    <label htmlFor="suggestion-body">건의 내용</label>
    <textarea id="suggestion-body" name="body" maxLength={5000} rows={7} required disabled={busy} />
    <div className="suggestion-attachment">
      <span id="suggestion-image-label">이미지 첨부 (선택)</span>
      <label className={dragging ? "suggestion-dropzone dragging" : "suggestion-dropzone"}
        onDragOver={event => {
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? "none" : "copy";
          if (!busy) setDragging(true);
        }}
        onDragLeave={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);
          selectImage(event.dataTransfer.files);
        }}>
        <input type="file" accept={imageTypes.join(",")} aria-labelledby="suggestion-image-label"
          aria-describedby="suggestion-image-help" disabled={busy} onChange={event => {
            selectImage(event.target.files);
            event.target.value = "";
          }} />
        <span>클릭하거나 이미지를 여기에 놓으세요</span>
        <span id="suggestion-image-help" className="small">JPEG, PNG, WebP 이미지 1개 · 5 MB 이하</span>
      </label>
      {image && <div className="suggestion-file" role="status">
        <span>{image.name}</span>
        <Button variant="secondary" disabled={busy} onClick={() => { setImage(null); setError(""); }}>첨부 제거</Button>
      </div>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="suggestion-actions">
      <Button type="submit" disabled={busy}>{busy ? "등록 중…" : "등록하기"}</Button>
      <Button variant="secondary" onClick={onCancel} disabled={busy}>취소</Button>
    </div>
  </Form>;
}

function SuggestionImage({ api, id }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let url;
    api(`/${id}/image`, { asBlob: true, signal: controller.signal }).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setResult({ attempt, url });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ attempt, error: error.message });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, id, attempt]);

  if (result?.attempt !== attempt) return <p className="muted" role="status">이미지를 불러오는 중이에요.</p>;
  return result.url ? <img className="suggestion-image" alt="건의글 첨부 이미지" src={result.url} /> :
    <LoadingState error={result.error} retry={() => setAttempt(attempt + 1)} />;
}

function SuggestionDetail({ requests, summary, onBack, onDeleted }) {
  const { id } = summary;
  const { data: post, error, retry } = useCachedAccountData(requests, `/${id}`);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function remove() {
    setBusy(true);
    setDeleteError("");
    try {
      await requests.request(`/${id}`, { method: "DELETE" });
      onDeleted();
    } catch (error) {
      if (error.status === 404) onDeleted();
      else setDeleteError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const header = post ?? (!error && summary.title ? summary : null);
  return <article className="suggestion-detail">
    <Button variant="secondary" onClick={onBack} disabled={busy}>목록</Button>
    {header && <>
      <h4>{header.title}</h4>
      <time className="small muted" dateTime={new Date(header.createdAt).toISOString()}>{dateFormat.format(header.createdAt)}</time>
    </>}
    {!post ? <LoadingState error={error} retry={retry} /> : <>
      <p className="suggestion-body">{post.body}</p>
      {post.hasImage && <SuggestionImage api={requests.request} id={id} />}
      {post.isOwner && <div className="suggestion-actions">
        {confirm ? <>
          <span>이 건의글을 삭제할까요?</span>
          <Button variant="suggestion-danger" onClick={remove} disabled={busy}>{busy ? "삭제 중…" : "삭제하기"}</Button>
          <Button variant="secondary" onClick={() => { setConfirm(false); setDeleteError(""); }} disabled={busy}>취소</Button>
        </> : <Button variant="secondary" onClick={() => setConfirm(true)}>삭제</Button>}
      </div>}
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
    </>}
  </article>;
}

export default function Suggestions({ requests }) {
  const [page, setPage] = useState(1);
  const [post, setPost] = useState(null);
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState("");
  const heading = useRef(null);
  const sectionHeading = useRef(null);
  const viewTitle = writing ? "건의 등록" : post ? "건의 상세" : "건의 목록";
  const previousView = useRef(viewTitle);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (previousView.current !== viewTitle) sectionHeading.current?.focus({ preventScroll: true });
    previousView.current = viewTitle;
  }, [viewTitle]);

  return <main id="suggestions" className="suggestions" aria-labelledby="suggestions-title">
    <div className="suggestions-header">
      <h2 id="suggestions-title" ref={heading} tabIndex={-1}>건의게시판</h2>
    </div>
    <Panel as="section" aria-labelledby="suggestions-view-title">
      <div className="suggestions-view-header">
        <h3 id="suggestions-view-title" ref={sectionHeading} tabIndex={-1}>{viewTitle}</h3>
        {!writing && !post && <Button onClick={() => { setWriting(true); setNotice(""); }}>건의 등록</Button>}
      </div>
      {notice && <p className="muted" role="status">{notice}</p>}
      {writing ? <SuggestionForm api={requests.request} onCancel={() => setWriting(false)} onCreated={id => {
        requests.clear();
        setWriting(false);
        setPage(1);
        setPost({ id });
        setNotice("건의글을 등록했어요.");
      }} /> : post ? <SuggestionDetail key={post.id} requests={requests} summary={post}
        onBack={() => { setPost(null); setNotice(""); }}
        onDeleted={() => { requests.clear(); setPost(null); setNotice("건의글을 삭제했어요."); }} /> :
        <SuggestionList requests={requests} page={page} onPage={setPage} onOpen={(summary, currentPage) => {
          setPage(currentPage);
          setPost(summary);
          setNotice("");
        }} />}
    </Panel>
  </main>;
}
