// Dashboard module: the authenticated landing summary.
export const dashboardTypeDefs = /* GraphQL */ `
  type Stat {
    label: String!
    value: String!
  }

  type Dashboard {
    welcome: String!
    stats: [Stat!]!
  }

  extend type Query {
    "Per-viewer dashboard summary. Requires an active session."
    dashboard: Dashboard
  }
`;
