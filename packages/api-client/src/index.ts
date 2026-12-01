import createClient from "openapi-fetch";
import type { paths } from "./schema";

export type { paths } from "./schema";
export const createApiClient = () => createClient<paths>({ baseUrl: "/api/v1" });
