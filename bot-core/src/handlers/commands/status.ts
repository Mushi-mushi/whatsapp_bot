import type { Handler } from "../../router/router.js";
import pino from "pino";
import { ServiceDiagnostics } from "../../util/service-status.js";

const statusDiagnostics = new ServiceDiagnostics(pino({ level: "silent" }));
const detail = (status: string): string => status === "available" ? "reachable"
  : status === "disabled" ? "disabled"
  : status === "unsupported" ? "unsupported"
  : status === "timeout" ? "timeout"
  : status === "invalid-config" ? "invalid config"
  : status === "http-error" ? "HTTP error"
  : status === "invalid-response" ? "invalid response"
  : "unreachable";

export const status: Handler = async (ctx) => {
  const cfg = ctx.config;
  const conn = ctx.connection;
  const diagnostics = await statusDiagnostics.check(cfg);
  const ollama = diagnostics.services.find((entry) => entry.service === "ollama")!;
  const comfy = diagnostics.services.find((entry) => entry.service === "comfyui")!;
  const transcription = diagnostics.services.find((entry) => entry.service === "transcription")!;
  const lines = [
    "*Bot Status*",
    `• State: ${conn.state}`,
    conn.me ? `• Linked: ${conn.me.split(":")[0].split("@")[0]}` : "• Linked: (none)",
    `• Transcription: ${cfg.transcriptionEnabled ? "on" : "off"} (${cfg.transcriptionProvider})`,
    `• Media ack: ${cfg.acknowledgeMedia ? "on" : "off"}`,
    `• Ollama: ${detail(ollama.status)}`,
    `• ComfyUI: ${detail(comfy.status)}`,
    `• Transcription: ${detail(transcription.status)}`,
    `• Approved chats: ${cfg.approvedSenders.length}`,
    `• Commands: ${Object.keys(cfg.commands).length}`,
  ];
  return ctx.reply(lines.join("\n"));
};
