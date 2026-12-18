import * as catalogSearch from "../lib/events/catalogSearch.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import test from "node:test";
import * as requestBody from "../lib/security/requestBody.ts";
import ts from "typescript";

import * as policy from "../lib/content/mintUploadPolicy.ts";
import * as tickets from "../lib/content/mintUploadTicket.ts";
import * as mediaPolicy from "../lib/content/mediaPolicy.ts";
import { publishMint } from "../lib/content/publishMint.ts";
import * as cursors from "../lib/social/feedCursor.ts";
import * as continuum from "../lib/social/webFeedContinuum.ts";
import * as projection from "../lib/social/profileProjection.ts";
import * as ranking from "../lib/social/mintFeedRanking.ts";
import * as featured from "../lib/social/featuredPersonalization.ts";
import * as polls from "../lib/content/polls.ts";

const userId = "85a07f98-0a8e-41f9-825c-847c094f33da";
const requestId = "1218db39-aea3-43b7-b7b0-2391b734ab46";
const secret = "test-only-upload-manifest-secret";
const now = Date.parse("2026-09-27T12:00:00Z");
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const selected = [{ mimeType: "image/png", byteSize: png.length }];

test("signed upload manifests bind account, request, content declaration and expiry", () => {
  const issued = tickets.createMintUploadTicket(userId, requestId, selected, secret, now);
  const manifest = tickets.verifyMintUploadTicket(issued.ticket, userId, requestId, secret, now + 1);
  assert.equal(manifest.files[0].byteSize, png.length);
  assert.ok(manifest.files[0].storagePath.startsWith(`${userId}/${requestId}/`));
  assert.throws(() => tickets.verifyMintUploadTicket(issued.ticket, randomUUID(), requestId, secret, now));
  assert.throws(() => tickets.verifyMintUploadTicket(issued.ticket, userId, randomUUID(), secret, now));
  assert.throws(() => tickets.verifyMintUploadTicket(issued.ticket, userId, requestId, "another-key", now));
  assert.throws(() => tickets.verifyMintUploadTicket(issued.ticket, userId, requestId, secret, now + 2 * 60 * 60 * 1000));
  const [encoded, signature] = issued.ticket.split(".");
  const tampered = JSON.parse(Buffer.from(encoded, "base64url").toString());
  tampered.files[0].byteSize = 1024;
  const changed = `${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.${signature}`;
  assert.throws(() => tickets.verifyMintUploadTicket(changed, userId, requestId, secret, now));
  assert.notEqual(issued.files[0].storagePath, tickets.createMintUploadTicket(userId, requestId, selected, secret, now).files[0].storagePath);
});

test("upload policy rejects unsupported, empty, fractional, excessive and aggregate sizes", () => {
  for (const files of [null, [{ mimeType: "image/svg+xml", byteSize: 1 }], [{ mimeType: "image/png", byteSize: 0 }], [{ mimeType: "image/png", byteSize: 1.1 }], [{ mimeType: "image/png", byteSize: 12 * 1024 ** 2 + 1 }], [{ mimeType: "video/mp4", byteSize: 100 * 1024 ** 2 + 1 }], Array(7).fill(selected[0]), Array(2).fill({ mimeType: "video/mp4", byteSize: 100 * 1024 ** 2 })]) {
    assert.throws(() => policy.validateMintUploadFiles(files));
  }
  assert.equal(policy.validateMintUploadFiles([{ mimeType: "video/mp4", byteSize: 100 * 1024 ** 2 }])[0].byteSize, 100 * 1024 ** 2);
});

test("finalization checks actual Storage location, size, MIME and media signature", () => {
  const expected = { ...selected[0], storagePath: `${userId}/image.png`, sortOrder: 0 };
  const info = { size: png.length, contentType: "image/png", bucketId: "mint-media", name: expected.storagePath };
  assert.doesNotThrow(() => policy.validateMintStoredObject(expected, info, png));
  for (const patch of [{ size: png.length + 1 }, { contentType: "text/html" }, { name: "someone-else/image.png" }, { bucketId: "avatars" }]) {
    assert.throws(() => policy.validateMintStoredObject(expected, { ...info, ...patch }, png));
  }
  assert.throws(() => policy.validateMintStoredObject(expected, info, new TextEncoder().encode("<script>")));
  assert.equal(policy.matchesMintMediaSignature(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg"), true);
  assert.equal(policy.matchesMintMediaSignature(new TextEncoder().encode("RIFF0000WEBP"), "image/webp"), true);
  assert.equal(policy.matchesMintMediaSignature(new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109]), "video/mp4"), true);
  assert.equal(policy.matchesMintMediaSignature(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 119, 101, 98, 109]), "video/webm"), true);
});

/** In-memory Supabase boundary exercises the real route's auth, storage and DB sequence. */
function routeHarness({ authenticated = true, verified = true, malformedStorage = false, configured = true } = {}) {
  const rows = {
    profile_identities: [{ user_id: userId, university_id: "tamu", account_type: "student", verified_student: verified }],
    profiles: [{ user_id: userId, username: "student", username_normalized: "student", first_name: "Test", last_name: "Student", display_name: "Test Student" }],
    campus_network_universities: [{ university_id: "tamu", campus_network_id: randomUUID() }],
  };
  const objects = new Map();
  const pollReads = [];
  const unavailablePollIds = new Set();
  let signedUploads = 0;
  let removedObjects = 0;
  const admin = {
    async rpc(name, args) {
      assert.equal(name, "read_mint_poll");
      pollReads.push(args.target_content_id);
      if (unavailablePollIds.has(args.target_content_id)) return { data: null, error: { code: "P0002" } };
      const content = rows.social_content.find((row) => row.id === args.target_content_id);
      assert.ok(content?.poll_definition);
      return { data: { ...content.poll_definition, options: content.poll_definition.options.map((option) => ({ ...option, voteCount: 0 })), totalVotes: 0, selectedOptionId: null }, error: null };
    },
    from(table) {
      assert.ok(!['content_comments','content_private_appreciations','content_public_endorsements','mint_pins'].includes(table), 'RPC-only tables must not be read directly');
      rows[table] ??= [];
      let mode = "select", value, one = false, selection = "";
      const commentFilters = [];
      const filters = [];
      const orders = []; let maximum = Infinity;
      const query = {
        select(columns = "") { selection = columns; return query; },
        eq(key, expected) { if(key.startsWith('content_comments.')) commentFilters.push(row=>row[key.split('.')[1]]===expected); else filters.push((row) => row[key] === expected); return query; },
        not(key, operator, value) { if (operator === 'is') { filters.push(row => (row[key] ?? null) !== value); return query; } assert.equal(key,'content_comments.author_id'); assert.equal(operator,'in');const excluded=value.slice(1,-1).split(',');commentFilters.push(row=>!excluded.includes(row.author_id));return query; },
        is(key, expected) { filters.push((row) => (row[key] ?? null) === expected); return query; },
        in(key, expected) { filters.push((row) => expected.includes(row[key])); return query; },
        lte(key, expected) { filters.push(row => row[key] <= expected); return query; },
        gt(key, expected) { filters.push(row => row[key] > expected); return query; },
        gte(key, expected) { filters.push(row => row[key] >= expected); return query; },
        order(key, options = {}) { orders.push([key, options.ascending !== false]); return query; }, limit(count) { maximum = count; return query; }, or(expression) {
          if(table === "social_content" && expression.startsWith("created_at.lt.")) {
            const match = /^created_at.lt.([^,]+),and\(created_at.eq.([^,]+),id.lt.([a-f0-9-]+)\)$/.exec(expression);
            assert.ok(match); assert.equal(match[1],match[2]);
            filters.push(row=>row.created_at < match[1] || row.created_at === match[1] && row.id < match[3]);
          }
          if (table === "organizations" && expression.startsWith("user_created.eq.true")) filters.push(row => row.user_created === true || (["university_verified","community_verified"].includes(row.official_status) && ["official","community_verified"].includes(row.confidence_level)));
          return query;
        },
        maybeSingle() { one = true; return query; }, single() { one = true; return query; },
        insert(data) { mode = "insert"; value = data; return query; },
        delete() { mode = "delete"; return query; },
        then(resolve) {
          let result = rows[table].filter((row) => filters.every((filter) => filter(row)));
          result.sort((a,b)=>{for(const [key,asc] of orders){if(a[key]<b[key])return asc?-1:1;if(a[key]>b[key])return asc?1:-1;}return 0;});
          result = result.slice(0, maximum);
          if (selection.includes('content_comments(count)')) result=result.map(row=>({...row,content_comments:[{count:(rows.content_comments??[]).filter(c=>c.content_id===row.id&&commentFilters.every(filter=>filter(c))).length}]}));
          if (mode === "insert") {
            result = (Array.isArray(value) ? value : [value]).map((item) => ({ id: randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: "active", ...item }));
            rows[table].push(...result);
          } else if (mode === "delete") rows[table] = rows[table].filter((row) => !result.includes(row));
          return Promise.resolve({ data: one ? result[0] ?? null : result, error: null }).then(resolve);
        },
      };
      return query;
    },
    storage: { from(bucketId) {
      assert.equal(bucketId, "mint-media");
      return {
        async createSignedUploadUrl(path, options) { signedUploads += 1; assert.equal(options.upsert, false); return { data: { token: "storage-upload-token", path }, error: null }; },
        async info(path) {
          const file = objects.get(path);
          return file ? { data: { name: path, bucketId, size: file.size + (malformedStorage ? 1 : 0), contentType: file.type }, error: null } : { data: null, error: new Error("Missing") };
        },
        async createSignedUrl(path) { return { data: { signedUrl: `https://storage.test/${path}` }, error: null }; },
        async createSignedUrls(paths) { return { data: paths.map((path) => ({ path, signedUrl: `https://storage.test/${path}` })), error: null }; },
        async remove() { removedObjects += 1; return { error: null }; },
      };
    } },
  };
  const bindings = {
    "@/lib/events/catalogSearch": catalogSearch,
    "@/lib/social/feedCursor": cursors,
    "@/lib/social/webFeedContinuum": continuum,
    "@/lib/social/profileProjection": projection,
    "@/lib/social/mintFeedRanking": ranking,
    "@/lib/social/featuredPersonalization": featured,
    "@/lib/security/requestBody": requestBody,
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/data/universities": { configuredUniversityIds: ["tamu", "harvard"], universities: { tamu: { accessibleCampuses: ["tamu"] }, harvard: { accessibleCampuses: ["harvard"] } } },
    "@/lib/supabase/server": {
      hasSupabasePublicConfig: () => configured,
      hasSupabaseServerConfig: () => configured,
      createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: authenticated ? { id: userId } : null }, error: null }) } }),
      createSupabaseAdminClient: () => admin,
    },
    "@/lib/content/mediaPolicy": mediaPolicy,
    "@/lib/content/mintUploadPolicy": policy,
    "@/lib/content/mintUploadTicket": tickets,
    "@/lib/content/polls": polls,
  };
  const source = readFileSync(new URL("../app/api/mintz/route.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    assert.ok(bindings[name], `Unmocked dependency: ${name}`);
    return bindings[name];
  }, exports);
  const request = (body) => exports.POST(new Request("http://campusmint.test/api/mintz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { request, getFeed: (query = "") => exports.GET(new Request(`http://campusmint.test/api/mintz${query}`)), rows, objects, pollReads, unavailablePollIds, signedUploads: () => signedUploads, removedObjects: () => removedObjects };
}

const payload = { requestId, caption: "A campus moment", postType: "personal", privacy: "public", mediaMetadata: [{ width: 640, height: 480 }] };

test("campus preview requires an active owner capability before reading content", async () => {
  for (const revoked_at of [undefined, "2026-09-27"]) {
    const app = routeHarness();
    app.rows.account_capabilities = revoked_at ? [{ user_id: userId, capability: "owner_campus_tester", revoked_at }] : [];
    assert.equal((await app.getFeed("?universityId=harvard")).status, 403);
    assert.equal(app.pollReads.length, 0);
  }
  assert.equal((await routeHarness().getFeed("?universityId=unknown")).status, 400);
});

test("owner preview is campus-scoped and excludes private accounts, private posts and member audiences", async () => {
  const app = routeHarness();
  await app.request({ action: "publish", payload });
  app.rows.account_capabilities = [{ user_id: userId, capability: "owner_campus_tester", revoked_at: null }];
  const publicId = randomUUID();
  for (const [id, privacy, accountPrivacy, audience] of [[publicId, "public", "public", null], [randomUUID(), "private", "public", null], [randomUUID(), "public", "private", null], [randomUUID(), "public", "public", "members"]]) {
    const author = randomUUID();
    app.rows.profiles.push({ ...app.rows.profiles[0], user_id: author, social_account_type: accountPrivacy, bio: "private biography", bio_visibility: "only_me" });
    (app.rows.profile_privacy_settings ??= []).push({ user_id: author, bio: "only_me" });
    app.rows.profile_identities.push({ ...app.rows.profile_identities[0], user_id: author, university_id: "harvard" });
    app.rows.social_content.push({ ...app.rows.social_content[0], id, author_id: author, university_id: "harvard", organization_audience: audience });
    app.rows.mints.push({ content_id: id, privacy, archived_at: null });
  }
  const result = await (await app.getFeed("?universityId=harvard")).json();
  assert.equal(result.ok, true);
  assert.deepEqual(result.mintz.map((mint) => mint.id), [publicId]);
  assert.equal(result.authors.length, 1);
  assert.equal(result.authors[0].profile.bio, null);
});

test("upload authorization is withheld from signed-out, unverified and unconfigured accounts", async () => {
  for (const [options, status] of [[{ authenticated: false }, 401], [{ verified: false }, 403], [{ configured: false }, 503]]) {
    const app = routeHarness(options);
    const response = await app.request({ action: "prepare", payload, files: selected });
    assert.equal(response.status, status);
    assert.equal(app.signedUploads(), 0);
  }
});

test("a large video publishes through direct Storage and reloads as a durable Mint; retry deduplicates", async (t) => {
  const savedSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
  t.after(() => { if (savedSecret === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = savedSecret; });
  const app = routeHarness();
  const bytes = new Uint8Array(5 * 1024 ** 2);
  bytes.set([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109]);
  const file = new File([bytes], "campus.mp4", { type: "video/mp4" });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.headers.Range, "bytes=0-511");
    const stored = app.objects.get(new URL(url).pathname.slice(1));
    return new Response(stored.slice(0, 512), { status: 206 });
  });
  let uploadCalls = 0;
  const upload = async (destination, body) => { uploadCalls += 1; assert.equal(body, file); app.objects.set(destination.storagePath, body); return { error: null }; };
  const transport = async (url, options) => {
    assert.equal(url, "/api/mintz");
    assert.ok(options.body.length < 16_000, "app host receives JSON only, never video bytes");
    return app.request(JSON.parse(options.body));
  };
  const result = await publishMint(payload, [file], upload, transport);
  assert.equal(result.ok, true);
  assert.equal(result.mint.media[0].type, "video");
  assert.equal(result.mint.media[0].width, 640);
  assert.equal(result.mint.isDevelopment, false);
  assert.equal(app.rows.content_media[0].byte_size, file.size);
  assert.equal(app.rows.social_content.length, 1);
  assert.equal(app.rows.media_cleanup_jobs.length, 0);
  const retry = await publishMint(payload, [file], upload, transport);
  assert.equal(retry.ok, true);
  assert.equal(retry.deduplicated, true);
  assert.equal(retry.mint.id, result.mint.id);
  assert.equal(uploadCalls, 1);
  assert.equal(app.rows.social_content.length, 1);
});

test("incomplete, foreign and mismatched uploads cannot create a published record", async (t) => {
  const savedSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
  t.after(() => { if (savedSecret === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = savedSecret; });
  t.mock.method(globalThis, "fetch", async () => new Response(png, { status: 206 }));
  t.mock.method(console, "error", () => {});
  for (const mode of ["missing", "mismatched", "foreign"]) {
    const app = routeHarness({ malformedStorage: mode === "mismatched" });
    const issued = tickets.createMintUploadTicket(mode === "foreign" ? randomUUID() : userId, requestId, selected, secret);
    if (mode !== "missing") app.objects.set(issued.files[0].storagePath, new File([png], "photo.png", { type: "image/png" }));
    const response = await app.request({ action: "publish", payload, uploadTicket: issued.ticket });
    assert.equal((await response.json()).ok, false);
    assert.equal(app.rows.social_content?.length ?? 0, 0);
    assert.equal(app.removedObjects(), 0, "failed finalize must not delete another concurrent request's objects");
  }
});

test("client does not finalize failed media uploads or report publication before the server succeeds", async () => {
  const calls = [];
  const result = await publishMint(payload, [new File([png], "photo.png", { type: "image/png" })], async () => ({ error: { message: "Network interrupted" } }), async (_url, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({ ok: true, upload: { ticket: "ticket", files: [{ storagePath: "photo.png", sortOrder: 0, token: "token" }] } });
  });
  assert.equal(result.ok, false);
  assert.equal(result.retryable, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "prepare");
});

test("a community poll publishes without media or a caption and is reloaded from persisted poll definition", async () => {
  const app = routeHarness();
  const response = await app.request({ action: "publish", payload: { ...payload, caption: "", poll: { question: "Roommates for next year?", options: ["Looking", "Already set"] } } });
  assert.equal(response.status, 201);
  const { mint } = await response.json();
  assert.equal(mint.contentType, "text");
  assert.equal(mint.media.length, 0);
  assert.equal(mint.poll.question, "Roommates for next year?");
  assert.equal(mint.poll.totalVotes, 0);
  assert.equal(app.rows.social_content[0].poll_definition.options.length, 2);
  const invalid = routeHarness();
  assert.equal((await invalid.request({ action: "publish", payload: { ...payload, poll: { question: "Where?", options: ["A", "a"] } } })).status, 400);
  assert.equal(invalid.rows.social_content?.length ?? 0, 0);
});

test("an Event-only community roll call attaches canonical campus details without becoming a new Event", async () => {
  const eventId = randomUUID();
  const app = routeHarness();
  app.rows.campus_events = [{ id: eventId, campus_id: "tamu", status: "scheduled", title: "Official campus fair", starts_at: new Date(Date.now() + 86400_000).toISOString(), ends_at: null, timezone: "America/Chicago", location_name: "Campus lawn", brief_description: "Meet your community." }];
  const response = await app.request({ action: "publish", payload: { ...payload, caption: "", eventData: { eventId, title: "Spoofed event title", locationDetails: "Spoofed place" } } });
  assert.equal(response.status, 201);
  const { mint } = await response.json();
  assert.equal(mint.postType, "personal");
  assert.equal(mint.expiresAt, null);
  assert.equal(mint.eventData.eventId, eventId);
  assert.equal(mint.eventData.title, "Official campus fair");
  assert.equal(mint.eventData.location.label, "Campus lawn");
  assert.equal(app.rows.campus_events.length, 1, "attaching an event never creates another canonical event");
  assert.equal(app.rows.content_event_details[0].canonical_event_key, eventId);
});

test("unknown, ended, cancelled and other-campus Event context cannot publish, even with convincing client metadata", async () => {
  for (const patch of [{ id: randomUUID() }, { status: "cancelled" }, { campus_id: "texas" }, { starts_at: new Date(Date.now() - 86400_000).toISOString() }]) {
    const eventId = randomUUID();
    const app = routeHarness();
    app.rows.campus_events = [{ id: eventId, campus_id: "tamu", status: "scheduled", title: "Real event", starts_at: new Date(Date.now() + 86400_000).toISOString(), ...patch }];
    assert.equal((await app.request({ action: "publish", payload: { ...payload, eventData: { eventId, title: "Claimed event" } } })).status, 400);
    assert.equal(app.rows.social_content?.length ?? 0, 0);
  }
});

test("Club discussion context persists canonical IDs/names and rejects unavailable or other-campus clubs", async () => {
  const organizationId = randomUUID();
  const organization = { id: organizationId, name: "Astronomy Club", university_id: "tamu", status: "active", is_development: false, official_status: "university_verified", confidence_level: "official" };
  const app = routeHarness();
  app.rows.organizations = [organization];
  app.rows.organization_memberships = [{ user_id: userId, organization_id: organizationId, status: "member" }];
  const response = await app.request({ action: "publish", payload: { ...payload, caption: "When is the next meeting?", taggedOrganizationIds: [organizationId], taggedOrganizations: [{ id: organizationId, name: "Spoofed club" }] } });
  assert.equal(response.status, 201);
  const { mint } = await response.json();
  assert.deepEqual(mint.taggedOrganizationIds, [organizationId]);
  assert.deepEqual(mint.taggedOrganizations, [{ id: organizationId, name: "Astronomy Club" }]);
  assert.equal(mint.organizationId, null, "discussing a Club does not claim its official publishing identity");
  for (const status of ["requested", "rejected", "left"]) {
    const denied = routeHarness(); denied.rows.organizations = [organization];
    denied.rows.organization_memberships = [{ user_id: userId, organization_id: organizationId, status }];
    assert.equal((await denied.request({ action: "publish", payload: { ...payload, taggedOrganizationIds: [organizationId] } })).status, 403);
    assert.equal(denied.rows.social_content?.length ?? 0, 0);
  }
  for (const patch of [{ id: randomUUID() }, { university_id: "texas" }, { status: "archived" }, { is_development: true }, { official_status: "pending" }, { confidence_level: "pending" }]) {
    const invalid = routeHarness();
    invalid.rows.organizations = [{ ...organization, ...patch }];
    assert.equal((await invalid.request({ action: "publish", payload: { ...payload, taggedOrganizationIds: [organizationId] } })).status, 400);
    assert.equal(invalid.rows.social_content?.length ?? 0, 0);
  }
});

test("feed filters private author content before calling the poll RPC and restores it only for eligible connections", async () => {
  const app = routeHarness();
  await app.request({ action: "publish", payload });
  const authorId = randomUUID();
  const pollId = randomUUID();
  const textId = randomUUID();
  app.rows.profiles.push({ ...app.rows.profiles[0], user_id: authorId, social_account_type: "private" });
  app.rows.profile_identities.push({ ...app.rows.profile_identities[0], user_id: authorId });
  for (const [id, poll] of [[pollId, polls.createPollDefinition({ question: "Private poll", options: ["A", "B"] })], [textId, null]]) {
    app.rows.social_content.push({ ...app.rows.social_content[0], id, author_id: authorId, poll_definition: poll });
    app.rows.mints.push({ content_id: id, privacy: "public", archived_at: null });
  }
  let result = await (await app.getFeed()).json();
  assert.equal(result.ok, true);
  assert.equal(result.mintz.length, 1);
  assert.equal(app.pollReads.length, 0, "private-author poll must be excluded before aggregate RPC authorization");
  assert.ok(result.authors.every((author) => author.account.id !== authorId));
  app.rows.profile_follows.push({ follower_id: userId, following_id: authorId });
  result = await (await app.getFeed()).json();
  assert.equal(result.mintz.length, 1, "a one-way follow cannot grant private content access");
  assert.equal(app.pollReads.length, 0);
  app.rows.friendships.push({ requester_id: userId, addressee_id: authorId, status: "friends" });
  result = await (await app.getFeed()).json();
  assert.equal(result.ok, true);
  assert.equal(result.mintz.length, 3);
  assert.deepEqual(app.pollReads, [pollId]);
  result = await (await app.getFeed("?ranked=1")).json();
  assert.equal(result.mintz.length, 3, "ranking must preserve access granted by accepted friendship");
  app.rows.mints.find(m=>m.content_id===textId).privacy="connections";
  result=await (await app.getFeed(`?ranked=1&ids=${textId}`)).json();
  assert.equal(result.mintz.length,1,"reconciled history retains connections-only posts");
  app.rows.feed_preferences=[{user_id:userId,mint_id:textId,author_id:authorId,topics:[],weight:0,reason:"relevance",updated_at:new Date().toISOString()}];
  result=await (await app.getFeed(`?ranked=1&ids=${textId}`)).json();
  assert.equal(result.mintz.length,0,"reconciled history must honor explicit dismissal");
  app.rows.friendships=[];
  result=await (await app.getFeed("?ranked=1")).json();
  assert.equal(result.mintz.length,1,"removing friendship must revoke ranked private content");
});

test("a poll becoming inaccessible during feed loading hides only that post", async () => {
  const app = routeHarness();
  const published = await (await app.request({ action: "publish", payload: { ...payload, poll: { question: "Visible initially", options: ["A", "B"] } } })).json();
  assert.equal(published.ok, true);
  app.unavailablePollIds.add(published.mint.id);
  await app.request({ action: "publish", payload: { ...payload, requestId: randomUUID(), caption: "Still visible" } });
  const result = await (await app.getFeed()).json();
  assert.equal(result.ok, true);
  assert.equal(result.mintz.length, 1);
  assert.equal(result.mintz[0].caption, "Still visible");
});


test("profile pagination reads history beyond the main feed and preserves tied timestamps", async () => {
 process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
 const app = routeHarness(); const author = randomUUID();
 app.rows.profile_identities.push({user_id:author,university_id:"tamu",account_type:"student",verified_student:true});
 app.rows.profiles.push({user_id:author,first_name:"History",last_name:"",username:"history",social_account_type:"public"});
 const posts = Array.from({length:205},(_,i)=>({id:`${i.toString(16).padStart(8,"0")}-1111-4111-8111-111111111111`,author_id:author,kind:"mint",status:"active",caption:"History",created_at:"2026-11-02T12:00:00.123456+00:00",university_id:"tamu",organization_audience:"public"}));
 app.rows.social_content = posts;
 app.rows.mints = posts.map(p=>({content_id:p.id,privacy:"public",archived_at:null}));
 const first = await (await app.getFeed(`?paged=1&author=${author}`)).json();
 assert.equal(first.mintz.length,100); assert.ok(first.nextCursor);
 const second = await (await app.getFeed(`?paged=1&author=${author}&cursor=${first.nextCursor}`)).json();
 const third = await (await app.getFeed(`?paged=1&author=${author}&cursor=${second.nextCursor}`)).json();
 assert.equal(second.mintz.length,100); assert.equal(third.mintz.length,5); assert.equal(third.nextCursor,null);
 assert.equal(new Set([...first.mintz,...second.mintz,...third.mintz].map(p=>p.id)).size,205);
 assert.equal((await app.getFeed(`?paged=1&cursor=${first.nextCursor}`)).status,400);
 assert.equal((await app.getFeed(`?author=${author}`)).status,400);
 assert.equal((await app.getFeed(`?paged=1&ids=${posts[0].id}`)).status,400);
 assert.equal((await app.getFeed('?paged=1&author=invalid')).status,400);
});

test("web feed fetches twenty posts per page while existing clients keep their original page size", async () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
  const app = routeHarness();
  const posts = Array.from({ length: 23 }, (_, i) => ({
    id: `${i.toString(16).padStart(8, "0")}-3333-4333-8333-333333333333`,
    author_id: userId, kind: "mint", status: "active", caption: "Browser batch",
    created_at: "2026-11-02T12:00:00.123456+00:00", university_id: "tamu",
    organization_audience: "public",
  }));
  app.rows.social_content = posts;
  app.rows.mints = posts.map(post => ({ content_id: post.id, privacy: "public", archived_at: null }));
  const first = await (await app.getFeed("?paged=1&pageSize=20")).json();
  assert.equal(first.mintz.length, 20);
  assert.ok(first.nextCursor);
  const second = await (await app.getFeed(`?paged=1&pageSize=20&cursor=${encodeURIComponent(first.nextCursor)}`)).json();
  assert.equal(second.mintz.length, 3);
  assert.equal(second.nextCursor, null);
  assert.equal(new Set([...first.mintz, ...second.mintz].map(post => post.id)).size, 23);
  const original = await (await app.getFeed("?paged=1")).json();
  assert.equal(original.mintz.length, 23);
});

test("empty private scan pages can advance without disclosing rows and every page rechecks visibility", async () => {
 process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
 const app=routeHarness(), author=randomUUID();
 app.rows.profiles.push({user_id:author,first_name:"Hidden",username:"hidden",social_account_type:"private"});
 app.rows.profile_identities.push({user_id:author,university_id:"tamu",verified_student:true,account_type:"student"});
 const rows=Array.from({length:101},(_,i)=>({id:`${i.toString(16).padStart(8,"0")}-2222-4222-8222-222222222222`,author_id:author,kind:"mint",status:"active",caption:"Never reveal",created_at:"2026-11-02T00:00:00Z",organization_audience:"public"}));
 app.rows.social_content=rows; app.rows.mints=rows.map(p=>({content_id:p.id,privacy:"public"}));
 const response=await app.getFeed(`?paged=1&author=${author}`); const first=await response.json();
 assert.deepEqual(first.mintz,[]); assert.deepEqual(first.authors,[]); assert.ok(first.nextCursor);
 assert.equal(response.headers.get("Cache-Control"),"private, no-store");
 const second=await (await app.getFeed(`?paged=1&author=${author}&cursor=${first.nextCursor}`)).json();
 assert.deepEqual(second.mintz,[]); assert.equal(second.nextCursor,null);
 app.rows.profiles.find(p=>p.user_id===author).social_account_type="public";
 const visible=await (await app.getFeed(`?paged=1&author=${author}`)).json(); assert.equal(visible.mintz.length,100);
 app.rows.profile_blocks=[{blocker_id:author,blocked_id:userId}];
 const blocked=await (await app.getFeed(`?paged=1&author=${author}&cursor=${visible.nextCursor}`)).json(); assert.deepEqual(blocked.mintz,[]);
});

test("ranked feed labels only an approved visible match with affirmative consent", async () => {
  const app = routeHarness();
  const authorId = randomUUID();
  const mintId = randomUUID();
  const published = new Date();
  app.rows.profile_identities.push({ ...app.rows.profile_identities[0], user_id: authorId });
  app.rows.profiles.push({ ...app.rows.profiles[0], user_id: authorId, username: "featured", social_account_type: "public" });
  app.rows.social_content = [{ id: mintId, author_id: authorId, university_id: "tamu", kind: "mint",
    status: "active", caption: "A game on campus", organization_audience: "public", created_at: published.toISOString() }];
  app.rows.mints = [{ content_id: mintId, privacy: "public", archived_at: null }];
  app.rows.content_hashtags = [{ content_id: mintId, hashtag_normalized: "sports" }];
  app.rows.featured_mints = [{ mint_id: mintId, starts_at: new Date(published - 60000).toISOString(), ends_at: new Date(+published + 60000).toISOString() }];
  app.rows.feed_preferences = [{ user_id: userId, mint_id: mintId, author_id: authorId, topics: ["sports"], weight: 2, reason: null, updated_at: published.toISOString() }];
  const feed = async () => {
    const response = await app.getFeed("?ranked=1");
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.deepEqual((await feed()).featuredMintIds, []);
  app.rows.feed_personalization_consent = [{ user_id: userId, enabled: true }];
  assert.deepEqual((await feed()).featuredMintIds, [mintId]);
  app.rows.mints[0].privacy = "private";
  assert.deepEqual((await feed()).featuredMintIds, []);
  app.rows.mints[0].privacy = "public";
  app.rows.feed_personalization_consent[0].enabled = false;
  assert.deepEqual((await feed()).featuredMintIds, []);
});
