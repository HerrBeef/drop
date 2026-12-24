import { describe, expect, it } from "vitest";
import {
  communityTemplateSchema,
  validateCommunityTemplate,
  validateTemplateSourceUrl,
  type CommunityTemplate,
} from "./template";

function makeTemplate(): CommunityTemplate {
  return {
    schemaVersion: 1,
    id: "test-runtime",
    name: "Test Runtime",
    version: "1.0.0",
    publisher: "Test Publisher",
    description: "A test redistributable",
    category: "runtime",
    notes: "Review these instructions before importing.",
    platforms: [
      {
        platform: "windows",
        hostPlatform: "windows",
        sourceType: "url",
        downloadUrl: "https://example.com/runtime.exe",
        sha256: "a".repeat(64),
        size: 1024,
        installCommand: '"{file}" /quiet',
        installMode: "native",
        detectionType: "registry",
        detectionValue: "HKLM\\Software\\TestRuntime",
      },
      {
        platform: "windows",
        hostPlatform: "linux",
        sourceType: "url",
        downloadUrl: "https://example.com/runtime.exe",
        sha256: "a".repeat(64),
        size: 1024,
        installCommand: '"{file}" /quiet',
        installMode: "proton-prefix",
        detectionType: "proton-file",
        detectionValue: "C:\\runtime.dll",
      },
    ],
  };
}

describe("community template validation", () => {
  it("accepts a template with separate host configurations", () => {
    const template = makeTemplate();

    expect(communityTemplateSchema(template)).toEqual(template);
    expect(validateCommunityTemplate(template)).toEqual([]);
  });

  it("defaults an omitted host to the target and rejects duplicates", () => {
    const template = makeTemplate();
    template.platforms = [template.platforms[0]];
    delete template.platforms[0].hostPlatform;
    expect(validateCommunityTemplate(template)).toEqual([]);

    template.platforms.push({
      ...template.platforms[0],
      hostPlatform: "windows",
    });
    expect(validateCommunityTemplate(template).join(" ")).toContain(
      "duplicates target windows on host windows",
    );
  });

  it("rejects duplicate explicit target and host pairs", () => {
    const template = makeTemplate();
    template.platforms[1].hostPlatform = "windows";

    expect(validateCommunityTemplate(template).join(" ")).toContain(
      "duplicates target windows on host windows",
    );
  });

  it("enforces source-specific fields", () => {
    const template = makeTemplate();
    template.platforms[0].sourceType = "manual";
    expect(validateCommunityTemplate(template).join(" ")).toContain(
      "must omit objectId and downloadUrl for manual sources",
    );

    const serverTemplate = makeTemplate();
    serverTemplate.platforms[0].sourceType = "server";
    delete serverTemplate.platforms[0].downloadUrl;
    expect(validateCommunityTemplate(serverTemplate).join(" ")).toContain(
      "objectId is required for server sources",
    );
  });

  it("enforces host-specific install and detection modes", () => {
    const template = makeTemplate();
    template.platforms[0].installMode = "proton-prefix";
    template.platforms[0].detectionType = "proton-file";

    const errors = validateCommunityTemplate(template).join(" ");
    expect(errors).toContain("proton-prefix requires a Linux host");
    expect(errors).toContain("proton-file requires a Linux host");
  });

  it("rejects invalid hashes, sizes, URLs, and install commands", () => {
    const template = makeTemplate();
    template.platforms[0].sha256 = "abc";
    template.platforms[0].size = 1.5;
    template.platforms[0].downloadUrl = "https://example.com/%zz";
    template.platforms[0].installCommand = '"{file}"\n"{file}"';

    const errors = validateCommunityTemplate(template).join(" ");
    expect(errors).toContain("64 hex characters");
    expect(errors).toContain("positive safe integer");
    expect(errors).toContain("invalid percent encoding");
    expect(errors).toContain("must not contain newlines");
    expect(errors).toContain("exactly once");
  });

  it("rejects unsupported schema versions and IDs", () => {
    const template = makeTemplate();
    template.schemaVersion = 2;
    template.id = "Invalid_ID";

    const errors = validateCommunityTemplate(template).join(" ");
    expect(errors).toContain("schemaVersion must be 1");
    expect(errors).toContain("id must be 3-64");
  });

  it("rejects undeclared top-level and nested fields", () => {
    expect(() =>
      communityTemplateSchema({ ...makeTemplate(), unexpected: true }),
    ).toThrow();

    const template = makeTemplate() as unknown as Record<string, unknown>;
    const platforms = template.platforms as Array<Record<string, unknown>>;
    platforms[0].unexpected = true;
    expect(() => communityTemplateSchema(template)).toThrow();
  });
});

describe("template source URL validation", () => {
  it("accepts an HTTPS URL", () => {
    expect(
      validateTemplateSourceUrl(
        "https://raw.githubusercontent.com/HerrBeef/headwater-redistributables/main/templates/test.json",
      ),
    ).toEqual([]);
  });

  it.each([
    "http://example.com/template.json",
    "https://user:password@example.com/template.json",
    "https://example.com/template file.json",
    "https://example.com/%zz",
  ])("rejects %s", (url) => {
    expect(validateTemplateSourceUrl(url)).not.toEqual([]);
  });
});
