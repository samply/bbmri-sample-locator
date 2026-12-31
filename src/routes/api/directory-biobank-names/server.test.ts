import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./+server";

const lookup = (collectionIds: string[]) =>
  POST({
    request: new Request("https://example.org/api", {
      method: "POST",
      body: JSON.stringify({ collectionIds }),
    }),
  } as Parameters<typeof POST>[0]);

describe("directory biobank names endpoint", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("limits distinct valid IDs and warns on truncation", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const upstream = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: { Collections: [] } }));
    vi.stubGlobal("fetch", upstream);
    const ids = Array.from({ length: 199 }, (_, i) => String(i));
    const longest = "x".repeat(256);
    await lookup([" ", longest + "x", longest, longest, ...ids, "extra"]);
    expect(
      JSON.parse(String(upstream.mock.calls[0][1]?.body)).variables.ids,
    ).toEqual([longest, ...ids]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each(["network", "parse", "graphql", "timeout"])(
    "keeps %s details on the server",
    async (failure) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const controller = new AbortController();
      const timeout = vi
        .spyOn(AbortSignal, "timeout")
        .mockReturnValue(controller.signal);
      vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
        if (failure === "timeout" && init.signal === controller.signal) {
          controller.abort();
        }
        if (failure === "parse") {
          return new Response("private");
        }
        if (failure === "graphql") {
          return Response.json({ errors: [{ message: "private" }] });
        }
        throw new Error("private");
      });
      const result = await lookup(["id"]);
      expect(timeout).toHaveBeenCalledWith(10_000);
      expect(result.status).toBe(failure === "timeout" ? 504 : 502);
      expect(await result.text()).not.toContain("private");
      expect(log).toHaveBeenCalledOnce();
    },
  );
});
