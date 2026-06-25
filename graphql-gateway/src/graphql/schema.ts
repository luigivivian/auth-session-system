import { createSchema } from "graphql-yoga";
import type { GraphQLContext } from "../types.js";

import { baseTypeDefs } from "./modules/base.typedefs.js";
import { authTypeDefs } from "./modules/auth/auth.typedefs.js";
import { authResolvers } from "./modules/auth/auth.resolvers.js";
import { userTypeDefs } from "./modules/user/user.typedefs.js";
import { userResolvers } from "./modules/user/user.resolvers.js";
import { dashboardTypeDefs } from "./modules/dashboard/dashboard.typedefs.js";
import { dashboardResolvers } from "./modules/dashboard/dashboard.resolvers.js";
import { realtimeTypeDefs } from "./modules/realtime/realtime.typedefs.js";
import { realtimeResolvers } from "./modules/realtime/realtime.resolvers.js";

// Each module owns its own SDL slice (extend type Query/Mutation/Subscription)
// and resolver map; createSchema merges the arrays into one executable schema.
export const schema = createSchema<GraphQLContext>({
  typeDefs: [baseTypeDefs, authTypeDefs, userTypeDefs, dashboardTypeDefs, realtimeTypeDefs],
  resolvers: [authResolvers, userResolvers, dashboardResolvers, realtimeResolvers],
});
