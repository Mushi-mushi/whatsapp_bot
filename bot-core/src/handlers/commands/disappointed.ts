import type { Handler } from "../../router/router.js";
import { petPortrait } from "../../pets/art.js";

const REACTIONS = [
  "I was just getting warmed up...",
  "Fine. I'll be over here, dramatically staring out a window.",
  "That hurts my little digital feelings.",
  "I have prepared a strongly worded sigh.",
];

export const disappointed: Handler = async (ctx) => {
  const reaction = REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
  await ctx.sendImage(await petPortrait(0, false, "bird", true), `🥺 Bot.disappointed: ${reaction}`);
};
