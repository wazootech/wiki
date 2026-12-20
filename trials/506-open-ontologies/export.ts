/**
 * Synthetic graph export for issue #506 trial.
 *
 * Exports a small in-memory "Twins-shaped" graph snapshot as Turtle.
 * No real stored graph is touched and no personal data is included.
 *
 * Usage:
 *   bun run trials/506-open-ontologies/export.ts > trials/506-open-ontologies/fixture.ttl
 */

type Fact = {
  id: string;
  type: string;
  label: string;
  props: Record<string, string | number | boolean>;
};

const EX = "https://example.invalid/twins/";
const TWIN = "https://wazoo.dev/twins#";

const facts: Fact[] = [
  {
    id: "person-alex",
    type: "Person",
    label: "Alex Example",
    props: {
      "twin:name": '"Alex Example"',
      "twin:role": '"Engineer"',
      "twin:contact": '"alex@example.invalid"',
      "twin:relationship": '"colleague"',
      "twin:org": `ex:org-acme`,
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "org-acme",
    type: "Organization",
    label: "Acme Co",
    props: {
      "twin:name": '"Acme Co"',
      "twin:orgType": '"company"',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "commitment-1",
    type: "Commitment",
    label: "Send weekly report",
    props: {
      "twin:description": '"Send the weekly status report to the team."',
      "twin:status": '"open"',
      "twin:owner": "ex:person-alex",
      "twin:nextAction": '"Draft report"',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T10:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "deadline-1",
    type: "Deadline",
    label: "Report due",
    props: {
      "twin:description": '"Weekly report deadline."',
      "twin:due": '"2026-10-03T17:00:00Z"^^xsd:dateTime',
      "twin:consequence": '"Team misses status update."',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T10:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "task-1",
    type: "Task",
    label: "Prepare agenda",
    props: {
      "twin:description": '"Prepare agenda for planning meeting."',
      "twin:status": '"open"',
      "twin:owner": "ex:person-alex",
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T10:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "thread-1",
    type: "Thread",
    label: "Planning thread",
    props: {
      "twin:channel": '"email"',
      "twin:participants": '"alex@example.invalid, team@example.invalid"',
      "twin:lastMessage": '"msg-001"',
      "twin:needsReply": "true",
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T11:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "decision-1",
    type: "Decision",
    label: "Use weekly cadence",
    props: {
      "twin:description": '"Adopt a weekly planning cadence."',
      "twin:decidedAt": '"2026-09-30T15:00:00Z"^^xsd:dateTime',
      "twin:rationale": '"Keeps work visible."',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-09-30T16:00:00Z"^^xsd:dateTime',
      "twin:blame": '"owner"',
    },
  },
  {
    id: "event-1",
    type: "Event",
    label: "Planning meeting",
    props: {
      "twin:start": '"2026-10-03T16:00:00Z"^^xsd:dateTime',
      "twin:end": '"2026-10-03T16:30:00Z"^^xsd:dateTime',
      "twin:kind": '"meeting"',
      "twin:attendees": '"alex@example.invalid"',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "opportunity-1",
    type: "Opportunity",
    label: "Example partnership",
    props: {
      "twin:name": '"Example partnership"',
      "twin:stage": '"exploring"',
      "twin:description": '"Fictional partnership opportunity."',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "run-1",
    type: "Run",
    label: "Morning brief run",
    props: {
      "twin:agent": '"briefing"',
      "twin:task": '"morning-brief"',
      "twin:started": '"2026-10-02T07:30:00Z"^^xsd:dateTime',
      "twin:ended": '"2026-10-02T07:31:00Z"^^xsd:dateTime',
      "twin:outcome": '"ok"',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T07:31:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "action-1",
    type: "Action",
    label: "Drafted brief",
    props: {
      "twin:actor": '"briefing"',
      "twin:actionType": '"draft"',
      "twin:target": '"brief:morning"',
      "twin:at": '"2026-10-02T07:30:30Z"^^xsd:dateTime',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T07:31:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "approval-1",
    type: "Approval",
    label: "Approval for draft send",
    props: {
      "twin:description": '"Approve sending the drafted brief."',
      "twin:approvedBy": '"owner"',
      "twin:approvalDecision": '"approved"',
      "twin:at": '"2026-10-02T07:35:00Z"^^xsd:dateTime',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-02T07:35:00Z"^^xsd:dateTime',
      "twin:blame": '"owner"',
    },
  },
  {
    id: "procedure-1",
    type: "Procedure",
    label: "Weekly report procedure",
    props: {
      "twin:name": '"Weekly report procedure"',
      "twin:description": '"Steps for preparing the weekly report."',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
  {
    id: "step-1",
    type: "ProcedureStep",
    label: "Collect updates",
    props: {
      "twin:procedure": "ex:procedure-1",
      "twin:stepIndex": "1",
      "twin:precondition": '"Week has activity."',
      "twin:expectedOutcome": '"Updates collected."',
      "twin:source": '"fixture:synthetic"',
      "twin:retrievedAt": '"2026-10-01T09:00:00Z"^^xsd:dateTime',
      "twin:blame": '"twin"',
    },
  },
];

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function main() {
  const lines: string[] = [];
  lines.push("@prefix rdf:  <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .");
  lines.push("@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .");
  lines.push("@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .");
  lines.push(`@prefix twin: <${TWIN}> .`);
  lines.push(`@prefix ex:   <${EX}> .`);
  lines.push("");
  lines.push("# Synthetic fixture graph for open-ontologies trial (issue #506).");
  lines.push("# NO personal data. Names/orgs/events are fictional.");
  lines.push("# Each node carries rdfs:label and provenance (source, retrievedAt, blame).");
  lines.push("");
  for (const f of facts) {
    lines.push(`ex:${f.id} a twin:${f.type} ;`);
    lines.push(`  rdfs:label "${esc(f.label)}" ;`);
    const entries = Object.entries(f.props);
    entries.forEach(([k, v], i) => {
      const semi = i === entries.length - 1 ? " ." : " ;";
      lines.push(`  ${k} ${v}${semi}`);
    });
    lines.push("");
  }
  // Summary for stderr so callers can record counts.
  console.error(`exported facts=${facts.length}`);
  console.log(lines.join("\n"));
}

main();
