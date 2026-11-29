import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type GeneratedAsset = {
  id: string;
  url: string;
  prompt: string;
  size: string;
  createdAt: string;
  category: string;
};

export async function generateAndSaveCreative(
  ai: OpenAI,
  prompt: string,
  category: string,
  size = "1024x1024"
): Promise<GeneratedAsset> {
  const result = await ai.images.generate({
    model: "auto",
    prompt,
    size: size as "1024x1024" | "1536x1024" | "1024x1536",
    n: 1,
  });

  const imageData = result.data?.[0]?.b64_json;

  if (!imageData) {
    throw new Error("The image provider returned no image data.");
  }

  const id = randomUUID();
  const filename = `${id}.png`;
  const generatedDir = path.resolve("generated-assets");

  await mkdir(generatedDir, { recursive: true });
  await writeFile(
    path.join(generatedDir, filename),
    Buffer.from(imageData, "base64")
  );

  return {
    id,
    url: `/generated-assets/${filename}`,
    prompt,
    size,
    createdAt: new Date().toISOString(),
    category,
  };
}
