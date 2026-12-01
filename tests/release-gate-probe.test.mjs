import test from "node:test";

test("intentional release check failure", () => { throw new Error("release-gate probe"); });
