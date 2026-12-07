import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerOrchestration } from "./register.ts";

export default function orchestration(pi: ExtensionAPI) { registerOrchestration(pi); }
