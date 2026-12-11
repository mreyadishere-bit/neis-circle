const required = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing ${key}`);
}

const base = process.env.SUPABASE_URL.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = "NEIS-Circle-Local-Test-Password-2026!";
const adminSql = await (await import("node:fs/promises")).readFile(
  new URL("../supabase/migrations/20261210120000_anonymous_circle_main_admin_lookup.sql", import.meta.url),
  "utf8"
);
const primaryAdminEmail = adminSql.match(/lower\(u\.email\)='([^']+)'/)?.[1];
if (!primaryAdminEmail) throw new Error("The primary-admin email contract could not be read from the lookup migration.");

const users = [
  ["25b556a3-ec6f-49e7-ac6c-1b09720e3bfd", primaryAdminEmail, "Main Administrator"],
  ["10000000-0000-4000-8000-000000000001", "owner@example.test", "Circle Owner"],
  ["10000000-0000-4000-8000-000000000002", "circle-admin@example.test", "Circle Admin"],
  ["10000000-0000-4000-8000-000000000003", "muted-admin@example.test", "Muted Admin"],
  ["10000000-0000-4000-8000-000000000004", "member-a@example.test", "Member A"],
  ["10000000-0000-4000-8000-000000000005", "member-b@example.test", "Member B"],
  ["10000000-0000-4000-8000-000000000006", "historical-author@example.test", "Historical Author"],
  ["10000000-0000-4000-8000-000000000007", "historical-reactor@example.test", "Historical Reactor"],
  ["10000000-0000-4000-8000-000000000008", "non-main-admin@example.test", "Non-main Admin"],
  ["10000000-0000-4000-8000-000000000009", "new-member@example.test", "New Member"]
];

for (const [id, email, fullName] of users) {
  const response = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      id,
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName }
    })
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Supabase Auth failed to create ${email}: HTTP ${response.status} ${JSON.stringify(body)}`);
  }
  if (body.id !== id) {
    throw new Error(`Supabase Auth returned an unexpected UUID for ${email}`);
  }
}

console.log("SUPABASE_AUTH_ADMIN_USER_SETUP=PASS (10 fixed test identities)");
