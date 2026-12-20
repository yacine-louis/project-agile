import * as v from "valibot";
import { clientSchema } from "./env.schema";

export const clientEnv = v.parse(clientSchema, import.meta.env);
