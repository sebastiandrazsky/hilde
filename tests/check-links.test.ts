import { describe, expect, test } from "bun:test";
import {
  anchorsOf,
  check,
  classify,
  filesInJson,
  linksInMarkdown,
  slug,
  type Deps,
  type Link,
} from "../scripts/check-links";

const REPO = "https://github.com/owner/repo";

function link(file: string, url: string, line = 1): Link {
  return { file, line, url };
}

describe("linksInMarkdown", () => {
  test("a markdown link and a bare address on one line", () => {
    const found = linksInMarkdown("README.md", "See [docs](https://example.com/a) and https://example.com/b.\n");
    expect(found).toEqual([
      { file: "README.md", line: 1, url: "https://example.com/a" },
      { file: "README.md", line: 1, url: "https://example.com/b" },
    ]);
  });

  test("a link inside a code fence is ignored", () => {
    const text = ["before [ok](keep.md)", "```", "[no](secret.md)", "https://no.example", "```", "after https://yes.example"].join(
      "\n",
    );
    const found = linksInMarkdown("a.md", text);
    expect(found).toEqual([
      { file: "a.md", line: 1, url: "keep.md" },
      { file: "a.md", line: 6, url: "https://yes.example" },
    ]);
  });
});

describe("slug", () => {
  test("heading with punctuation and capitals", () => {
    expect(slug("Why a caller cannot talk her round")).toBe("why-a-caller-cannot-talk-her-round");
    expect(slug("Grok Build")).toBe("grok-build");
  });
});

describe("anchorsOf", () => {
  test("ignores a heading line inside a code fence", () => {
    const md = ["# Title", "```", "# Not an anchor", "```", "## Grok Build"].join("\n");
    expect(anchorsOf(md)).toEqual(new Set(["title", "grok-build"]));
  });
});

describe("classify", () => {
  test("skip mailto, tel, and empty", () => {
    expect(classify(link("README.md", "mailto:a@b.c"), REPO)).toEqual({ kind: "skip" });
    expect(classify(link("README.md", "tel:+1"), REPO)).toEqual({ kind: "skip" });
    expect(classify(link("README.md", ""), REPO)).toEqual({ kind: "skip" });
  });

  test("hash target is a README anchor only in README.md", () => {
    expect(classify(link("README.md", "#results"), REPO)).toEqual({ kind: "readme-anchor", anchor: "results" });
    expect(classify(link("vault/Submission.md", "#results"), REPO)).toEqual({ kind: "skip" });
  });

  test("repoUrl followed by #name is a README anchor", () => {
    expect(classify(link("a.md", `${REPO}#results`), REPO)).toEqual({ kind: "readme-anchor", anchor: "results" });
  });

  test("blob and tree paths are repo files; hash after the path is ignored", () => {
    expect(classify(link("a.md", `${REPO}/blob/main/server/state.ts#L10`), REPO)).toEqual({
      kind: "repo-file",
      path: "server/state.ts",
    });
    expect(classify(link("a.md", `${REPO}/tree/main/evals/results`), REPO)).toEqual({
      kind: "repo-file",
      path: "evals/results",
    });
  });

  test("repoUrl alone is external", () => {
    expect(classify(link("a.md", REPO), REPO)).toEqual({ kind: "external" });
    expect(classify(link("a.md", `${REPO}/`), REPO)).toEqual({ kind: "external" });
  });

  test("any other http(s) address is external", () => {
    expect(classify(link("a.md", "https://example.com/x"), REPO)).toEqual({ kind: "external" });
    expect(classify(link("a.md", "http://example.com/x"), REPO)).toEqual({ kind: "external" });
  });

  test("relative link from vault/ is resolved against that folder", () => {
    expect(classify(link("vault/Submission.md", "../README.md"), REPO)).toEqual({
      kind: "repo-file",
      path: "README.md",
    });
    expect(classify(link("vault/Submission.md", "research/evidence.md#top?x=1"), REPO)).toEqual({
      kind: "repo-file",
      path: "vault/research/evidence.md",
    });
  });
});

describe("filesInJson", () => {
  test("nested object with two file properties", () => {
    const json = {
      heldout: { file: "a.json", inner: { file: "b.json" } },
      other: "no",
    };
    expect(filesInJson("evidence.json", json)).toEqual([
      { file: "evidence.json", line: 0, url: "a.json" },
      { file: "evidence.json", line: 0, url: "b.json" },
    ]);
  });
});

describe("check", () => {
  test("missing file, missing anchor, 404, 200 linked twice, offline", async () => {
    const present = new Set(["ok.md"]);
    const statusCalls: string[] = [];
    const deps = (offline: boolean): Deps => ({
      exists: (path) => present.has(path),
      readmeAnchors: new Set(["results"]),
      status: async (url) => {
        statusCalls.push(url);
        if (url === "https://ok.example") return 200;
        if (url === "https://no.example") return 404;
        return 0;
      },
      offline,
      repoUrl: REPO,
    });

    const links: Link[] = [
      link("README.md", "missing.md"),
      link("README.md", "#nope"),
      link("a.md", "https://no.example"),
      link("a.md", "https://ok.example"),
      link("b.md", "https://ok.example", 2),
    ];
    const online = await check(links, deps(false));
    expect(online.map((c) => ({ ok: c.ok, kind: c.kind, detail: c.detail }))).toEqual([
      { ok: false, kind: "repo-file", detail: "missing.md" },
      { ok: false, kind: "readme-anchor", detail: "nope" },
      { ok: false, kind: "external", detail: "HTTP 404" },
      { ok: true, kind: "external", detail: "HTTP 200" },
      { ok: true, kind: "external", detail: "HTTP 200" },
    ]);
    expect(statusCalls).toEqual(["https://no.example", "https://ok.example"]);

    statusCalls.length = 0;
    const offline = await check([link("a.md", "https://ok.example")], deps(true));
    expect(offline).toEqual([
      {
        file: "a.md",
        line: 1,
        url: "https://ok.example",
        kind: "external",
        ok: true,
        detail: "not checked (offline)",
      },
    ]);
    expect(statusCalls).toEqual([]);
  });
});
