// Browser-side API helpers. The GraphQL gateway is the ONLY backend origin —
// auth, data, and realtime all go through it. `credentials: "include"` attaches
// and accepts the httpOnly session cookie (set by the login mutation).

export const GRAPHQL_URL = process.env.NEXT_PUBLIC_GRAPHQL_URL ?? "http://localhost:4001/graphql";

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  hasSession: boolean;
};

export async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    // x-graphql-yoga-csrf satisfies the gateway's CSRF-prevention plugin: a
    // custom header forces a CORS preflight that a cross-site forgery can't pass.
    headers: { "Content-Type": "application/json", "x-graphql-yoga-csrf": "1" },
    credentials: "include",
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data as T;
}

export async function login(email: string, password: string) {
  const d = await gql<{ login: { id: string; email: string; name: string; role: string; permissions: string[] } }>(
    `mutation($e:String!,$p:String!){ login(email:$e,password:$p){ id email name role permissions } }`,
    { e: email, p: password },
  );
  return d.login;
}

export async function logout() {
  await gql(`mutation{ logout }`);
}

const ADMIN_USER_FIELDS = "id email name role permissions hasSession";

export async function adminUsers() {
  const d = await gql<{ users: AdminUser[] }>(`{ users { ${ADMIN_USER_FIELDS} } }`);
  return d.users;
}

export async function createUser(email: string, name: string, password: string) {
  const d = await gql<{ createUser: AdminUser }>(
    `mutation($e:String!,$n:String!,$p:String!){ createUser(email:$e,name:$n,password:$p){ ${ADMIN_USER_FIELDS} } }`,
    { e: email, n: name, p: password },
  );
  return d.createUser;
}

export async function updateUser(userId: string, name: string) {
  const d = await gql<{ updateUser: AdminUser }>(
    `mutation($id:ID!,$n:String!){ updateUser(userId:$id,name:$n){ ${ADMIN_USER_FIELDS} } }`,
    { id: userId, n: name },
  );
  return d.updateUser;
}

export async function deleteUser(userId: string) {
  const d = await gql<{ deleteUser: boolean }>(
    `mutation($id:ID!){ deleteUser(userId:$id) }`,
    { id: userId },
  );
  return d.deleteUser;
}

export async function setUserRole(userId: string, role: string) {
  const d = await gql<{ setUserRole: AdminUser }>(
    `mutation($id:ID!,$r:String!){ setUserRole(userId:$id,role:$r){ ${ADMIN_USER_FIELDS} } }`,
    { id: userId, r: role },
  );
  return d.setUserRole;
}

export async function setUserPermissions(userId: string, permissions: string[]) {
  const d = await gql<{ setUserPermissions: AdminUser }>(
    `mutation($id:ID!,$p:[String!]!){ setUserPermissions(userId:$id,permissions:$p){ ${ADMIN_USER_FIELDS} } }`,
    { id: userId, p: permissions },
  );
  return d.setUserPermissions;
}
