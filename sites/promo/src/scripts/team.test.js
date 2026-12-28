import { describe, it, expect } from "vitest";
import { team, renderTeamHTML } from "./team.js";

describe("team", () => {
  it("has at least one team member", () => {
    expect(team.length).toBeGreaterThan(0);
  });

  it("each member has required fields", () => {
    for (const member of team) {
      expect(member.login).toBeTruthy();
      expect(member.avatar_url).toBeTruthy();
      expect(member.role).toBeTruthy();
      expect(typeof member.contributions).toBe("number");
    }
  });

  it("includes the maintainer", () => {
    const maintainer = team.find((m) => m.role === "Maintainer");
    expect(maintainer).toBeDefined();
    expect(maintainer.login).toBe("HerrBeef");
  });
});

describe("renderTeamHTML", () => {
  it("renders a list item for each member", () => {
    const html = renderTeamHTML(team);
    const liCount = (html.match(/<li>/g) || []).length;
    expect(liCount).toBe(team.length);
  });

  it("includes member login as heading", () => {
    const html = renderTeamHTML(team);
    for (const member of team) {
      expect(html).toContain(`<h3>${member.login}</h3>`);
    }
  });

  it("includes member role", () => {
    const html = renderTeamHTML(team);
    for (const member of team) {
      expect(html).toContain(`<p>${member.role}</p>`);
    }
  });

  it("includes avatar image with lazy loading", () => {
    const html = renderTeamHTML(team);
    for (const member of team) {
      expect(html).toContain(`src="${member.avatar_url}"`);
    }
    expect(html).toContain('loading="lazy"');
  });

  it("links to GitHub profile", () => {
    const html = renderTeamHTML(team);
    for (const member of team) {
      expect(html).toContain(`https://github.com/${member.login}`);
    }
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
  });

  it("returns empty string for empty team", () => {
    expect(renderTeamHTML([])).toBe("");
  });

  it("handles multiple members", () => {
    const multiTeam = [
      {
        login: "user1",
        avatar_url: "https://example.com/1.png",
        contributions: 10,
        role: "Developer",
      },
      {
        login: "user2",
        avatar_url: "https://example.com/2.png",
        contributions: 5,
        role: "Contributor",
      },
    ];
    const html = renderTeamHTML(multiTeam);
    expect(html).toContain("user1");
    expect(html).toContain("user2");
    expect(html).toContain("Developer");
    expect(html).toContain("Contributor");
  });
});
