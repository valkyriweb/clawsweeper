import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { automergeJobPath, renderAutomergeJob } from "../../dist/repair/comment-router-core.js";
import { appendLedger, readLedger, writeLedger } from "../../dist/repair/comment-router-utils.js";
import { lifecycleReplayReason } from "../../dist/repair/pr-lifecycle.js";
const root = path.resolve(import.meta.dirname, "../..");
const repo = "valkyriweb/openclaw-claude",
  sha = "a".repeat(40),
  base = "b".repeat(40);
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-router-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, "dist"), path.join(dir, "dist"), { recursive: true });
  fs.cpSync(path.join(root, "config"), path.join(dir, "config"), { recursive: true });
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"));
  fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
  fs.mkdirSync(path.join(dir, "bin"));
  const state = {
    repo,
    sha,
    base,
    phase: "completed",
    runnerEvent: false,
    missingEventPath: false,
    verdict: "fail",
    run: "42",
    labels: ["clawsweeper:autofix"],
    otherLabels: ["clawsweeper:automerge"],
    files: [{ filename: "docs/guide.md" }],
    classification: "actionable",
    calls: [],
    fetches: [],
  };
  fs.writeFileSync(
    path.join(dir, "preload.mjs"),
    `import fs from 'node:fs';globalThis.fetch=async(url,options)=>{const file=process.env.FIXTURE;const s=JSON.parse(fs.readFileSync(file));s.fetches.push(url);fs.writeFileSync(file,JSON.stringify(s));return Response.json(s.classifierFailure?{}:url.endsWith('/messages')?{model:'claude-sonnet-5',content:[{type:'text',text:JSON.stringify({classification:s.classification})}]}:{model:'jev-1.13.0',answers:{route:{type:'choice',choice:s.fallback?'unknown':s.classification,confidence:0.5}}});};`,
  );
  fs.writeFileSync(
    path.join(dir, "bin/gh"),
    `#!/usr/bin/env node
import fs from 'node:fs';import path from 'node:path';const file=process.env.FIXTURE,s=JSON.parse(fs.readFileSync(file)),a=process.argv.slice(2);s.calls.push(a);
const save=()=>{const tmp=file+'.'+process.pid;fs.writeFileSync(tmp,JSON.stringify(s));fs.renameSync(tmp,file);},out=x=>console.log(JSON.stringify(x)),paged=x=>out(a.includes('--slurp')?[x]:x);save();
const identity={version:1,target_repo:s.repo,item_number:2,head_sha:s.sha,source_run_id:s.run,source_run_attempt:1};
if(a[0]==='run'&&a[1]==='download'){fs.writeFileSync(path.join(a[a.indexOf('--dir')+1],'lifecycle.json'),JSON.stringify({...identity,phase:s.phase,verdict:s.verdict,comment_id:9}));}
else if(a[0]==='run'&&a[1]==='list')out([]);
else if(a[0]==='label')out({});
else if(a[0]==='workflow'&&a[1]==='run'&&s.dispatchError){console.error(s.dispatchError);process.exit(1);}
else if(a[0]==='workflow'&&a[1]==='run')console.log('https://github.com/valkyriweb/clawsweeper/actions/runs/123');
else if(a[0]==='issue'&&a[1]==='edit'){const key=a[2]==='3'?'otherLabels':'labels';for(let i=0;i<a.length;i++){if(a[i]==='--add-label')s[key].push(a[++i]);else if(a[i]==='--remove-label'){const removed=a[++i].split(',');s[key]=s[key].filter(x=>!removed.includes(x));}}s[key]=[...new Set(s[key])];save();out({});}
else if(a[0]==='pr'&&a[1]==='merge'){
 if(s.conflict){console.error('Merge conflict (mergePullRequest)');process.exit(1);}
 out({});
}
else if(a[0]==='pr'&&a[1]==='view'){const fresh=a[a.indexOf('--json')+1]==='state,headRefOid,labels,files';out({state:s.closed?'CLOSED':'OPEN',headRefOid:fresh&&s.moved?'c'.repeat(40):s.sha,headRefName:'docs-fix',author:{login:'owner'},baseRefName:'main',title:'Docs repair',body:'',labels:(fresh&&s.revoked?[]:s.labels).map(name=>({name})),files:s.files,commits:[],mergeable:'MERGEABLE',mergeStateStatus:'CLEAN',statusCheckRollup:[{name:'CI',status:'COMPLETED',conclusion:s.failed?'FAILURE':'SUCCESS'}],url:'https://github.com/'+s.repo+'/pull/2'});}
else if(a[0]==='api'){
 const p=a.find(x=>x.startsWith('repos/'))||a[1];
 if(p.includes('/actions/workflows/')&&p.includes('/runs?')&&process.env.GH_TOKEN!=='engine-fixture'){console.error('HTTP 404: Not Found');process.exit(1);}
 if(p==='user')out({login:'clawsweeper[bot]'});
 else if(p.includes('/actions/runs/')&&p.includes('/attempts/'))out({id:Number(s.run),run_attempt:1,repository:{full_name:s.repo},path:'.github/workflows/pi-pr-review.yml',event:s.sourceEvent||'pull_request_target',status:'completed',head_sha:s.base,run_started_at:'2026-09-22T00:00:00Z'});
 else if(p.includes('/artifacts'))out({artifacts:[{name:'pi-pr-review-lifecycle-'+s.phase+'-1',size_in_bytes:100}]});
 else if(p.includes('/pulls?state=open'))out(s.openPulls===false?[]:[{number:2,state:'open',head:{sha:s.sha}}]);
 else if(p.endsWith('/pulls/2'))out({number:2,state:s.closed?'closed':'open',head:{sha:s.sha},base:{ref:'main',sha:s.base,repo:{full_name:s.repo}}});
 else if(p.includes('/pulls/2/files'))paged(s.files);
 else if(p.includes('/collaborators/'))out({permission:p.includes('/reader/')?'read':'write'});
 else if(p.includes('/issues/comments?'))paged(s.comments||[]);
 else if(p.includes('/issues?state=open'))paged(s.sweep&&s.labels.includes(new URLSearchParams(p.split('?')[1]).get('labels'))?[{number:2}]:[]);
 else if(p.includes('/reactions'))out([]);
 else if(p.includes('/issues/comments/'))out({id:9,issue_url:'https://api.github.com/repos/'+s.repo+'/issues/2',user:{login:'github-actions[bot]'},created_at:'2026-09-22T00:01:00Z',updated_at:'2026-09-22T00:01:00Z',body:'<!-- pi-pr-review-lifecycle:'+JSON.stringify({...identity,verdict:s.verdict})+' -->\\nFix broken docs link.'});
 else if(p.includes('/check-runs'))out({check_runs:[{name:'pi-pr-review/verdict',head_sha:s.sha,app:{slug:'github-actions'},status:'completed',conclusion:s.verdict==='pass'?'success':'failure',external_id:'pi-pr-review:'+s.run+':1',details_url:'https://github.com/'+s.repo+'/actions/runs/'+s.run+'/attempts/1'}]});
 else if(p.endsWith('/issues/3'))out({number:3,state:'open',labels:s.otherLabels.map(name=>({name}))});
 else if(p.endsWith('/issues/2'))out({number:2,state:'open',pull_request:{url:'fixture'},labels:s.labels.map(name=>({name}))});
 else if(p.includes('/comments')&&a.includes('--method')){
   if(s.failStopReply&&p.endsWith('/issues/3/comments')){console.error('HTTP 403: Forbidden');process.exit(1);}
   const {body}=JSON.parse(fs.readFileSync(a[a.indexOf('--input')+1]));
   (s.priorComments??=[]).push({id:10,user:{login:'clawsweeper[bot]'},body});save();out({id:10});
 }
 else if(s.stale&&p.includes('/issues/2/comments')&&(fs.appendFileSync(file+'.reads','x'),fs.statSync(file+'.reads').size<=(s.sweep?2:1)))paged([]);
 else if(p.includes('/issues/2/comments'))paged([...(s.comments||[]),...(s.priorComments||[]),{id:9,user:{login:'github-actions[bot]'},body:'<!-- pi-pr-review-lifecycle:'+JSON.stringify({...identity,verdict:s.verdict})+' -->\\nFix broken docs link.'}]);
 else if(p.includes('/comments'))paged([]);
 else if(p.endsWith('/dispatches'))out({});
 else if(p.includes('/actions/'))out(a.includes('--jq')?[]:{workflow_runs:[],runners:[]});
 else {console.error('UNHANDLED '+JSON.stringify(a));process.exit(1);}
}else{console.error('UNHANDLED '+JSON.stringify(a));process.exit(1);}
`,
  );
  fs.chmodSync(path.join(dir, "bin/gh"), 0o755);
  const job = path.join(dir, automergeJobPath(repo, 2));
  fs.mkdirSync(path.dirname(job), { recursive: true });
  fs.writeFileSync(
    job,
    renderAutomergeJob({
      repo,
      issueNumber: 2,
      title: "Docs repair",
      repairMode: "autofix",
      author: "owner",
      authorId: 1,
      commentUrl: "https://github.com/fixture",
    }),
  );
  function run(overrides = {}) {
    Object.assign(state, overrides);
    state.calls = [];
    state.fetches = [];
    fs.rmSync(path.join(dir, "fixture.json.reads"), { force: true });
    fs.writeFileSync(path.join(dir, "fixture.json"), JSON.stringify(state));
    fs.writeFileSync(
      path.join(dir, "event.json"),
      JSON.stringify({
        action: "clawsweeper_review_lifecycle",
        client_payload: {
          target_repo: repo,
          item_number: 2,
          head_sha: state.sha,
          source_run_id: state.run,
          source_run_attempt: 1,
          phase: state.phase,
          comment_id: "9",
        },
      }),
    );
    const eventArgs =
      state.comments || state.lifecycleOnly || state.runnerEvent
        ? []
        : ["--lifecycle-event", path.join(dir, "event.json")];
    const child = spawnSync(
      process.execPath,
      [
        "--import",
        path.join(dir, "preload.mjs"),
        path.join(dir, "dist/repair/comment-router.js"),
        "--repo",
        state.repo,
        ...eventArgs,
        ...(state.execute === false ? [] : ["--execute"]),
      ],
      {
        cwd: dir,
        encoding: "utf8",
        timeout: 20000,
        env: {
          ...process.env,
          PATH: `${dir}/bin:${process.env.PATH}`,
          FIXTURE: path.join(dir, "fixture.json"),
          CLAWSWEEPER_REPO: "valkyriweb/clawsweeper",
          GH_TOKEN: "target-fixture",
          CLAWSWEEPER_DISPATCH_TOKEN: state.dispatchToken ?? "engine-fixture",
          CLAWROUTER_API_KEY: "fixture",
          CLAWSWEEPER_ALLOW_REPAIR: state.allowRepair ?? "1",
          CLAWSWEEPER_ALLOW_MERGE: state.allowMerge ?? "0",
          CLAWSWEEPER_TRUSTED_BOTS: "clawsweeper[bot]",
          CLAWSWEEPER_COMMENT_ROUTER_MAX_LIVE_WORKERS: "100",
          CLAWSWEEPER_LIFECYCLE_EVENT: "",
          CLAWSWEEPER_LIFECYCLE_DISPATCH: state.runnerEvent ? "true" : "false",
          GITHUB_EVENT_PATH: state.missingEventPath ? "" : path.join(dir, "event.json"),
          CLAWSWEEPER_LIFECYCLE_ONLY: state.lifecycleOnly ? "true" : "false",
        },
      },
    );
    Object.assign(state, JSON.parse(fs.readFileSync(path.join(dir, "fixture.json"), "utf8")));
    state.stderr = child.stderr;
    if (state.expectFailure) assert.notEqual(child.status, 0, child.stderr || child.stdout);
    else assert.equal(child.status, 0, child.stderr || child.error?.message || child.stdout);
    const report = JSON.parse(child.stdout);
    return state.fullReport ? report : report.commands[0];
  }
  return { dir, state, run };
}
test("router resolves native dispatch from runner event path and rejects a missing path", (t) => {
  const f = fixture(t);
  assert.equal(f.run({ phase: "started", runnerEvent: true }).lifecycle_state, "agent:reviewing");
  assert.throws(
    () => f.run({ missingEventPath: true }),
    /native Pi lifecycle dispatch requires GITHUB_EVENT_PATH/,
  );
});
test("router requires an engine token for engine capacity, never a target fallback", (t) => {
  const f = fixture(t);
  assert.throws(() => f.run({ dispatchToken: "  " }), /CLAWSWEEPER_DISPATCH_TOKEN is required/);
  assert.throws(() => f.run({ dispatchToken: "target-fixture" }), /HTTP 404: Not Found/);
});

test("router executes review -> repair -> new head pass and ignores replay", (t) => {
  const f = fixture(t);
  assert.equal(f.run({ phase: "started" }).lifecycle_state, "agent:reviewing");
  const repaired = f.run({ phase: "completed" });
  assert.equal(repaired.lifecycle_state, "agent:fixing");
  assert.ok(
    f.state.calls.some(
      (a) =>
        a[0] === "workflow" &&
        a.includes(`expected_head_sha=${sha}`) &&
        a.includes("expected_pr_number=2"),
    ),
  );
  assert.equal(f.run().status, "skipped");
  assert.equal(f.run({ phase: "started" }).status, "skipped");
  assert.equal(f.state.fetches.length, 0);
  assert.equal(
    f.run({ phase: "completed", run: "43", sha: "c".repeat(40), verdict: "pass" }).lifecycle_state,
    "agent:review-passed",
  );
  assert.ok(f.state.labels.includes("clawsweeper:autofix"));
  assert.equal(f.state.labels.includes("agent:fixing"), false);
});
const workerOffNotice =
  "Automatic repairs are switched off at the moment. Nothing was changed. Please ask again when they are back on.";

function request(id, command) {
  return {
    id,
    issue_url: "https://api.github.com/repos/valkyriweb/clawsweeper/issues/2",
    user: { login: "owner" },
    author_association: "OWNER",
    updated_at: "2026-09-22T00:01:00Z",
    body: `/clawsweeper ${command}`,
  };
}

function noStart(f) {
  assert.equal(
    f.state.calls.some((a) => a[0] === "workflow"),
    false,
  );
  assert.equal(
    f.state.calls.flat().some((x) => x.includes("/runs?")),
    false,
  );
}

const engine = "valkyriweb/clawsweeper";
function passVerdict(id) {
  return {
    ...request(id, ""),
    user: { login: "clawsweeper[bot]" },
    body: `<!-- clawsweeper-verdict:pass sha=${sha} -->`,
  };
}

function assertStopped(f) {
  assert.ok(f.state.labels.includes("clawsweeper:human-review"));
  assert.ok(!f.state.labels.includes("clawsweeper:autofix"));
  assert.ok(!f.state.labels.includes("clawsweeper:automerge"));
  assert.ok(!f.state.calls.some((a) => a[0] === "pr" && a[1] === "merge"));
}

for (const [name, comments] of [
  ["alone", [request(1, "stop")]],
  ["before merge", [request(1, "stop"), passVerdict(2)]],
  ["after merge request", [passVerdict(1), request(2, "stop")]],
  ["after repair request", [request(1, "fix ci"), request(2, "stop")]],
  ["with a simultaneous opt-in", [request(1, "stop"), request(2, "autofix")]],
]) {
  test(`authorized stop ${name} takes precedence on the same item`, (t) => {
    const f = fixture(t);
    const report = f.run({
      repo: engine,
      allowMerge: "1",
      labels: ["clawsweeper:automerge"],
      dispatchToken: " ",
      fullReport: true,
      comments,
    });
    assert.equal(report.commands.length, comments.length);
    assert.equal(report.commands.find((c) => c.intent === "stop").status, "executed");
    noStart(f);
    assertStopped(f);
  });
}

for (const intent of ["fix ci", "autofix", "automerge"]) {
  for (const newer of [false, true]) {
    test(`stop timing: ${intent} ${newer ? "after" : "before"} a stop`, (t) => {
      const f = fixture(t);
      const stop = request(1, "stop");
      const start = {
        ...request(2, intent),
        updated_at: newer ? "2026-09-22T00:02:00Z" : "2026-09-22T00:00:00Z",
      };
      const report = f.run({
        repo: engine,
        labels: [intent === "autofix" ? "clawsweeper:automerge" : "clawsweeper:autofix"],
        comments: newer ? [stop, start] : [start, stop],
        fullReport: true,
      });
      const command = report.commands.find((c) => c.comment_id === "2");
      assert.equal(command.status, newer ? "deferred" : "skipped");
      assertStopped(f);
      noStart(f);
      const saved = readLedger(path.join(f.dir, "results/comment-router.json"));
      assert.equal(
        saved.commands.some((c) => c.comment_id === "2"),
        !newer,
      );
      if (newer) {
        const next = f.run();
        const resumed = next.commands.find((c) => c.comment_id === "2");
        assert.notEqual(resumed.reason, "comment version already processed in ledger");
        assert.equal(resumed.status, "executed");
      }
    });
  }
}

test("stop reply failure is logged without blocking another item's merge or replaying the stop", (t) => {
  const f = fixture(t);
  const stop = {
    ...request(2, "stop"),
    issue_url: `https://api.github.com/repos/${engine}/issues/3`,
  };
  const report = f.run({
    repo: engine,
    labels: ["clawsweeper:automerge"],
    comments: [passVerdict(1), stop],
    failStopReply: true,
    allowMerge: "1",
    fullReport: true,
  });
  assert.equal(report.commands.find((c) => c.intent === "stop").status, "executed");
  assert.ok(f.state.calls.some((a) => a[0] === "pr" && a[1] === "merge"));
  assert.match(f.state.stderr, /stop applied.*reply failed/i);
  f.run();
  assert.ok(!f.state.calls.some((a) => a[0] === "issue" && a[1] === "edit"));
  assert.doesNotMatch(f.state.stderr, /reply failed/i);
});

test("unauthorized stop cannot pause a merge", (t) => {
  const f = fixture(t);
  const report = f.run({
    repo: engine,
    allowMerge: "1",
    labels: ["clawsweeper:automerge"],
    fullReport: true,
    comments: [
      { ...request(1, "stop"), user: { login: "reader" }, author_association: "NONE" },
      passVerdict(2),
    ],
  });
  assert.equal(report.commands.find((c) => c.intent === "stop").status, "ignored");
  assert.ok(!f.state.labels.includes("clawsweeper:human-review"));
  assert.ok(f.state.calls.some((a) => a[0] === "pr" && a[1] === "merge"));
});

for (const [name, other, token, failure] of [
  ["merge", passVerdict(1), " ", /CLAWSWEEPER_DISPATCH_TOKEN is required/],
  ["repair", request(1, "fix ci"), "target-fixture", /HTTP 404: Not Found/],
]) {
  test(`authorized stop survives a capacity error on another item's ${name} without replay`, (t) => {
    const f = fixture(t);
    const stop = {
      ...request(2, "stop"),
      issue_url: `https://api.github.com/repos/${engine}/issues/3`,
    };
    const configPath = path.join(f.dir, "config/target-repositories.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.repositories.find((p) => p.target_repo === engine).pi_review_lifecycle = true;
    fs.writeFileSync(configPath, JSON.stringify(config));
    writeLedger(path.join(f.dir, "results/comment-router.json"), {
      commands: [],
      lifecycle_discovery_pages: { [engine]: 3 },
    });
    const run = () =>
      f.run({
        repo: engine,
        openPulls: false,
        allowMerge: "1",
        labels: ["clawsweeper:automerge"],
        comments: [other, stop],
        dispatchToken: token,
      });
    assert.throws(run, failure);
    assert.ok(f.state.otherLabels.includes("clawsweeper:human-review"));
    assert.ok(!f.state.otherLabels.includes("clawsweeper:automerge"));
    assert.ok(!f.state.calls.some((a) => a[0] === "pr" && a[1] === "merge"));
    assert.ok(f.state.calls.some((a) => a[0] === "issue" && a[1] === "edit" && a[2] === "3"));
    const saved = readLedger(path.join(f.dir, "results/comment-router.json"));
    assert.equal(saved.lifecycle_discovery_pages[engine], 3);
    assert.ok(
      f.state.calls
        .flat()
        .some((arg) => arg.includes("/pulls?state=open") && arg.endsWith("&page=3")),
    );
    assert.deepEqual(
      saved.commands.map((c) => [c.intent, c.status]),
      [["stop", "executed"]],
    );
    assert.throws(run, failure);
    assert.ok(!f.state.calls.some((a) => a[0] === "issue" && a[1] === "edit"));
    assert.ok(!f.state.calls.some((a) => a[0] === "workflow"));
  });
}

test("disabled worker finishes comments before opt-in and still applies stop", (t) => {
  const f = fixture(t);
  const report = f.run({
    fullReport: true,
    repo: "valkyriweb/clawsweeper",
    allowRepair: "0",
    comments: [1, 2, 3, 4].map((id) => request(id, "fix ci")).concat(request(5, "stop")),
  });
  noStart(f);
  assert.equal(report.commands.filter((c) => c.status === "blocked").length, 4);
  assert.equal(report.commands.find((c) => c.intent === "stop").status, "executed");
  assert.equal(f.state.labels.includes("clawsweeper:human-review"), true);
  assert.equal(f.state.labels.includes("clawsweeper:autofix"), false);
  assert.equal(
    f.state.calls.flat().some((x) => x.endsWith("repair-cluster-worker.yml")),
    false,
  );
  const notices = () => f.state.priorComments.filter((c) => c.body.endsWith(workerOffNotice));
  assert.equal(notices().length, 4);
  assert.deepEqual(
    readLedger(path.join(f.dir, "results/comment-router.json")).commands.map((c) => c.intent),
    ["stop"],
  );
  f.run();
  f.run({ allowRepair: "1" });
  noStart(f);
  assert.equal(notices().length, 4);
});

for (const sweep of [false, true]) {
  test(`disabled worker consumes ${sweep ? "label" : "comment"} opt-in without replay`, (t) => {
    const f = fixture(t);
    const command = f.run({
      repo: "valkyriweb/clawsweeper",
      allowRepair: "0",
      comments: sweep ? [] : [request(1, "autofix")],
      labels: sweep ? ["clawsweeper:autofix"] : [],
      sweep,
      failed: true,
    });
    assert.equal(command.status, "blocked");
    noStart(f);
    assert.equal(
      f.state.calls.some((a) => ["label", "issue"].includes(a[0])),
      false,
    );
    assert.equal(fs.existsSync(path.join(f.dir, automergeJobPath(f.state.repo, 2))), false);
    assert.equal(f.run().status, "skipped");
    // A racing router posted the reply after our initial comment read.
    assert.equal(f.run({ stale: true }).status, "blocked");
    assert.equal(
      f.state.calls.some((a) => a.includes("POST") || a.includes("PATCH")),
      false,
    );
    f.state.stale = false;
    assert.equal(f.run({ allowRepair: "1" }).status, "skipped");
    noStart(f);
    assert.equal(f.state.priorComments.length, 1);
    assert.ok(f.state.priorComments[0].body.endsWith(workerOffNotice));
  });
}

test("disabled lifecycle repair ends in human review, including after re-enable", (t) => {
  const f = fixture(t);
  const result = f.run({ allowRepair: "0" });
  assert.equal(result.status, "executed");
  assert.equal(result.lifecycle_state, "clawsweeper:human-review");
  assert.ok(f.state.labels.includes("clawsweeper:human-review"));
  noStart(f);
  assert.equal(f.run().status, "skipped");
  assert.equal(f.run({ allowRepair: "1", lifecycleOnly: true, fullReport: true }).actionable, 0);
  noStart(f);
  assert.equal(f.state.priorComments.length, 1);
  assert.match(f.state.priorComments[0].body, /Pi review needs human attention/);
});

for (const intent of ["autofix", "automerge"]) {
  test(`repair off leaves review-only ${intent} intact`, (t) => {
    const f = fixture(t);
    const result = f.run({
      repo: "valkyriweb/clawsweeper",
      allowRepair: "0",
      comments: [request(1, intent)],
      labels: [],
    });
    assert.equal(result.status, "executed");
    assert.ok(f.state.labels.includes(`clawsweeper:${intent}`));
    assert.ok(
      f.state.calls.some((a) => a.includes("POST") && a.some((x) => x.endsWith("/dispatches"))),
    );
    noStart(f);
  });
}

for (const allowMerge of ["0", "1", "conflict"]) {
  test(`passing verdict with repair off and merge ${allowMerge}`, (t) => {
    const f = fixture(t);
    const result = f.run({
      repo: "valkyriweb/clawsweeper",
      allowRepair: "0",
      allowMerge: allowMerge === "0" ? "0" : "1",
      conflict: allowMerge === "conflict",
      comments: [
        {
          ...request(1, ""),
          user: { login: "clawsweeper[bot]" },
          body: `<!-- clawsweeper-verdict:pass sha=${sha} -->`,
        },
      ],
      labels: ["clawsweeper:automerge"],
    });
    assert.equal(
      f.state.calls.some((a) => a[0] === "workflow"),
      false,
    );
    assert.equal(
      f.state.calls.some((a) => a[0] === "pr" && a[1] === "merge"),
      allowMerge !== "0",
    );
    if (allowMerge === "0") {
      assert.ok(f.state.labels.includes("clawsweeper:merge-ready"));
      assert.ok(f.state.labels.includes("clawsweeper:human-review"));
    } else if (allowMerge === "conflict") {
      assert.equal(result.status, "executed");
      assert.equal(result.actions.find((a) => a.action === "dispatch_repair").status, "blocked");
      assert.equal(fs.existsSync(path.join(f.dir, automergeJobPath(f.state.repo, 2))), false);
    } else assert.equal(result.actions.find((a) => a.action === "merge").status, "executed");
  });
}

for (const restorePause of [true, false]) {
  test(`refused needs-human merge repair stays consumed ${restorePause ? "after a human pauses again" : "when repairs resume immediately"}`, (t) => {
    const f = fixture(t);
    const target = "valkyriweb/clawsweeper";
    const pause = "clawsweeper:human-review";
    const mode = "clawsweeper:automerge";
    const bot = {
      ...request(1, ""),
      user: { login: "clawsweeper[bot]" },
      created_at: "2026-09-22T00:01:00Z",
      body: `**Next step before merge**\nNo repair lane is needed; maintainer action is to land this canonical fix.\n\n<!-- clawsweeper-verdict:needs-human sha=${sha} -->`,
    };
    writeLedger(path.join(f.dir, "results/comment-router.json"), {
      commands: [
        {
          repo: target,
          issue_number: 2,
          intent: "automerge",
          status: "executed",
          comment_updated_at: "2026-09-22T00:00:00Z",
          comment_version_key: "old",
          idempotency_key: "old",
          comment_id: "0",
        },
      ],
    });
    const result = f.run({
      repo: target,
      allowRepair: "0",
      comments: [bot],
      labels: restorePause ? [mode, pause] : [mode],
      failed: true,
    });
    assert.equal(result.intent, "clawsweeper_auto_merge");
    assert.equal(result.status, "executed");
    assert.equal(result.actions.find((a) => a.action === "dispatch_repair").status, "blocked");
    assert.equal(f.state.priorComments.length, 1);
    assert.deepEqual(f.state.labels, [mode]);
    if (restorePause) f.state.labels.push(pause);
    for (const allowRepair of restorePause ? ["0", "1"] : ["1", "1"]) {
      assert.equal(f.run({ allowRepair }).status, "skipped");
      assert.equal(f.state.priorComments.length, 1);
      assert.deepEqual(f.state.labels, restorePause ? [mode, pause] : [mode]);
      assert.equal(
        f.state.calls.some((a) => ["issue", "label", "workflow"].includes(a[0])),
        false,
      );
      assert.equal(fs.existsSync(path.join(f.dir, automergeJobPath(target, 2))), false);
    }
  });
}

test("repair enabled keeps worker refusal loud", (t) => {
  const f = fixture(t);
  assert.throws(
    () => f.run({ dispatchError: "HTTP 422: Workflow is disabled" }),
    /failed to dispatch .*HTTP 422: Workflow is disabled/,
  );
});

test("router guards revoke/moved heads and unsafe or unauthorized scopes before dispatch", (t) => {
  for (const scenario of [
    { revoked: true },
    { moved: true },
    { labels: [] },
    { files: [{ filename: "services/runtime.ts" }] },
    { classifierFailure: true },
    { labels: ["clawsweeper:autofix", "clawsweeper:human-review"] },
    { labels: ["clawsweeper:automerge"] },
  ]) {
    const f = fixture(t);
    const result = f.run(scenario);
    assert.ok(
      ["clawsweeper:human-review", undefined].includes(result.lifecycle_state) ||
        result.status === "skipped",
    );
    assert.equal(
      f.state.calls.some((a) => a[0] === "workflow"),
      false,
    );
    if (scenario.labels || scenario.files) assert.equal(f.state.fetches.length, 0);
  }
});
test("router does not repeat the owner notice while human-review stays applied", (t) => {
  const prior = {
    id: 8,
    user: { login: "clawsweeper[bot]" },
    body: `<!-- clawsweeper-pi-human:${repo}:2:${"d".repeat(40)}:41:1 -->\n### Pi review needs human attention`,
  };
  const posts = (f) =>
    f.state.calls.filter(
      (a) => a[0] === "api" && a.includes("POST") && a.some((x) => x.endsWith("/comments")),
    );
  const repeat = fixture(t);
  repeat.run({ labels: ["clawsweeper:human-review"], priorComments: [prior] });
  assert.equal(posts(repeat).length, 0);
  const cleared = fixture(t);
  cleared.run({ labels: [], priorComments: [prior] });
  assert.equal(posts(cleared).length, 1);
});
test("router applies existing repair cap and records native fallback audit", (t) => {
  const capped = fixture(t);
  fs.mkdirSync(path.join(capped.dir, "results"), { recursive: true });
  fs.writeFileSync(
    path.join(capped.dir, "results/comment-router.json"),
    JSON.stringify({
      commands: Array.from({ length: 2 }, (_, i) => ({
        idempotency_key: `prior-${i}`,
        repo,
        issue_number: 2,
        intent: "clawsweeper_auto_repair",
        status: "executed",
        target: { head_sha: sha },
      })),
    }),
  );
  assert.equal(capped.run().lifecycle_state, "clawsweeper:human-review");
  assert.equal(
    capped.state.calls.some((a) => a[0] === "workflow"),
    false,
  );
  assert.equal(capped.state.fetches.length, 0);
  const notice = capped.state.calls.find(
    (a) => a[0] === "api" && a.includes("POST") && a.some((x) => x.endsWith("/comments")),
  );
  assert.ok(notice);
  const body = JSON.parse(fs.readFileSync(notice[notice.indexOf("--input") + 1], "utf8")).body;
  assert.match(body, /Owner: @valkyriweb/);
  assert.match(body, /clawsweeper-pi-human:/);
  assert.match(body, /2 total time/);
  assert.equal(capped.run().status, "skipped");
  assert.equal(
    capped.state.calls.some((a) => a.includes("POST")),
    false,
  );
  const fallback = fixture(t);
  assert.equal(fallback.run({ fallback: true }).classification.source, "fallback");
  assert.equal(fallback.state.fetches.length, 2);
  const saved = readLedger(path.join(fallback.dir, "results/comment-router.json")).commands[0];
  assert.equal(saved.classification.attempts, 2);
  assert.equal(saved.source_run_id, "42");
});
test("lifecycle-only dry run calls the classifier from the router and fails closed when unresolved", (t) => {
  const dry = fixture(t);
  const report = dry.run({
    lifecycleOnly: true,
    execute: false,
    openPulls: false,
    fullReport: true,
  });
  assert.equal(report.commands.length, 0);
  assert.equal(report.execute, false);
  assert.equal(report.classifier_probe.source, "jev");
  assert.equal(report.classifier_probe.classification, "actionable");
  assert.equal(dry.state.fetches.length, 1);
  assert.equal(
    dry.state.calls.some((call) => ["workflow", "label", "issue"].includes(call[0])),
    false,
  );
  const real = fixture(t);
  const classified = real.run({ lifecycleOnly: true, execute: false, fullReport: true });
  assert.equal(classified.classifier_probe, undefined);
  assert.equal(classified.commands[0].classification.source, "jev");
  assert.equal(classified.commands[0].classification.classification, "actionable");
  assert.equal(real.state.fetches.length, 1);
  assert.equal(
    real.state.calls.some((call) => call[0] === "workflow"),
    false,
  );
  const failed = fixture(t);
  const unresolved = failed.run({
    lifecycleOnly: true,
    execute: false,
    openPulls: false,
    fullReport: true,
    expectFailure: true,
    classifierFailure: true,
  });
  assert.equal(unresolved.classifier_probe.source, "unresolved");
  assert.equal(unresolved.classifier_probe.classification, "unknown");
});
test("router rejects closed and untrusted runs and non-opted-in repositories without mutation", (t) => {
  for (const overrides of [{ closed: true }, { sourceEvent: "pull_request" }]) {
    const f = fixture(t);
    assert.throws(() => f.run(overrides));
    assert.equal(
      f.state.calls.some((a) => ["workflow", "label", "issue"].includes(a[0])),
      false,
    );
  }
  const f = fixture(t),
    configPath = path.join(f.dir, "config/target-repositories.json");
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  config.repositories.find((p) => p.target_repo === repo).pi_review_lifecycle = false;
  fs.writeFileSync(configPath, JSON.stringify(config));
  assert.equal(f.run().status, "skipped");
  assert.equal(f.state.fetches.length, 0);
  assert.equal(
    f.state.calls.some((a) => ["workflow", "label", "issue"].includes(a[0])),
    false,
  );
});
test("scheduled discovery recovers a missing first delivery and publishes before one dispatch", (t) => {
  const f = fixture(t);
  fs.unlinkSync(path.join(f.dir, automergeJobPath(repo, 2)));
  const waiting = f.run({ lifecycleOnly: true });
  assert.equal(waiting.status, "waiting");
  assert.equal(waiting.lifecycle_state, "agent:fix-requested");
  assert.equal(
    f.state.calls.some((a) => a[0] === "workflow"),
    false,
  );
  for (const args of [
    ["init", "-q"],
    ["add", "jobs", "results"],
    [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "publish recovery job and receipt",
    ],
  ]) {
    const result = spawnSync("git", args, { cwd: f.dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
  assert.equal(f.run().lifecycle_state, "agent:fixing");
  assert.equal(f.state.calls.filter((a) => a[0] === "workflow").length, 1);
  f.run();
  assert.equal(
    f.state.calls.some((a) => a[0] === "workflow"),
    false,
  );
  assert.equal(
    readLedger(path.join(f.dir, "results/comment-router.json")).lifecycle_discovery_pages[repo],
    1,
  );
});
test("scheduled discovery replaces a terminal old-head pass after both new notifications are missed", (t) => {
  const f = fixture(t);
  assert.equal(f.run({ verdict: "pass" }).lifecycle_state, "agent:review-passed");
  assert.equal(
    f.run({ lifecycleOnly: true, sha: "c".repeat(40), run: "43", verdict: "fail" }).lifecycle_state,
    "agent:fixing",
  );
  assert.equal(f.state.labels.includes("agent:review-passed"), false);
  assert.equal(f.state.calls.filter((a) => a[0] === "workflow").length, 1);
});

test("ledger roundtrip preserves audit and replay ordering", (t) => {
  const f = fixture(t),
    ledger = { commands: [] };
  const entry = {
    repo,
    issue_number: 2,
    idempotency_key: "fixture",
    status: "executed",
    automation_source: "pi_review_lifecycle",
    source_run_id: "42",
    source_run_attempt: 2,
    lifecycle_phase: "completed",
    lifecycle_state: "agent:fixing",
    expected_head_sha: sha,
    reason: "actionable",
    classification: {
      source: "fallback",
      model: "claude-sonnet-5",
      attempts: 2,
      classification: "actionable",
      diagnostics: ["Jev unresolved"],
    },
  };
  appendLedger(ledger, [entry]);
  const file = path.join(f.dir, "ledger.json");
  writeLedger(file, ledger);
  const saved = readLedger(file).commands[0];
  for (const key of [
    "lifecycle_state",
    "lifecycle_phase",
    "source_run_id",
    "source_run_attempt",
    "expected_head_sha",
    "reason",
    "classification",
  ])
    assert.deepEqual(saved[key], entry[key]);
  assert.ok(lifecycleReplayReason({ ...entry, lifecycle_phase: "started" }, [saved]));
  assert.equal(
    appendLedger(ledger, [
      { ...entry, status: "skipped", reason: "Pi lifecycle event already processed in ledger" },
    ]),
    false,
  );
  assert.equal(ledger.commands[0].status, "executed");
  const waiting = {
    ...entry,
    comment_version_key: "waiting-fixture",
    idempotency_key: "waiting-fixture",
    status: "waiting",
    lifecycle_state: "agent:fix-requested",
  };
  assert.equal(appendLedger(ledger, [waiting]), true);
  assert.equal(
    ledger.commands.find((c) => c.idempotency_key === "waiting-fixture").status,
    "waiting",
  );
});
