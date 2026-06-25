import { GraphQLError } from "graphql";

export const gqlError = (message: string, code: string) =>
  new GraphQLError(message, { extensions: { code } });

export const badInput = (message: string) => gqlError(message, "BAD_USER_INPUT");
export const unauthenticated = (message = "Not authenticated") =>
  gqlError(message, "UNAUTHENTICATED");
export const forbidden = (message = "Forbidden") => gqlError(message, "FORBIDDEN");
