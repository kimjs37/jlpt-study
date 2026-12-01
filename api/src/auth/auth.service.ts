import { Injectable } from "@nestjs/common";
import { env } from "cloudflare:workers";
import { timingSafeEqual } from "node:crypto";

const encoder = new TextEncoder();
// These encodings match the existing Worker and its persisted account records.
const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value: string) => base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const epochSeconds = () => Math.floor(Date.now() / 1000);
const bearerToken = (header?: string) => /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header ?? "")?.[1];
const currentHashPrefix = "pbkdf2-sha256$100000$";
const currentIterations = 100_000;

async function passwordHash(password: string, salt: string, iterations: number) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return base64url(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations }, key, 256)));
}

async function checkPassword(password: string, stored: string, salt: string) {
  const legacy = /^[A-Za-z0-9_-]{43}$/.test(stored);
  const encoded = legacy ? stored : stored.slice(currentHashPrefix.length);
  if ((!legacy && !stored.startsWith(currentHashPrefix)) || !/^[A-Za-z0-9_-]{43}$/.test(encoded)) return false;
  try {
    const hash = await passwordHash(password, salt, legacy ? 150_000 : currentIterations);
    return timingSafeEqual(encoder.encode(hash), encoder.encode(encoded));
  } catch (error) {
    if (legacy && error instanceof DOMException && error.name === "NotSupportedError") return false;
    throw error;
  }
}
export const credentials = (input: unknown) => {
  if (!input || typeof input !== "object") return null;
  const { username, password } = input as Record<string, unknown>;
  if (typeof username !== "string" || typeof password !== "string") return null;
  const name = username.trim().normalize("NFC");
  return /^[\p{L}\p{N}_.-]{3,32}$/u.test(name) && password.length >= 8 && password.length <= 128 ? { username: name, password } : null;
};
@Injectable()
export class AuthService {
  async limit(key: string, max: number) {
    const bucket = Math.floor(Date.now() / 900000);
    const row = await env.DB.prepare("INSERT INTO auth_limits(key,bucket,attempts) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN bucket=excluded.bucket THEN attempts+1 ELSE 1 END,bucket=excluded.bucket RETURNING attempts").bind(await digest(key), bucket).first<{ attempts: number }>();
    return !!row && row.attempts <= max;
  }
  async register(username: string, password: string) {
    const id = crypto.randomUUID(), salt = random(), name = username.toLowerCase();
    const hash = currentHashPrefix + await passwordHash(password, salt, currentIterations);
    const result = await env.DB.prepare("INSERT INTO users(id,username,password_hash,password_salt) VALUES(?,?,?,?) ON CONFLICT(username) DO NOTHING").bind(id, name, hash, salt).run();
    return result.meta.changes ? this.issue(id, name) : null;
  }
  async login(username: string, password: string) {
    const find = env.DB.prepare("SELECT id,username,password_hash,password_salt FROM users WHERE username=?");
    type Account = { id: string; username: string; password_hash: string; password_salt: string };
    const normalized = username.toLowerCase();
    const row = await find.bind(username).first<Account>() ??
      (normalized !== username ? await find.bind(normalized).first<Account>() : null);
    const valid = await checkPassword(password, row?.password_hash ?? currentHashPrefix + "A".repeat(43), row?.password_salt ?? "A".repeat(43));
    if (!row || !valid) return null;
    return this.issue(row.id, row.username);
  }
  async issue(id: string, username: string) {
    const token = random();
    const now = epochSeconds();
    const expiry = now + 7 * 86400;
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
    await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await digest(token), id, expiry).run();
    return { username, token, expiresAt: expiry * 1000 };
  }
  async authenticate(header: string | undefined) {
    const token = bearerToken(header);
    if (!token) return null;
    return env.DB.prepare("SELECT users.id, users.username FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>?").bind(await digest(token), epochSeconds()).first<{id:string;username:string}>();
  }
  async logout(header: string | undefined) {
    const token = bearerToken(header);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
  }
}
