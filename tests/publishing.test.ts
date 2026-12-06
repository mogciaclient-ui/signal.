import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, State } from "../lib/model";
import { runPublish, PublishingServices } from "../lib/jobs";
function setup() {
  const state = seed();
  const post = state.posts[0];
  post.scheduledAt = new Date(Date.now() - 1000).toISOString();
  let calls = 0;
  const a: Actor = {
    workspaceId: DEMO_WORKSPACE,
    subject: "scheduler",
    role: "owner",
    system: true,
  };
  const services: PublishingServices = {
    async store<T>(
      _actor: Actor,
      _mutate: boolean,
      operation: (s: State) => T | Promise<T>,
    ) {
      return operation(state);
    },
    async checkLimit() {},
    adapter: {
      platform: "instagram",
      capabilities() {
        return [];
      },
      async createContainer() {
        return "container-1";
      },
      async containerStatus() {
        return { id: "container-1", status_code: "FINISHED" };
      },
      async publish() {
        calls++;
        return { id: "external-1" };
      },
    },
  };
  return { state, post, a, services, calls: () => calls };
}
test("simultaneous task deliveries and later redelivery publish once", async () => {
  const f = setup();
  const outcomes = await Promise.allSettled([
    runPublish(f.a, f.post.id, f.services),
    runPublish(f.a, f.post.id, f.services),
  ]);
  assert.equal(f.calls(), 1);
  assert.equal(f.post.status, "published");
  assert.equal(f.post.externalId, "external-1");
  assert.equal(outcomes.filter((o) => o.status === "rejected").length, 1);
  await runPublish(f.a, f.post.id, f.services);
  assert.equal(f.calls(), 1);
});
test("lost publish response persists marker and blocks another publication", async () => {
  const f = setup();
  let calls = 0;
  f.services.adapter.publish = async () => {
    calls++;
    throw new Error("network timeout");
  };
  await runPublish(f.a, f.post.id, f.services);
  assert.equal(f.post.status, "failed");
  assert.ok(f.post.publishRequestedAt);
  await runPublish(f.a, f.post.id, f.services);
  assert.equal(calls, 1);
});
test("processing container is reused on retry, never recreated", async () => {
  const f = setup();
  let containers = 0;
  f.services.adapter.createContainer = async () => {
    containers++;
    return "existing";
  };
  f.services.adapter.containerStatus = async () => ({
    id: "existing",
    status_code: "IN_PROGRESS",
  });
  await assert.rejects(runPublish(f.a, f.post.id, f.services));
  assert.equal(f.post.status, "scheduled");
  f.post.scheduledAt = new Date(Date.now() - 1000).toISOString();
  f.services.adapter.containerStatus = async () => ({
    id: "existing",
    status_code: "FINISHED",
  });
  await runPublish(f.a, f.post.id, f.services);
  assert.equal(containers, 1);
  assert.equal(f.calls(), 1);
});

test("Cloud Tasks never truncates the requested instant to an earlier second", async () => {
  const { CloudTasksClient } = await import("@google-cloud/tasks");
  const { enqueue } = await import("../lib/jobs");
  const prototype = CloudTasksClient.prototype as unknown as {
    createTask: (request: unknown) => Promise<unknown>;
  };
  const original = prototype.createTask;
  const environment = { ...process.env };
  let captured: { task: { scheduleTime: { seconds: number; nanos: number } } };
  prototype.createTask = async (request) => {
    captured = request as typeof captured;
    return [{}];
  };
  Object.assign(process.env, {
    SIGNAL_DEMO: "0",
    GOOGLE_CLOUD_PROJECT: "test-project",
    TASKS_LOCATION: "asia-northeast1",
    TASKS_QUEUE: "test-queue",
    APP_URL: "https://test.example",
    JOB_SERVICE_ACCOUNT: "jobs@test.example",
    JOB_AUDIENCE: "https://test.example",
  });
  try {
    for (const instant of [
      "2026-12-04T00:00:00.001Z",
      "2026-12-04T00:00:00.754Z",
      "2026-12-04T23:59:59.999Z",
    ]) {
      await enqueue("workspace", "post", 1, instant);
      const scheduledMs =
        captured!.task.scheduleTime.seconds * 1000 +
        captured!.task.scheduleTime.nanos / 1_000_000;
      assert.equal(
        scheduledMs,
        Date.parse(instant),
        "an early delivery would be rejected and delay publication until retry",
      );
    }
  } finally {
    prototype.createTask = original;
    for (const key of Object.keys(process.env))
      if (!(key in environment)) delete process.env[key];
    Object.assign(process.env, environment);
  }
});

test('a pause and resume during container preparation cannot publish the old reservation',async()=>{
 const f=setup();f.post.contractEpoch='old-epoch';
 f.services.adapter.containerStatus=async()=>{
  f.post.status='draft';f.post.version++;f.post.contractEpoch='new-epoch';
  return {id:'container-1',status_code:'FINISHED'};
 };
 await runPublish(f.a,f.post.id,f.services);
 assert.equal(f.calls(),0);assert.notEqual(f.post.status,'published');
});
