// Root type placeholders so every feature module can `extend type Query/Mutation/
// Subscription` independently. `_empty` keeps each root non-empty before merge.
export const baseTypeDefs = /* GraphQL */ `
  type Query {
    _empty: Boolean
  }
  type Mutation {
    _empty: Boolean
  }
  type Subscription {
    _empty: Boolean
  }
`;
