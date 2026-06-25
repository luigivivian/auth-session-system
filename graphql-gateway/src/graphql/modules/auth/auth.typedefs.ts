// Auth module: the viewer (`me`) and the session lifecycle (login/logout).
export const authTypeDefs = /* GraphQL */ `
  type User {
    id: ID!
    email: String!
    name: String!
    role: String!
    permissions: [String!]!
  }

  extend type Query {
    "The currently authenticated viewer, or null when signed out."
    me: User
  }

  extend type Mutation {
    "Authenticate with email + password; establishes the session and sets the httpOnly cookie."
    login(email: String!, password: String!): User!
    "End the current session and clear the cookie. No-op if not signed in."
    logout: Boolean!
  }
`;
