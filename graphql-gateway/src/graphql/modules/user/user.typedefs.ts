// User-management module: admin/capability-gated CRUD over the user store.
export const userTypeDefs = /* GraphQL */ `
  type AdminUser {
    id: ID!
    email: String!
    name: String!
    role: String!
    permissions: [String!]!
    hasSession: Boolean!
  }

  extend type Query {
    "Requires the users:list capability (admins implicitly)."
    users: [AdminUser!]!
  }

  extend type Mutation {
    "Requires users:create. Non-admins cannot set role/permissions (forced to defaults)."
    createUser(
      email: String!
      name: String!
      password: String!
      role: String
      permissions: [String!]
    ): AdminUser!
    "Requires users:update. Changes the display name."
    updateUser(userId: ID!, name: String!): AdminUser!
    "Requires users:delete. Removes the user and invalidates their sessions."
    deleteUser(userId: ID!): Boolean!
    "Admin-only: change a user's role."
    setUserRole(userId: ID!, role: String!): AdminUser!
    "Admin-only: replace a user's capability set."
    setUserPermissions(userId: ID!, permissions: [String!]!): AdminUser!
  }
`;
