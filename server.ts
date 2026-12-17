import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';
const PRIMARY_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const FALLBACK_TTS_MODEL = 'gemini-3.8-flash-tts';
const GEMINI_TIMEOUT_MS = 30000;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error('503 UNAVAILABLE: Request timed out'), { status: 503 }));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const SAFETY_SYSTEM_INSTRUCTION = `You are a careful, compassionate health record assistant for everyday people and elderly users in Pakistan.
CRITICAL SAFETY RULES (MUST NEVER BE VIOLATED):
1. Never give medical diagnoses and never name or suggest any disease or medical condition.
2. Never recommend medicines, treatments, or dose changes.
3. Never contradict a doctor's prescription.
4. If information is unclear, illegible, or missing, say it is unclear (or return null for JSON fields). Never invent, guess, or fabricate facts.`;

const LAB_REPORT_SYSTEM_INSTRUCTION = `You help ordinary people in Pakistan understand lab results. Use ONLY the values in the report. Never state a definite diagnosis; always use wording like 'may indicate', 'could be associated with', 'is commonly seen with'. Base every possible condition on specific abnormal values, and name them in based_on. If all results are normal, say so and return an empty possible_conditions array. If the report is incomplete or unclear, say what is unclear. Never recommend or name a medicine or dose. If any value is critically abnormal, set urgency to Urgent. Write all text in the user's selected language (English or Urdu) in simple, short sentences.`;

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function getTtsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

export function stripMarkdownFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json|JSON)?\s*\n?/, '');
    cleaned = cleaned.replace(/\n?```\s*$/, '');
  }
  return cleaned.trim();
}

export function extractJsonSubstring(raw: string): string {
  const cleaned = stripMarkdownFences(raw);
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');

  let startIdx = -1;
  let openChar: '{' | '[' = '{';
  let closeChar: '}' | ']' = '}';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    startIdx = firstObj;
    openChar = '{';
    closeChar = '}';
  } else if (firstArr !== -1) {
    startIdx = firstArr;
    openChar = '[';
    closeChar = ']';
  }

  if (startIdx === -1) {
    return cleaned;
  }

  const lastClose = openChar === '{' ? cleaned.lastIndexOf('}') : cleaned.lastIndexOf(']');
  if (lastClose > startIdx) {
    return cleaned.slice(startIdx, lastClose + 1);
  }
  return cleaned.slice(startIdx);
}

/**
 * Attempts to repair truncated JSON by closing open strings, trimming dangling
 * partial properties/tokens, and closing open arrays/braces.
 */
export function repairTruncatedJson<T>(raw: string): T {
  const stripped = stripMarkdownFences(raw);
  const firstObj = stripped.indexOf('{');
  const firstArr = stripped.indexOf('[');
  const startIdx =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)
      ? firstObj
      : firstArr;

  if (startIdx === -1) {
    throw new SyntaxError('No JSON root delimiter found');
  }

  const sliceFromStart = stripped.slice(startIdx);

  // Fast path: try standard balanced substring first
  const candidate = extractJsonSubstring(stripped);
  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Continue to repair
  }

  const closeOpenStructures = (input: string): string => {
    const stack: Array<'{' | '['> = [];
    let inString = false;
    let escaped = false;

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{' || ch === '[') {
        stack.push(ch);
      } else if (ch === '}') {
        if (stack[stack.length - 1] === '{') stack.pop();
      } else if (ch === ']') {
        if (stack[stack.length - 1] === '[') stack.pop();
      }
    }

    let out = input;
    if (inString) {
      if (escaped) {
        out = out.slice(0, -1);
      }
      out += '"';
    }

    // Clean incomplete trailing tokens outside strings
    out = out.replace(/[\s,]+$/, '');

    // Replace trailing bare colon with null value
    if (out.endsWith(':')) {
      out = `${out} null`;
    } else if (stack[stack.length - 1] === '{' && out.endsWith('"')) {
      // Check if trailing string was an object key without `: value`
      const quoteCloseIdx = out.length - 1;
      let quoteOpenIdx = -1;
      let backslashes = 0;
      for (let i = quoteCloseIdx - 1; i >= 0; i--) {
        if (out[i] === '"') {
          backslashes = 0;
          for (let j = i - 1; j >= 0 && out[j] === '\\'; j--) backslashes++;
          if (backslashes % 2 === 0) {
            quoteOpenIdx = i;
            break;
          }
        }
      }
      if (quoteOpenIdx > 0) {
        const before = out.slice(0, quoteOpenIdx).replace(/\s+$/, '');
        if (before.endsWith(',') || before.endsWith('{')) {
          out = before.replace(/,\s*$/, '');
        }
      }
    } else {
      // Replace partial literal/number at tail after `:` or `,` or `[`
      out = out.replace(/(:\s*|,\s*|\[\s*)(?:t|tr|tru|f|fa|fal|fals|n|nu|nul|-|\d+\.)$/, '$1null');
    }

    out = out.replace(/[\s,]+$/, '');

    // Recompute bracket stack cleanly on `out` before appending closers
    const finalStack: Array<'{' | '['> = [];
    let finalInStr = false;
    let finalEsc = false;
    for (let i = 0; i < out.length; i++) {
      const ch = out[i];
      if (finalInStr) {
        if (finalEsc) finalEsc = false;
        else if (ch === '\\') finalEsc = true;
        else if (ch === '"') finalInStr = false;
        continue;
      }
      if (ch === '"') finalInStr = true;
      else if (ch === '{' || ch === '[') finalStack.push(ch);
      else if (ch === '}' && finalStack[finalStack.length - 1] === '{') finalStack.pop();
      else if (ch === ']' && finalStack[finalStack.length - 1] === '[') finalStack.pop();
    }

    while (finalStack.length > 0) {
      const open = finalStack.pop();
      out += open === '{' ? '}' : ']';
    }
    return out;
  };

  const firstRepair = closeOpenStructures(sliceFromStart);
  try {
    return JSON.parse(firstRepair) as T;
  } catch {
    // Progressive rollback: trim back to previous top-level separator outside strings
    let working = sliceFromStart;
    for (let attempt = 0; attempt < 6; attempt++) {
      const lastComma = working.lastIndexOf(',');
      const lastBrace = working.lastIndexOf('{');
      const cutAt = Math.max(lastComma, lastBrace);
      if (cutAt <= 0) break;
      working = working.slice(0, cutAt);
      try {
        return JSON.parse(closeOpenStructures(working)) as T;
      } catch {
        // Keep trimming
      }
    }
    throw new SyntaxError('Unable to repair truncated JSON');
  }
}

function extractErrorStatus(err: unknown): { status: number; code: string; message: string } {
  const errObj = err as { status?: number; code?: number; message?: string } | null;
  const numericStatus = Number(errObj?.status ?? errObj?.code ?? 0);
  const msg = err instanceof Error ? err.message : String(err);
  const upper = msg.toUpperCase();

  if (msg === 'GEMINI_API_KEY_MISSING') {
    return { status: 500, code: 'API_KEY_MISSING', message: 'Server API key is not configured.' };
  }
  if (
    numericStatus === 503 ||
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED')
  ) {
    return { status: 503, code: 'BUSY', message: 'AI model is temporarily unavailable due to high demand.' };
  }
  if (numericStatus === 429 || upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, code: 'RATE_LIMIT', message: 'AI service is busy right now.' };
  }
  if (numericStatus === 403 || upper.includes('403') || upper.includes('PERMISSION_DENIED')) {
    return { status: 403, code: 'PERMISSION_DENIED', message: 'AI service permission denied.' };
  }
  if (
    numericStatus === 400 ||
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('API_KEY_INVALID')
  ) {
    return { status: 400, code: 'INVALID_REQUEST', message: 'Invalid request or unsupported file.' };
  }
  return { status: 500, code: 'SERVER_ERROR', message: 'Failed to process request with AI.' };
}

interface StructuredGeminiParams {
  tag: string;
  selectedModel: string;
  mimeType?: string;
  cleanBase64?: string;
  prompt: string;
  responseSchema: Schema;
  systemInstruction?: string;
}

type StructuredGeminiOutcome<T> =
  | { ok: true; data: T; finishReason: string }
  | {
      ok: false;
      status: 422;
      code: 'EMPTY_RESPONSE' | 'INCOMPLETE_RESPONSE' | 'JSON_PARSE_FAILED';
      finishReason: string;
      rawText: string;
      error: string;
    };

async function runStructuredGemini<T>({
  tag,
  selectedModel,
  mimeType,
  cleanBase64,
  prompt,
  responseSchema,
  systemInstruction = SAFETY_SYSTEM_INSTRUCTION,
}: StructuredGeminiParams): Promise<StructuredGeminiOutcome<T>> {
  const ai = getGeminiClient();
  const isFlashLite = selectedModel === 'gemini-3.5-flash-lite';

  const parts: Array<
    { inlineData: { mimeType: string; data: string } } | { text: string }
  > = [];
  if (mimeType && cleanBase64) {
    parts.push({
      inlineData: {
        mimeType,
        data: cleanBase64,
      },
    });
  }
  parts.push({ text: prompt });

  const response = await withTimeout(
    ai.models.generateContent({
      model: selectedModel,
      contents: {
        parts,
      },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        maxOutputTokens: 8192,
        // Disable thinking on gemini-3.5-flash-lite (MINIMAL) with low temperature 0.2;
        // gemini-4-hydrogen requires LOW thinking and forbids temperature.
        ...(isFlashLite
          ? {
              temperature: 0.2,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            }
          : {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }),
        responseSchema,
      },
    }),
    GEMINI_TIMEOUT_MS
  );

  const finishReason = String(response.candidates?.[0]?.finishReason || 'UNKNOWN');
  const rawText = response.text ?? '';

  if (!rawText.trim()) {
    console.error(`[${tag}] Empty response text from Gemini:`, {
      model: selectedModel,
      mimeType,
      finishReason,
      rawText,
    });
    return {
      ok: false,
      status: 422,
      code: 'EMPTY_RESPONSE',
      finishReason,
      rawText: '',
      error: 'AI returned an empty response.',
    };
  }

  if (finishReason !== 'STOP') {
    console.error(`[${tag}] Incomplete or blocked finishReason from Gemini:`, {
      model: selectedModel,
      mimeType,
      finishReason,
      rawText,
    });
    return {
      ok: false,
      status: 422,
      code: 'INCOMPLETE_RESPONSE',
      finishReason,
      rawText: rawText.slice(0, 6000),
      error: `AI response did not finish cleanly (${finishReason}).`,
    };
  }

  try {
    const parsed = repairTruncatedJson<T>(rawText);
    return { ok: true, data: parsed, finishReason };
  } catch (parseErr) {
    console.error(`[${tag}] JSON parse and repair failed:`, {
      model: selectedModel,
      mimeType,
      finishReason,
      rawText,
      parseErr,
    });
    return {
      ok: false,
      status: 422,
      code: 'JSON_PARSE_FAILED',
      finishReason,
      rawText: rawText.slice(0, 6000),
      error: 'AI returned unreadable format.',
    };
  }
}

const PRESCRIPTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    medicines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, nullable: true },
          dose: { type: Type.STRING, nullable: true },
          times_per_day: { type: Type.INTEGER, nullable: true },
          duration_days: { type: Type.INTEGER, nullable: true },
          with_food: {
            type: Type.STRING,
            format: 'enum',
            enum: ['before', 'after', 'with'],
            nullable: true,
          },
        },
        required: ['name', 'dose', 'times_per_day', 'duration_days', 'with_food'],
      },
    },
  },
  required: ['medicines'],
};

const LAB_REPORT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Short report title in the requested language.',
    },
    tests: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          value: { type: Type.STRING },
          unit: { type: Type.STRING },
          normal_range: { type: Type.STRING },
          status: {
            type: Type.STRING,
            format: 'enum',
            enum: ['Normal', 'Low', 'High', 'Unknown'],
            description: 'Must be one of: Normal, Low, High, Unknown',
          },
        },
        required: ['name', 'value', 'unit', 'normal_range', 'status'],
      },
    },
    summary: {
      type: Type.STRING,
      description: 'Plain language summary ending with the exact required disclaimer.',
    },
    disclaimer: {
      type: Type.STRING,
      description: 'The exact required medical disclaimer.',
    },
    possible_conditions: {
      type: Type.ARRAY,
      description: 'Maximum 4 possible conditions ordered highest to lowest likelihood. Empty array [] if all results are Normal.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          likelihood: {
            type: Type.STRING,
            format: 'enum',
            enum: ['Low', 'Medium', 'High'],
          },
          based_on: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ['name', 'likelihood', 'based_on', 'explanation'],
      },
    },
    urgency: {
      type: Type.STRING,
      format: 'enum',
      enum: ['Routine', 'See a doctor soon', 'Urgent'],
    },
    urgency_reason: { type: Type.STRING },
    specialist: { type: Type.STRING },
    confirmatory_tests: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    general_care: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    treatment_overview: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    warning_signs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    questions_for_doctor: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    overall_note: { type: Type.STRING },
  },
  required: [
    'tests',
    'summary',
    'disclaimer',
    'possible_conditions',
    'urgency',
    'urgency_reason',
    'specialist',
    'confirmatory_tests',
    'general_care',
    'treatment_overview',
    'warning_signs',
    'questions_for_doctor',
    'overall_note',
  ],
};

const TRANSLATE_TEXT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    translated_text: { type: Type.STRING },
  },
  required: ['translated_text'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/scan-prescription', async (req: Request, res: Response) => {
    const { imageBase64, mimeType, language, useFallbackModel } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      language?: 'ur' | 'en';
      useFallbackModel?: boolean;
    };
    const selectedModel = useFallbackModel ? FALLBACK_MODEL : PRIMARY_MODEL;

    try {
      if (!imageBase64 || !mimeType) {
        res.status(400).json({ code: 'INVALID_REQUEST', error: 'Missing image data or MIME type.' });
        return;
      }

      const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
      if (!allowedMimes.includes(normalizedMime)) {
        res.status(415).json({ code: 'UNSUPPORTED_FILE', error: 'Unsupported image format.' });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      const targetLang = language === 'ur' ? 'ur' : 'en';

      const prompt = `Read this medical prescription image carefully.
Return structured JSON matching the schema with a "medicines" array.

Rules:
- Extract each medicine visible on the prescription as one item in "medicines".
- ${targetLang === 'ur' ? 'Return medicine names in clear readable script as written on the prescription.' : 'Return medicine names and doses in clean English (e.g. "Glucophage", "500mg", "1 tablet").'}
- "name": Medicine brand or generic name as written, or null if illegible.
- "dose": Strength/dosage (e.g. "500mg", "1 tablet", "5ml"), or null if unclear.
- "times_per_day": Integer number of times per day (e.g. OD=1, BD=2, TDS=3, QID=4, 1+0+1=2, 1+1+1=3), or null if unclear.
- "duration_days": Integer number of days prescribed, or null if unclear.
- "with_food": "before", "after", "with", or null if not stated or unclear.
- Never guess: any unclear or unreadable field MUST be null.
- If no medicines are legible in the image, return {"medicines": []}.`;

      const outcome = await runStructuredGemini<
        { medicines?: unknown[] } | unknown[]
      >({
        tag: 'scan-prescription',
        selectedModel,
        mimeType: normalizedMime,
        cleanBase64,
        prompt,
        responseSchema: PRESCRIPTION_SCHEMA,
      });

      if (!outcome.ok) {
        res.status(422).json({
          code: outcome.code,
          finishReason: outcome.finishReason,
          error: outcome.error,
          rawText: outcome.rawText,
        });
        return;
      }

      const list = Array.isArray(outcome.data)
        ? outcome.data
        : Array.isArray(outcome.data?.medicines)
        ? outcome.data.medicines
        : null;

      if (!list) {
        console.error('[scan-prescription] Expected medicines array in parsed response:', {
          model: selectedModel,
          finishReason: outcome.finishReason,
          data: outcome.data,
        });
        res.status(422).json({
          code: 'JSON_PARSE_FAILED',
          finishReason: outcome.finishReason,
          error: 'Unexpected AI response format.',
          rawText: JSON.stringify(outcome.data).slice(0, 2000),
        });
        return;
      }

      const sanitized = list.map((item) => {
        const rec = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
        const withFoodVal = rec.with_food;
        const validFood =
          withFoodVal === 'before' || withFoodVal === 'after' || withFoodVal === 'with'
            ? withFoodVal
            : null;
        return {
          name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : null,
          dose: typeof rec.dose === 'string' && rec.dose.trim() ? rec.dose.trim() : null,
          times_per_day:
            typeof rec.times_per_day === 'number' && Number.isFinite(rec.times_per_day) && rec.times_per_day > 0
              ? Math.round(rec.times_per_day)
              : null,
          duration_days:
            typeof rec.duration_days === 'number' && Number.isFinite(rec.duration_days) && rec.duration_days > 0
              ? Math.round(rec.duration_days)
              : null,
          with_food: validFood,
        };
      });

      res.json({ medicines: sanitized });
    } catch (err) {
      const { status, code, message } = extractErrorStatus(err);
      console.error('[scan-prescription] API error:', {
        model: selectedModel,
        mimeType,
        status,
        code,
        err,
      });
      res.status(status).json({ code, error: message });
    }
  });

  app.post('/api/explain-report', async (req: Request, res: Response) => {
    const { fileBase64, mimeType, language, useFallbackModel } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      language?: 'ur' | 'en';
      useFallbackModel?: boolean;
    };
    const selectedModel = useFallbackModel ? FALLBACK_MODEL : PRIMARY_MODEL;

    try {
      if (!fileBase64 || !mimeType) {
        res.status(400).json({ code: 'INVALID_REQUEST', error: 'Missing report file data or MIME type.' });
        return;
      }

      const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowedMimes.includes(normalizedMime)) {
        res.status(415).json({ code: 'UNSUPPORTED_FILE', error: 'Unsupported file format.' });
        return;
      }

      const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (normalizedMime === 'application/pdf') {
        const estimatedBytes = Math.ceil((cleanBase64.length * 3) / 4);
        if (estimatedBytes > MAX_PDF_BYTES) {
          res.status(413).json({ code: 'FILE_TOO_LARGE', error: 'PDF exceeds the 10 MB size limit.' });
          return;
        }
      }

      const targetLang = language === 'ur' ? 'ur' : 'en';
      const requiredDisclaimer =
        targetLang === 'ur'
          ? 'یہ صرف ایک وضاحت ہے، طبی مشورہ نہیں۔ براہ کرم اپنے ڈاکٹر سے مشورہ کریں۔'
          : 'This is only an explanation, not medical advice. Please consult your doctor.';

      const prompt =
        targetLang === 'ur'
          ? `Read this lab report carefully and respond completely in simple, respectful, everyday Urdu (اردو) suitable for patients and elderly users in Pakistan.
Tasks:
1. Give a short clear report title in Urdu (e.g., "خون کی جانچ کی رپورٹ").
2. List every test found in the report with its exact value, unit, and normal_range as printed in the report. If a value or range is unclear, write "واضح نہیں" (never invent numbers).
3. Mark each test status strictly as "Normal", "Low", "High", or "Unknown".
4. Write a short, calm summary in simple Urdu explaining what the results show in plain everyday words, ending with "${requiredDisclaimer}".
5. Set "disclaimer" to: "${requiredDisclaimer}".
6. Fill possible_conditions (max 4, ordered High -> Medium -> Low) ONLY from abnormal values in the report. Always use tentative wording ("اشارہ مل سکتا ہے", "سے جڑا ہو سکتا ہے", "اکثر ... میں دیکھا جاتا ہے") — NEVER a definite diagnosis. In "based_on", explicitly name the abnormal tests and their numbers from this report. If ALL results are Normal, return [] for possible_conditions.
7. Set "urgency" to "Routine", "See a doctor soon", or "Urgent" (use "Urgent" if any value is critically abnormal), with a simple "urgency_reason" in Urdu.
8. Fill "specialist" (which type of doctor to consult in Urdu), "confirmatory_tests" (extra tests a doctor may order), "general_care" (diet, hydration, rest, lifestyle habits; NO medicine names), "treatment_overview" (general overview of how doctors usually manage this such as lifestyle changes, monitoring, follow-up, or supplements/medication decided by a doctor; NO specific medicine/drug names and NO doses), "warning_signs" (emergency symptoms), "questions_for_doctor", and "overall_note" (reassuring note if all normal, or clarifying what is unclear if incomplete).
STRICT RULES: Never name any specific medicine or drug, never give doses, never tell the user to start/stop/change medicine, and never state a definite diagnosis.`
          : `Read this lab report carefully and respond completely in simple, calm, everyday English suitable for elderly patients in Pakistan.
Tasks:
1. Give a short clear report title in English (e.g., "Blood Test Report").
2. List every test found in the report with its exact value, unit, and normal_range as printed in the report. If any detail is unclear, write "Unclear" (never invent numbers).
3. Mark each test status strictly as "Normal", "Low", "High", or "Unknown".
4. Write a short, calm summary paragraph in plain everyday English explaining what the results show, ending with "${requiredDisclaimer}".
5. Set "disclaimer" to: "${requiredDisclaimer}".
6. Fill possible_conditions (maximum 4, ordered High -> Medium -> Low) ONLY from abnormal values in this report. Always use cautious wording ("may indicate", "could be associated with", "is commonly seen with") — NEVER state a definite diagnosis. Name the exact abnormal test(s) and value(s) in "based_on". If ALL results are Normal, return [] for possible_conditions.
7. Set "urgency" to "Routine", "See a doctor soon", or "Urgent" (set to "Urgent" if any value is critically abnormal), and explain why in "urgency_reason".
8. Fill "specialist" (type of doctor to see), "confirmatory_tests" (extra tests a doctor may order), "general_care" (diet, hydration, rest, lifestyle habits; NO medicine names), "treatment_overview" (general overview of how doctors usually manage such findings, such as lifestyle steps, monitoring, follow-up, or supplements/medication decided by a doctor; NO specific medicine/drug names, NO doses, NO instructions to start/stop/change medicines), "warning_signs" (symptoms needing urgent/emergency care), "questions_for_doctor", and "overall_note" (if all results are normal, give a clear reassuring note; if anything is incomplete or blurry, explain what is unclear).
STRICT RULES: Never name any specific drug or medicine, never suggest doses, never state a definite diagnosis.`;

      const outcome = await runStructuredGemini<{
        title?: string;
        tests?: Array<{
          name?: string;
          value?: string;
          unit?: string;
          normal_range?: string;
          normalRange?: string;
          status?: string;
        }>;
        summary?: string;
        disclaimer?: string;
        possible_conditions?: Array<{
          name?: string;
          likelihood?: string;
          based_on?: string;
          explanation?: string;
        }>;
        urgency?: string;
        urgency_reason?: string;
        specialist?: string;
        confirmatory_tests?: string[];
        general_care?: string[];
        treatment_overview?: string[];
        warning_signs?: string[];
        questions_for_doctor?: string[];
        overall_note?: string;
      }>({
        tag: 'explain-report',
        selectedModel,
        mimeType: normalizedMime,
        cleanBase64,
        prompt,
        responseSchema: LAB_REPORT_SCHEMA,
        systemInstruction: LAB_REPORT_SYSTEM_INSTRUCTION,
      });

      if (!outcome.ok) {
        res.status(422).json({
          code: outcome.code,
          finishReason: outcome.finishReason,
          error: outcome.error,
          rawText: outcome.rawText,
        });
        return;
      }

      const parsed = outcome.data;
      const tests = Array.isArray(parsed.tests)
        ? parsed.tests.map((t) => {
            const st = String(t.status || '').toLowerCase().trim();
            const normalizedStatus: 'normal' | 'low' | 'high' | 'unknown' =
              st === 'low'
                ? 'low'
                : st === 'high'
                ? 'high'
                : st === 'normal'
                ? 'normal'
                : 'unknown';
            return {
              name: String(t.name || (targetLang === 'ur' ? 'نامعلوم ٹیسٹ' : 'Unknown Test')),
              value: String(t.value || (targetLang === 'ur' ? 'واضح نہیں' : 'Unclear')),
              unit: String(t.unit || ''),
              normalRange: String(
                t.normal_range ?? t.normalRange ?? (targetLang === 'ur' ? 'واضح نہیں' : 'Unclear')
              ),
              status: normalizedStatus,
            };
          })
        : [];

      const allTestsNormal =
        tests.length > 0 && tests.every((item) => item.status === 'normal');

      const likelihoodRank: Record<'high' | 'medium' | 'low', number> = {
        high: 0,
        medium: 1,
        low: 2,
      };

      const possibleConditions = allTestsNormal
        ? []
        : Array.isArray(parsed.possible_conditions)
        ? parsed.possible_conditions
            .map((c) => {
              const lk = String(c?.likelihood || '').toLowerCase().trim();
              const likelihood: 'low' | 'medium' | 'high' =
                lk === 'high' ? 'high' : lk === 'medium' ? 'medium' : 'low';
              return {
                name: String(c?.name || '').trim(),
                likelihood,
                basedOn: String(c?.based_on || '').trim(),
                explanation: String(c?.explanation || '').trim(),
              };
            })
            .filter((c) => c.name.length > 0 && c.explanation.length > 0)
            .sort((a, b) => likelihoodRank[a.likelihood] - likelihoodRank[b.likelihood])
            .slice(0, 4)
        : [];

      const rawUrgency = String(parsed.urgency || '').toLowerCase().trim();
      const urgency: 'routine' | 'soon' | 'urgent' = allTestsNormal
        ? 'routine'
        : rawUrgency === 'urgent'
        ? 'urgent'
        : rawUrgency.includes('soon')
        ? 'soon'
        : 'routine';

      const toCleanList = (val: unknown): string[] =>
        Array.isArray(val)
          ? val.map((x) => String(x || '').trim()).filter((x) => x.length > 0)
          : [];

      let summary = String(parsed.summary || '').trim();
      if (!summary.includes(requiredDisclaimer)) {
        summary = summary ? `${summary}\n\n${requiredDisclaimer}` : requiredDisclaimer;
      }

      const defaultNormalNote =
        targetLang === 'ur'
          ? 'اس رپورٹ کے تمام درج ٹیسٹ نارمل حد کے اندر ہیں۔ اگر آپ کو کوئی علامات محسوس ہوں تو اپنے ڈاکٹر سے ضرور مشورہ کریں۔'
          : 'All listed values on this report appear within their normal ranges. If you have any symptoms, please still consult your doctor.';

      res.json({
        title: String(parsed.title || (targetLang === 'ur' ? 'لیب رپورٹ کی وضاحت' : 'Lab Report Explanation')),
        tests,
        summary,
        disclaimer: requiredDisclaimer,
        possibleConditions,
        urgency,
        urgencyReason: String(parsed.urgency_reason || '').trim(),
        specialist: String(parsed.specialist || '').trim(),
        confirmatoryTests: toCleanList(parsed.confirmatory_tests),
        generalCare: toCleanList(parsed.general_care),
        treatmentOverview: toCleanList(parsed.treatment_overview),
        warningSigns: toCleanList(parsed.warning_signs),
        questionsForDoctor: toCleanList(parsed.questions_for_doctor),
        overallNote:
          String(parsed.overall_note || '').trim() || (allTestsNormal ? defaultNormalNote : ''),
      });
    } catch (err) {
      const { status, code, message } = extractErrorStatus(err);
      console.error('[explain-report] API error:', {
        model: selectedModel,
        mimeType,
        status,
        code,
        err,
      });
      res.status(status).json({ code, error: message });
    }
  });

  app.post('/api/translate-text', async (req: Request, res: Response) => {
    const { text, targetLanguage, useFallbackModel } = req.body as {
      text?: string;
      targetLanguage?: 'ur' | 'en';
      useFallbackModel?: boolean;
    };
    const selectedModel = useFallbackModel ? FALLBACK_MODEL : PRIMARY_MODEL;

    try {
      const cleanInput = typeof text === 'string' ? text.trim() : '';
      if (!cleanInput) {
        res.status(400).json({ code: 'INVALID_REQUEST', error: 'Missing text to translate.' });
        return;
      }
      const targetLang = targetLanguage === 'ur' ? 'ur' : 'en';
      const prompt =
        targetLang === 'ur'
          ? `Translate the following health summary text into clear, warm, natural everyday Urdu (اردو) suitable for listening aloud by elderly patients in Pakistan. Keep numbers and medical units accurate and easy to pronounce. Do NOT use markdown symbols or emojis. Do NOT add diagnoses or medicine advice.\n\nText:\n${cleanInput}`
          : `Translate the following health summary text into clear, simple, natural everyday English suitable for listening aloud. Keep numbers and medical units accurate and easy to pronounce (for example "grams per deciliter" instead of "g/dL"). Do NOT use markdown symbols or emojis. Do NOT add diagnoses or medicine advice.\n\nText:\n${cleanInput}`;

      const outcome = await runStructuredGemini<{ translated_text?: string }>({
        tag: 'translate-text',
        selectedModel,
        prompt,
        responseSchema: TRANSLATE_TEXT_SCHEMA,
        systemInstruction: LAB_REPORT_SYSTEM_INSTRUCTION,
      });

      if (!outcome.ok) {
        res.status(422).json({
          code: outcome.code,
          finishReason: outcome.finishReason,
          error: outcome.error,
          rawText: outcome.rawText,
        });
        return;
      }

      const translatedText = String(outcome.data?.translated_text || '').trim();
      if (!translatedText) {
        res.status(422).json({ code: 'EMPTY_RESPONSE', error: 'Empty translation output.' });
        return;
      }

      res.json({ translatedText });
    } catch (err) {
      const { status, code, message } = extractErrorStatus(err);
      console.error('[translate-text] API error:', { model: selectedModel, status, code, err });
      res.status(status).json({ code, error: message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    const { text, language, voiceName, useFallbackModel } = req.body as {
      text?: string;
      language?: 'ur' | 'en';
      voiceName?: string;
      useFallbackModel?: boolean;
    };
    const selectedModel = useFallbackModel ? FALLBACK_TTS_MODEL : PRIMARY_TTS_MODEL;

    try {
      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (!cleanText) {
        res.status(400).json({ code: 'INVALID_REQUEST', error: 'Missing text for speech.' });
        return;
      }

      const targetLang = language === 'ur' ? 'ur' : 'en';
      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const resolvedVoice =
        voiceName && allowedVoices.includes(voiceName) ? voiceName : 'Kore';

      const ttsAi = getTtsGeminiClient();
      const response = await withTimeout(
        ttsAi.models.generateContent({
          model: selectedModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style:
                      targetLang === 'ur'
                        ? 'Warm, gentle, clear Urdu voice speaking clearly at a comfortable pace for elderly listeners'
                        : 'Warm, gentle, clear English voice speaking clearly at a comfortable pace for elderly listeners',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: resolvedVoice },
              },
            },
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const audioBase64 = inlineData?.data;
      const mimeType = inlineData?.mimeType || 'audio/wav';

      if (!audioBase64) {
        res.status(422).json({
          code: 'EMPTY_RESPONSE',
          error: 'TTS did not return audio data.',
        });
        return;
      }

      res.json({ audioBase64, mimeType });
    } catch (err) {
      const { status, code, message } = extractErrorStatus(err);
      console.error('[tts] API error:', { model: selectedModel, status, code, err });
      res.status(status).json({ code, error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sehat Reminder server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
