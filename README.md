# Linear Go-Live Health Check

A small, read-only tool that scans a Linear workspace and flags the setup gaps that tend to hurt adoption after go-live.

## Why I built this

I spent 15+ years onboarding enterprise clients and new hires. The pattern was always the same: the launch looks fine on day one, then adoption stalls because of small gaps nobody checked. No owner on the work, no priorities, half the team never invited, nothing to start with.

This tool runs that checklist automatically so a team (or the person helping them onboard) can see what to fix before go-live instead of after.

## What it checks

| Area | Check | Why it matters |
| --- | --- | --- |
| People | More than one active user | A workspace nobody was invited to can't be adopted |
| Teams | Each team has 2+ members | Teams of 0 or 1 usually mean setup isn't finished |
| Teams | Each team has issues | An empty team gives people nothing to start with |
| Teams | Cycles on or off (info) | Worth confirming the choice was intentional |
| Labels | A shared label set exists | Keeps triage and reporting consistent |
| Projects | Active projects have a lead | Work without an owner drifts |
| Projects | Active projects have a target date | Dates make progress visible |
| Issues | Open issues have assignees (75%+) | Ownership is the first sign of real adoption |
| Issues | Open issues have a priority (75%+) | Priority is what makes the backlog usable |

The result is a readiness score, a list of PASS / WARN / INFO items in the terminal, and a saved `go-live-report.md`.

## Example output

```
Linear Go-Live Health Check: Acme
Readiness score: 67% (6 of 9 checks passed)

[PASS] People: 12 active users.
[PASS] Team Engineering (ENG): 8 members.
[WARN] Team Design (DES): Has only 1 member.
[PASS] Labels: Labels are set up.
[WARN] Projects: 2 active project(s) have no lead: Q1 Launch, Docs refresh
...
```

## Real result

I ran it on my own workspace, fixed what it flagged, and ran it again: **29% to 86%** in one pass.

**Before**

![Before](before.png)

**After**

![After](after.png)

## How to run it

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. In Linear, create a personal API key (Settings, then Security & access, then Personal API keys).
3. Download this repo, open a terminal in its folder, and run:

**Mac / Linux**
```
LINEAR_API_KEY=your_key_here node healthcheck.js
```

**Windows (PowerShell)**
```
$env:LINEAR_API_KEY="your_key_here"; node healthcheck.js
```

No install step and no dependencies.

## Safety

- Read-only: it only runs queries and never creates, edits, or deletes anything.
- Your API key is read from your environment and is never saved or sent anywhere except Linear's API.

## How I built it

Built with Node.js and the [Linear GraphQL API](https://linear.app/developers), with AI as a pair programmer. Ideas and feedback welcome.
