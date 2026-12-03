// Linear Go-Live Health Check
// A read-only script that scans a Linear workspace and flags setup gaps
// that tend to hurt adoption after go-live. It never changes anything.
//
// Run:  LINEAR_API_KEY=your_key node healthcheck.js
// Needs Node.js 18 or newer (uses the built-in fetch).

const fs = require("fs");

const API_URL = "https://api.linear.app/graphql";
const API_KEY = process.env.LINEAR_API_KEY;

// Thresholds you can tune
const MAX_UNASSIGNED_PCT = 25; // warn if more than 25% of open issues have no assignee
const MAX_NO_PRIORITY_PCT = 25; // warn if more than 25% of open issues have no priority
const MAX_ISSUES_TO_SCAN = 2000;

// ---------- Talking to the Linear API ----------

async function linear(query, variables = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: API_KEY },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (body.errors) {
    throw new Error(body.errors.map((e) => e.message).join("; "));
  }
  return body.data;
}

// Open issues can number in the thousands, so fetch them page by page.
async function getOpenIssues() {
  const query = `
    query OpenIssues($after: String) {
      issues(
        first: 250
        after: $after
        filter: { state: { type: { nin: ["completed", "canceled"] } } }
      ) {
        nodes { identifier priority assignee { id } }
        pageInfo { hasNextPage endCursor }
      }
    }`;
  let issues = [];
  let after = null;
  while (issues.length < MAX_ISSUES_TO_SCAN) {
    const data = await linear(query, { after });
    issues = issues.concat(data.issues.nodes);
    if (!data.issues.pageInfo.hasNextPage) break;
    after = data.issues.pageInfo.endCursor;
  }
  return issues;
}

async function getWorkspace() {
  const data = await linear(`
    query Workspace {
      organization { name }
      users(first: 250) { nodes { active } }
      teams(first: 100) {
        nodes {
          name
          key
          cyclesEnabled
          members { nodes { id } }
          issues(first: 1) { nodes { id } }
        }
      }
      issueLabels(first: 1) { nodes { id } }
      projects(first: 250) {
        nodes { name targetDate completedAt canceledAt lead { name } }
      }
    }`);
  data.openIssues = await getOpenIssues();
  return data;
}

// ---------- The checks ----------
// Each check returns { area, status: "pass" | "warn" | "info", detail }

function runChecks(ws) {
  const results = [];
  const add = (area, status, detail) => results.push({ area, status, detail });

  // 1. People: has the team actually been invited?
  const activeUsers = ws.users.nodes.filter((u) => u.active).length;
  if (activeUsers <= 1) {
    add("People", "warn", `Only ${activeUsers} active user. Invite the team before go-live.`);
  } else {
    add("People", "pass", `${activeUsers} active users.`);
  }

  // 2. Teams: every team should have members and some work in it.
  const teams = ws.teams.nodes;
  if (teams.length === 0) {
    add("Teams", "warn", "No teams set up yet.");
  }
  for (const team of teams) {
    const label = `Team ${team.name} (${team.key})`;
    const members = team.members.nodes.length;
    if (members === 0) add(label, "warn", "Has no members.");
    else if (members === 1) add(label, "warn", "Has only 1 member.");
    else add(label, "pass", `${members} members.`);

    if (team.issues.nodes.length === 0) {
      add(label, "warn", "Has no issues yet. Import or create starter work.");
    }
    if (!team.cyclesEnabled) {
      add(label, "info", "Cycles are off. Fine if intentional, worth confirming.");
    }
  }

  // 3. Labels: a few shared labels keep triage and reporting consistent.
  if (ws.issueLabels.nodes.length === 0) {
    add("Labels", "warn", "No labels set up. Add a small shared set (Bug, Feature, Improvement).");
  } else {
    add("Labels", "pass", "Labels are set up.");
  }

  // 4. Projects: active projects need an owner and a date.
  const activeProjects = ws.projects.nodes.filter((p) => !p.completedAt && !p.canceledAt);
  if (activeProjects.length === 0) {
    add("Projects", "info", "No active projects.");
  }
  const noLead = activeProjects.filter((p) => !p.lead);
  const noDate = activeProjects.filter((p) => !p.targetDate);
  if (noLead.length) {
    add("Projects", "warn", `${noLead.length} active project(s) have no lead: ${names(noLead)}`);
  } else if (activeProjects.length) {
    add("Projects", "pass", "Every active project has a lead.");
  }
  if (noDate.length) {
    add("Projects", "warn", `${noDate.length} active project(s) have no target date: ${names(noDate)}`);
  } else if (activeProjects.length) {
    add("Projects", "pass", "Every active project has a target date.");
  }

  // 5. Open issues: ownership and priority.
  const open = ws.openIssues;
  if (open.length) {
    const unassignedPct = pct(open.filter((i) => !i.assignee).length, open.length);
    const noPriorityPct = pct(open.filter((i) => i.priority === 0).length, open.length);
    add(
      "Issues",
      unassignedPct > MAX_UNASSIGNED_PCT ? "warn" : "pass",
      `${unassignedPct}% of ${open.length} open issues have no assignee.`
    );
    add(
      "Issues",
      noPriorityPct > MAX_NO_PRIORITY_PCT ? "warn" : "pass",
      `${noPriorityPct}% of open issues have no priority.`
    );
  }

  return results;
}

const pct = (part, whole) => Math.round((part / whole) * 100);
const names = (list) =>
  list.slice(0, 5).map((p) => p.name).join(", ") + (list.length > 5 ? ", ..." : "");

// ---------- Output ----------

const ICON = { pass: "PASS", warn: "WARN", info: "INFO" };

function printReport(orgName, results) {
  const scored = results.filter((r) => r.status !== "info");
  const passed = scored.filter((r) => r.status === "pass").length;
  const score = scored.length ? pct(passed, scored.length) : 0;

  console.log(`\nLinear Go-Live Health Check: ${orgName}`);
  console.log(`Readiness score: ${score}% (${passed} of ${scored.length} checks passed)\n`);
  for (const r of results) console.log(`[${ICON[r.status]}] ${r.area}: ${r.detail}`);

  const lines = [
    `# Go-Live Health Check: ${orgName}`,
    "",
    `Run on ${new Date().toISOString().slice(0, 10)}`,
    "",
    `**Readiness score: ${score}%** (${passed} of ${scored.length} checks passed)`,
    "",
    "| Status | Area | Detail |",
    "| --- | --- | --- |",
    ...results.map((r) => `| ${ICON[r.status]} | ${r.area} | ${r.detail} |`),
    "",
  ];
  fs.writeFileSync("go-live-report.md", lines.join("\n"));
  console.log("\nSaved go-live-report.md");
}

// ---------- Run it ----------

async function main() {
  if (!API_KEY) {
    console.error("Missing LINEAR_API_KEY. See the README for how to create and set one.");
    process.exit(1);
  }
  const ws = await getWorkspace();
  printReport(ws.organization.name, runChecks(ws));
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Health check failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runChecks };
