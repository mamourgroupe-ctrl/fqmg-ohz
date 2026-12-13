import { generateObject } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import type { DirectorProvider, DirectorBrief } from "./director-provider";
import type { DirectorRequest } from "./request-schema";
import { z } from "zod";

const fcc = createAnthropic({
  baseURL: process.env.ANTHROPIC_BASE_URL
    ? process.env.ANTHROPIC_BASE_URL.replace(/\/$/, "").replace(/\/v1$/, "") + "/v1"
    : "http://127.0.0.1:8082/v1",
  apiKey: process.env.ANTHROPIC_API_KEY || "freecc",
});

const model = fcc("claude-3-5-sonnet");

const SYSTEM_PROMPT = `You are an expert video editor. Generate a complete Motion Specification JSON based on the user's prompt.

CRITICAL RULES:
1. You MUST write specific, relevant text for the "content" field of each text layer based on the user's prompt. DO NOT leave default values like "بداية لافتة", "وضّح التحدّي", "قدّم الحلّ بوضوح", "دعوة واضحة لاتخاذ إجراء", or "Scene headline placeholder".
2. Use "Cairo, sans-serif" for all text layers (fontFamily in style).
3. Use RTL direction for Arabic text (direction: "rtl" in style).
4. The "content" field MUST contain actual meaningful text related to the user's topic.
5. Every scene must have at least one text layer with real content.`;

const DirectorBriefSchema = z.object({
  videoKind: z.string().min(1).max(80),
  language: z.enum(["ar", "fr", "en"]),
  dialect: z.string().max(80).optional(),
  targetAudience: z.string().min(1).max(240),
  productOrService: z.string().min(1).max(240),
  visualStyle: z.string().min(1).max(240),
  voice: z.object({
    requested: z.boolean(),
    providerPreference: z.literal("AUTO"),
    gender: z.enum(["feminine", "masculine", "unspecified"]),
    language: z.enum(["ar", "fr", "en"]),
    dialect: z.string().max(80).optional(),
    generationStatus: z.literal("not-generated"),
  }),
  music: z.object({
    requested: z.boolean(),
    intent: z.string().min(1).max(500),
    generationStatus: z.literal("not-generated"),
    licensingNote: z.string().min(1).max(500),
  }),
  requiredAssets: z.array(
    z.object({
      kind: z.enum(["product-image-or-video", "brand-logo", "other"]),
      description: z.string().min(1).max(500),
      required: z.boolean(),
    }),
  ).max(10),
});

export class FCCDirectorProvider implements DirectorProvider {
  readonly id = "fcc";

  async generateBrief(request: DirectorRequest): Promise<DirectorBrief> {
    const userPrompt = `
User Request:
- Prompt: ${request.prompt}
- Title: ${request.title ?? "Untitled"}
- Duration: ${request.durationSeconds} seconds
- Aspect Ratio: ${request.aspectRatio}
- Language: ${request.language ?? "ar"}
- Target Audience: ${request.targetAudience ?? "General Arabic-speaking audience"}
- Product/Service: ${request.productOrService ?? request.brand?.name ?? "Not specified"}
- Visual Style: ${request.visualStyle ?? "Modern, clean, navy/gold theme"}
- Brand: ${request.brand?.name ?? "None"} ${request.brand?.colors?.length ? `(${request.brand.colors.join(", ")})` : ""}
- Voice Gender: ${request.voiceGender}
- Render Engine: ${request.renderEngine}
- FPS: ${request.fps}

Generate a complete DirectorBrief for a ${request.durationSeconds}-second ${request.aspectRatio} video.
Background color: #0B1220 (navy).
Brand colors: #0B1220 (navy), #F28A45 (gold), #FFFFFF (white).
Font: "Cairo, sans-serif" for all text.
`.trim();

    console.log("[FCCDirectorProvider] Calling generateObject with request:", {
      prompt: request.prompt,
      title: request.title,
      durationSeconds: request.durationSeconds,
      aspectRatio: request.aspectRatio,
      language: request.language,
      brand: request.brand,
    });

    try {
      const { object } = await generateObject({
        model,
        schema: DirectorBriefSchema,
        system: SYSTEM_PROMPT,
        prompt: userPrompt,
      });

      console.log("[FCCDirectorProvider] Successfully generated DirectorBrief");
      return object;
    } catch (error) {
      console.error("[FCCDirectorProvider] generateBrief failed:", error);
      throw error;
    }
  }
}