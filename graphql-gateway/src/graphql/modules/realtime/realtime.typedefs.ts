// Realtime module: live role/permission/delete events over GraphQL subscriptions.
export const realtimeTypeDefs = /* GraphQL */ `
  type PermissionChange {
    userId: ID!
    email: String!
    role: String!
    permissions: [String!]!
    deleted: Boolean!
    changedBy: ID!
    at: String!
  }

  extend type Subscription {
    "Capability/role changes. Admins receive all; a regular user only their own."
    permissionChanged: PermissionChange!
  }
`;
