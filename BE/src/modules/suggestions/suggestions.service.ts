import { Injectable } from "@nestjs/common";
import { env } from "cloudflare:workers";
import type { NewSuggestion } from "./suggestions.dto";

const pageSize = 20;
const imageBudget = 50_000_000;
// D1 converts binary bindings to JSON arrays. Base64 keeps each row below its 2 MB limit.
const imageChunkBytes = 750_000;

interface SuggestionSummary {
  id: string;
  title: string;
  createdAt: number;
  hasImage: number;
  isOwner: number;
}

type SuggestionPageRow = { page: number; totalPages: number } & (SuggestionSummary | { id: null });

interface StoredSuggestion {
  id: string;
  author_id: string;
  title: string;
  body: string;
  image_bytes: number;
  created_at: number;
}

interface ImageChunk {
  image_type: string;
  image_bytes: number;
  data: string;
}

@Injectable()
export class SuggestionsService {
  async list(user: string, requestedPage: number) {
    const { results } = await env.DB.prepare(`WITH page_count AS (
      SELECT MAX(1, (COUNT(*) + ? - 1) / ?) AS totalPages FROM suggestions WHERE state = 'published'
    ), selected_page AS (
      SELECT MIN(?, totalPages) AS page, totalPages FROM page_count
    )
    SELECT selected_page.page, selected_page.totalPages, posts.*
    FROM selected_page LEFT JOIN (
      SELECT id, title, created_at AS createdAt, image_bytes > 0 AS hasImage, author_id = ? AS isOwner
      FROM suggestions WHERE state = 'published' ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET (SELECT (page - 1) * ? FROM selected_page)
    ) AS posts ON 1 = 1
    ORDER BY posts.createdAt DESC, posts.id DESC`)
      .bind(pageSize, pageSize, requestedPage, user, pageSize, pageSize).all<SuggestionPageRow>();
    const { page, totalPages } = results[0];
    return { page, totalPages, posts: results.flatMap(({ page: _page, totalPages: _totalPages, ...post }) =>
      post.id === null ? [] : [{ ...post, hasImage: Boolean(post.hasImage), isOwner: Boolean(post.isOwner) }]) };
  }

  private find(id: string) {
    return env.DB.prepare(`SELECT id, author_id, title, body, image_bytes, created_at
      FROM suggestions WHERE id = ? AND state = 'published'`)
      .bind(id).first<StoredSuggestion>();
  }

  async detail(id: string, user: string) {
    const post = await this.find(id);
    if (!post) return null;
    return {
      id, title: post.title, body: post.body, createdAt: post.created_at,
      hasImage: post.image_bytes > 0, isOwner: post.author_id === user,
    };
  }

  async create(user: string, { title, body, image }: NewSuggestion) {
    const id = crypto.randomUUID();
    const size = image?.bytes.byteLength ?? 0;
    const insert = env.DB.prepare(`INSERT INTO suggestions (id, author_id, title, body, image_type, state, created_at, image_bytes)
      SELECT ?, ?, ?, ?, NULLIF(?, ''), 'published', ?, ?
      WHERE ? = 0 OR ? + (SELECT COALESCE(SUM(image_bytes), 0) FROM suggestions WHERE image_bytes > 0) <= ?`)
      .bind(id, user, title, body, image?.type ?? "", Date.now(), size, size, size, imageBudget);
    if (!image) {
      await insert.run();
      return id;
    }

    const bytes = Buffer.from(image.bytes);
    const chunk = env.DB.prepare(`INSERT INTO suggestion_image_chunks (suggestion_id, position, data)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM suggestions WHERE id = ?)`);
    const statements = [insert];
    for (let offset = 0; offset < bytes.length; offset += imageChunkBytes) {
      const data = bytes.subarray(offset, offset + imageChunkBytes).toString("base64");
      statements.push(chunk.bind(id, offset / imageChunkBytes, data, id));
    }
    // Reserve the quota and write the attachment in the same D1 transaction.
    const [created] = await env.DB.batch(statements);
    return created.meta.changes === 1 ? id : null;
  }

  async image(id: string) {
    const { results } = await env.DB.prepare(`SELECT post.image_type, post.image_bytes, chunks.data
      FROM suggestion_image_chunks AS chunks JOIN suggestions AS post ON post.id = chunks.suggestion_id
      WHERE post.id = ? AND post.state = 'published' ORDER BY chunks.position`).bind(id).all<ImageChunk>();
    const first = results[0];
    if (!first) return null;
    const bytes = new Uint8Array(first.image_bytes);
    let offset = 0;
    for (const chunk of results) {
      const decoded = Buffer.from(chunk.data, "base64");
      bytes.set(decoded, offset);
      offset += decoded.length;
    }
    if (offset !== bytes.length) throw new Error("Incomplete suggestion attachment");
    return { bytes: bytes.buffer, type: first.image_type };
  }

  async remove(id: string, user: string) {
    const post = await this.find(id);
    if (!post) return "missing";
    if (post.author_id !== user) return "forbidden";
    await env.DB.prepare("DELETE FROM suggestions WHERE id = ? AND author_id = ?").bind(id, user).run();
    return "deleted";
  }
}
