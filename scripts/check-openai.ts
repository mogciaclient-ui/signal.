// Explicit operator check: no credentials or generated private content are printed.
import {
  completeAI,
  aiConfiguration,
  costUsd,
  aiModels,
} from "../lib/ai-provider";
import { parseWriting, writingSchema } from "../lib/ai-schema";
try {
  if (!aiConfiguration().ready) throw new Error("OpenAI is not configured");
  const result = await completeAI(
    "rewrite",
    false,
    JSON.stringify({
      text: "ホームページの見直しでお悩みですか。まずは目的を整理しましょう。",
      instruction: "意味を変えず、自然な短い日本語に整えてください。",
    }),
    writingSchema,
  );
  const text = parseWriting(result.value);
  console.log(
    JSON.stringify({
      connected: true,
      model: aiModels.rewrite,
      validOutput: !!text,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      estimatedUsd: costUsd(
        aiModels.rewrite,
        result.inputTokens,
        result.outputTokens,
      ),
    }),
  );
} catch {
  console.log(
    JSON.stringify({
      connected: false,
      message: "認証・利用枠・ネットワーク・出力形式を確認してください。",
    }),
  );
  process.exitCode = 1;
}
