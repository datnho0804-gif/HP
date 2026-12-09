import { describe, expect, it, vi } from "vitest";
import worker, { type Env } from "@/workers/hopphat-techops-edge";

function createMockKv(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const kv = {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
  return { store, kv: kv as unknown as Env["TECHOPS_KV"] };
}

function createEnv(initial: Record<string, string> = {}): {
  env: Env;
  store: Map<string, string>;
} {
  const { store, kv } = createMockKv(initial);
  return {
    store,
    env: {
      TECHOPS_KV: kv,
      SYNC_SECRET: "sync-secret-123",
      BRIEFING_WEBHOOK_SECRET: "briefing-secret-456",
    },
  };
}

describe("hopphat-techops-edge Worker", () => {
  it("10. P0.3: JSON.parse fail trong KV trả HTTP 500 có đủ CORS, Cache-Control và Vary", async () => {
    const { env } = createEnv({
      "morning_briefing:latest": "{corrupt-json",
    });

    const req = new Request("https://edge.test/api/webhooks/morning-briefing", {
      method: "GET",
      headers: {
        Origin: "http://localhost:5173",
        "x-sync-secret": "sync-secret-123",
      },
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(500);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://localhost:5173"
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(res.headers.get("Vary")).toBe("Origin");

    const body = (await res.json()) as { ok: boolean; error: string; key: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe("Stored data is corrupt");
    expect(body.key).toBe("morning_briefing:latest");
  });

  it("11. P0.4 & P2.4: PUT vault với version cũ trả 409 Conflict kèm currentVersion và serverUpdatedAt", async () => {
    const { env } = createEnv({
      "techops_vault:main": JSON.stringify({ recipes: [1] }),
      "techops_vault:meta": JSON.stringify({
        version: 3,
        schemaVersion: 2,
        updatedAt: "2026-12-09T01:00:00.000Z",
      }),
    });

    const req = new Request("https://edge.test/api/sync/vault", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-sync-secret": "sync-secret-123",
      },
      body: JSON.stringify({
        version: 2,
        schemaVersion: 2,
        data: { recipes: [1, 2] },
      }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      ok: boolean;
      currentVersion: number;
      currentSchemaVersion: number;
      serverUpdatedAt: string;
    };
    expect(body.ok).toBe(false);
    expect(body.currentVersion).toBe(3);
    expect(body.currentSchemaVersion).toBe(2);
    expect(body.serverUpdatedAt).toBe("2026-12-09T01:00:00.000Z");
  });

  it("12. P1.1 & P1.2: Content-Length vượt ngưỡng trả 413 ngay không đọc body", async () => {
    const { env } = createEnv();
    const req = new Request("https://edge.test/api/webhooks/morning-briefing", {
      method: "POST",
      headers: {
        "Content-Length": "150000",
        "x-briefing-secret": "briefing-secret-456",
      },
      body: "{}",
    });

    const textSpy = vi.spyOn(req, "text");
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(413);
    expect(textSpy).not.toHaveBeenCalled();
  });

  it("P1.4 & P3: /api/health/ (trailing slash) kiểm tra KV và trả 503 khi KV lỗi; OPTIONS path lạ trả 404", async () => {
    const { env } = createEnv();
    const okRes = await worker.fetch(
      new Request("https://edge.test/api/health/", { method: "GET" }),
      env
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()) as { kv: string }).toMatchObject({
      ok: true,
      kv: "ok",
    });

    const brokenEnv: Env = {
      ...env,
      TECHOPS_KV: {
        ...env.TECHOPS_KV,
        get: vi.fn(async () => {
          throw new Error("KV down");
        }),
      } as unknown as Env["TECHOPS_KV"],
    };
    const failRes = await worker.fetch(
      new Request("https://edge.test/api/health", { method: "GET" }),
      brokenEnv
    );
    expect(failRes.status).toBe(503);

    const opt404 = await worker.fetch(
      new Request("https://edge.test/api/unknown", { method: "OPTIONS" }),
      env
    );
    expect(opt404.status).toBe(404);
  });

  it("P0.4 & P2.4 & IDEA.6: PUT thành công nâng version, lưu snapshot history và DELETE xóa sạch vault", async () => {
    const { env, store } = createEnv();

    const putRes = await worker.fetch(
      new Request("https://edge.test/api/sync/vault", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-sync-secret": "sync-secret-123",
        },
        body: JSON.stringify({
          version: 0,
          schemaVersion: 2,
          data: { slots: 40 },
        }),
      }),
      env
    );
    expect(putRes.status).toBe(200);
    expect(await putRes.json()).toMatchObject({
      ok: true,
      version: 1,
      schemaVersion: 2,
    });
    expect(store.get("vault:history:1")).toBe(JSON.stringify({ slots: 40 }));

    const getRes = await worker.fetch(
      new Request("https://edge.test/api/sync/vault", {
        method: "GET",
        headers: { "x-sync-secret": "sync-secret-123" },
      }),
      env
    );
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toMatchObject({
      ok: true,
      version: 1,
      schemaVersion: 2,
      vault: { slots: 40 },
    });

    const delRes = await worker.fetch(
      new Request("https://edge.test/api/sync/vault", {
        method: "DELETE",
        headers: { "x-sync-secret": "sync-secret-123" },
      }),
      env
    );
    expect(delRes.status).toBe(200);
    expect(store.has("techops_vault:main")).toBe(false);
    expect(store.has("techops_vault:meta")).toBe(false);
  });
});
