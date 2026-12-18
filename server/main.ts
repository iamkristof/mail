import { gateway } from "./gateway.ts";
gateway(process.env, __dirname + "/assets").listen(
  Number(process.env.PORT || 3000),
  "0.0.0.0",
);
