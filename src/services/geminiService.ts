import { tFor } from '../i18n/translations';
import type {
  LabTestItem,
  Language,
  PossibleCondition,
  ReportUrgency,
  ScannedPrescriptionItem,
} from '../types';

const FOUR_MB = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;

export type FailedStep =
  | 'file_read'
  | 'image_resize'
  | 'base64_conversion'
  | 'api_call'
  | 'json_parse';

export interface FileLogContext {
  feature: 'report_explainer' | 'prescription_scanner';
  fileName: string;
  fileType: string;
  fileSize: number;
  mimeTypeSent?: string;
}

function resolveMimeType(file: File): string {
  const rawType = (file.type || '').toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType) return rawType;

  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.heic')) return 'image/heic';
  if (lowerName.endsWith('.heif')) return 'image/heif';
  return '';
}

export function stripBase64DataPrefix(dataUrlOrBase64: string): string {
  return dataUrlOrBase64.replace(/^data:[^;]+;base64,/, '').trim();
}

function blobToRawBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const result = String(reader.result || '');
        const raw = stripBase64DataPrefix(result);
        if (!raw) {
          reject(new Error('EMPTY_BASE64'));
          return;
        }
        resolve(raw);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('FILE_READER_ERROR'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Inspects image dimensions and resizes any image larger than 1600px on the
 * longest side (or larger than 4 MB) to a JPEG (quality 0.85) on canvas.
 */
async function maybeResizeImageOnCanvas(
  file: File,
  resolvedMime: string
): Promise<{ base64: string; mimeType: string } | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      imageEl.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const longest = Math.max(width, height);
    const needsResize = longest > MAX_IMAGE_DIMENSION || file.size > FOUR_MB;

    if (!needsResize) {
      return null;
    }

    const scale = longest > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longest : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('CANVAS_CONTEXT_UNAVAILABLE');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const rawBase64 = stripBase64DataPrefix(dataUrl);
    if (!rawBase64) {
      throw new Error('EMPTY_RESIZED_BASE64');
    }
    return { base64: rawBase64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareFileForGemini(
  file: File,
  allowedMimes: string[],
  language: Language,
  feature: 'report_explainer' | 'prescription_scanner'
): Promise<{ base64: string; mimeType: string; logContext: FileLogContext }> {
  const dict = tFor(language);
  const resolvedMime = resolveMimeType(file);
  const logContext: FileLogContext = {
    feature,
    fileName: file.name,
    fileType: file.type || '(empty)',
    fileSize: file.size,
    mimeTypeSent: resolvedMime,
  };

  if (!resolvedMime || !allowedMimes.includes(resolvedMime)) {
    console.error(`[${feature}] Failed step: file_read (unsupported file type)`, logContext);
    throw new Error(dict.ai.unsupportedFileError);
  }

  if (resolvedMime === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      console.error(`[${feature}] Failed step: file_read (PDF exceeds 10MB limit)`, logContext);
      throw new Error(dict.ai.fileTooLargeError);
    }
    try {
      const base64 = await blobToRawBase64(file);
      return { base64, mimeType: 'application/pdf', logContext };
    } catch (err) {
      console.error(`[${feature}] Failed step: base64_conversion`, { ...logContext, err });
      throw new Error(dict.ai.unreadableResultError);
    }
  }

  // Always check image dimensions and resize any image > 1600px on longest side (or > 4MB)
  try {
    const resized = await maybeResizeImageOnCanvas(file, resolvedMime);
    if (resized) {
      logContext.mimeTypeSent = resized.mimeType;
      return { base64: resized.base64, mimeType: resized.mimeType, logContext };
    }
  } catch (err) {
    console.error(`[${feature}] Failed step: image_resize`, { ...logContext, err });
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(dict.ai.fileTooLargeError);
    }
    // Fall back to direct base64 read if browser cannot decode via <img> (e.g., HEIC)
  }

  if (file.size > MAX_PDF_BYTES) {
    console.error(`[${feature}] Failed step: file_read (image exceeds 10MB limit)`, logContext);
    throw new Error(dict.ai.fileTooLargeError);
  }

  try {
    const base64 = await blobToRawBase64(file);
    return { base64, mimeType: resolvedMime, logContext };
  } catch (err) {
    console.error(`[${feature}] Failed step: base64_conversion`, { ...logContext, err });
    throw new Error(dict.ai.unreadableResultError);
  }
}

function stripMarkdownFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json|JSON)?\s*\n?/, '');
    cleaned = cleaned.replace(/\n?```\s*$/, '');
  }
  return cleaned.trim();
}

function extractJsonSubstring(raw: string): string {
  const cleaned = stripMarkdownFences(raw);
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');

  let startIdx = -1;
  let openChar: '{' | '[' = '{';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    startIdx = firstObj;
    openChar = '{';
  } else if (firstArr !== -1) {
    startIdx = firstArr;
    openChar = '[';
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
 * Repairs truncated JSON by closing open strings, trimming dangling
 * partial tokens/keys, and closing remaining arrays/objects.
 */
export function repairTruncatedJson<T>(rawText: string): T {
  const stripped = stripMarkdownFences(rawText);
  const firstObj = stripped.indexOf('{');
  const firstArr = stripped.indexOf('[');
  const startIdx =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)
      ? firstObj
      : firstArr;

  if (startIdx === -1) {
    throw new SyntaxError('No JSON root delimiter found');
  }

  const candidate = extractJsonSubstring(stripped);
  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Proceed to structural repair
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

    out = out.replace(/[\s,]+$/, '');

    if (out.endsWith(':')) {
      out = `${out} null`;
    } else if (stack[stack.length - 1] === '{' && out.endsWith('"')) {
      const quoteCloseIdx = out.length - 1;
      let quoteOpenIdx = -1;
      for (let i = quoteCloseIdx - 1; i >= 0; i--) {
        if (out[i] === '"') {
          let backslashes = 0;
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
      out = out.replace(/(:\s*|,\s*|\[\s*)(?:t|tr|tru|f|fa|fal|fals|n|nu|nul|-|\d+\.)$/, '$1null');
    }

    out = out.replace(/[\s,]+$/, '');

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

  const sliceFromStart = stripped.slice(startIdx);
  const repaired = closeOpenStructures(sliceFromStart);
  try {
    return JSON.parse(repaired) as T;
  } catch {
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
        // Continue trimming
      }
    }
    throw new SyntaxError('Unable to parse or repair JSON response');
  }
}

export function parseRobustJson<T>(rawText: string): T {
  const candidate = extractJsonSubstring(rawText);
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return repairTruncatedJson<T>(rawText);
  }
}

export function extractReadablePlainText(rawText: string): string | null {
  const stripped = stripMarkdownFences(rawText);
  if (!stripped) return null;

  // Prefer extracting the "summary" field if partial JSON contains it
  const summaryMatch = stripped.match(/"summary"\s*:\s*"((?:\\.|[^"\\])*)/);
  if (summaryMatch && summaryMatch[1]) {
    const unescaped = summaryMatch[1]
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .trim();
    if (unescaped.length >= 20) {
      return unescaped;
    }
  }

  // If it does not look like JSON, treat it directly as plain-text explanation
  if (!stripped.startsWith('{') && !stripped.startsWith('[')) {
    return stripped.length >= 20 ? stripped : null;
  }

  // Strip JSON boilerplate keys and punctuation to salvage any readable explanation
  const cleaned = stripped
    .replace(/"(?:title|tests|name|value|unit|normal_range|normalRange|status|summary|disclaimer|medicines|dose|times_per_day|duration_days|with_food)"\s*:/g, ' ')
    .replace(/[{}\[\]"]+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 24) return null;
  // Reject strings that are just error codes or placeholders
  if (/^[\s,.:;-]+$/.test(cleaned)) return null;
  return cleaned;
}

export interface GeminiCallOptions<TResult = unknown> {
  language: Language;
  feature?: 'report' | 'prescription' | 'tts' | 'translate';
  onStatus?: (statusText: string) => void;
  backoffBaseMs?: number;
  fetchFn?: typeof fetch;
  logContext?: Partial<FileLogContext>;
  onRecoverFromRawText?: (rawText: string, finishReason: string) => TResult | null;
}

class NonRetryableGeminiError extends Error {
  status: number;
  constructor(status: number, friendlyMessage: string) {
    super(friendlyMessage);
    this.status = status;
  }
}

class RetryableGeminiError extends Error {
  kind: 'busy' | 'network' | 'incomplete';
  rawText?: string;
  finishReason?: string;
  constructor(
    kind: 'busy' | 'network' | 'incomplete',
    friendlyMessage: string,
    rawText?: string,
    finishReason?: string
  ) {
    super(friendlyMessage);
    this.kind = kind;
    this.rawText = rawText;
    this.finishReason = finishReason;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableBusyStatus(status: number): boolean {
  return status === 503 || status === 429 || status === 500 || status === 502 || status === 504;
}

/**
 * Shared resilience wrapper for every Gemini API call:
 * - Retries up to 3 times on ANY retryable failure (503, 429, 5xx, network error,
 *   empty response, non-STOP finishReason, or JSON parse failure) with 1s, 2s, 4s delays (+ jitter)
 * - Shows clear localized progress ("Reading your report, attempt 2 of 3...")
 * - Never retries on 400, 403, 413, or 415 errors
 * - Falls back once to alternative multimodal Gemini Flash model (gemini-4-hydrogen)
 * - If all retries fail and readable plain text (or repairable data) exists in the raw response,
 *   invokes onRecoverFromRawText so the caller can present a graceful fallback instead of an error
 */
export async function callGeminiWithResilience<TResult>(
  endpoint: string,
  payload: Record<string, unknown>,
  options: GeminiCallOptions<TResult>
): Promise<TResult> {
  const {
    language,
    feature = 'report',
    onStatus,
    backoffBaseMs = 1000,
    fetchFn = fetch,
    logContext,
    onRecoverFromRawText,
  } = options;
  const dict = tFor(language);
  const maxRetries = 3;

  const attemptTemplate =
    feature === 'prescription' ? dict.ai.attemptPrescription : dict.ai.attemptReport;
  const formatAttemptStatus = (attemptNum: number) =>
    attemptTemplate
      .replace('{attempt}', String(Math.min(attemptNum, maxRetries)))
      .replace('{max}', String(maxRetries));

  let lastRawText = '';
  let lastFinishReason = '';

  const invokeOnce = async (useFallbackModel: boolean): Promise<TResult> => {
    let response: Response;
    try {
      response = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, useFallbackModel }),
      });
    } catch (err) {
      console.error(`[Gemini:${endpoint}] Failed step: api_call (network error)`, {
        ...logContext,
        useFallbackModel,
        httpStatus: 0,
        err,
      });
      throw new RetryableGeminiError('network', dict.ai.networkError);
    }

    let rawText = '';
    try {
      rawText = await response.text();
    } catch (err) {
      console.error(`[Gemini:${endpoint}] Failed step: api_call (failed reading response body)`, {
        ...logContext,
        useFallbackModel,
        httpStatus: response.status,
        err,
      });
      throw new RetryableGeminiError('network', dict.ai.networkError);
    }

    if (!response.ok) {
      let serverCode = '';
      let serverRawText = '';
      let serverFinishReason = '';
      try {
        const errJson = parseRobustJson<{
          code?: string;
          rawText?: string;
          finishReason?: string;
        }>(rawText);
        serverCode = errJson.code || '';
        serverRawText = errJson.rawText || '';
        serverFinishReason = errJson.finishReason || '';
      } catch {
        // Non-JSON error response
      }

      if (
        response.status === 422 ||
        serverCode === 'JSON_PARSE_FAILED' ||
        serverCode === 'INCOMPLETE_RESPONSE' ||
        serverCode === 'EMPTY_RESPONSE'
      ) {
        if (serverRawText) lastRawText = serverRawText;
        if (serverFinishReason) lastFinishReason = serverFinishReason;
        console.error(`[Gemini:${endpoint}] Failed step: json_parse`, {
          ...logContext,
          useFallbackModel,
          httpStatus: response.status,
          serverCode,
          finishReason: serverFinishReason || 'UNKNOWN',
          rawResponseText: serverRawText || rawText,
        });
        throw new RetryableGeminiError(
          'incomplete',
          dict.ai.unreadableResultError,
          serverRawText,
          serverFinishReason
        );
      }

      console.error(`[Gemini:${endpoint}] Failed step: api_call`, {
        ...logContext,
        useFallbackModel,
        httpStatus: response.status,
        rawResponseText: rawText,
      });

      if (response.status === 415 || serverCode === 'UNSUPPORTED_FILE') {
        throw new NonRetryableGeminiError(response.status, dict.ai.unsupportedFileError);
      }
      if (response.status === 413 || serverCode === 'FILE_TOO_LARGE') {
        throw new NonRetryableGeminiError(response.status, dict.ai.fileTooLargeError);
      }
      if (response.status === 400 || response.status === 404) {
        throw new NonRetryableGeminiError(response.status, dict.ai.unreadableResultError);
      }
      if (response.status === 403 || response.status === 401) {
        throw new NonRetryableGeminiError(response.status, dict.ai.permissionError);
      }
      if (isRetryableBusyStatus(response.status)) {
        throw new RetryableGeminiError('busy', dict.ai.busyError);
      }
      throw new NonRetryableGeminiError(response.status, dict.ai.unreadableResultError);
    }

    try {
      return parseRobustJson<TResult>(rawText);
    } catch (err) {
      if (rawText.trim()) lastRawText = rawText;
      console.error(`[Gemini:${endpoint}] Failed step: json_parse`, {
        ...logContext,
        useFallbackModel,
        httpStatus: response.status,
        rawResponseText: rawText,
        err,
      });
      throw new RetryableGeminiError('incomplete', dict.ai.unreadableResultError, rawText);
    }
  };

  let lastError: Error = new Error(dict.ai.busyError);
  let retryCount = 0;

  onStatus?.(formatAttemptStatus(1));

  while (retryCount <= maxRetries) {
    try {
      return await invokeOnce(false);
    } catch (err) {
      if (err instanceof NonRetryableGeminiError) {
        throw new Error(err.message);
      }

      lastError = err instanceof Error ? err : new Error(dict.ai.busyError);
      retryCount++;
      if (retryCount > maxRetries) {
        break;
      }

      // Show attempt 2 of 3, attempt 3 of 3, and on 3rd retry wait show attempt 3 of 3
      onStatus?.(formatAttemptStatus(retryCount + 1));
      const baseDelay = backoffBaseMs * Math.pow(2, retryCount - 1);
      const jitter = Math.floor(Math.random() * Math.min(350, Math.max(10, backoffBaseMs * 0.3)));
      await sleep(baseDelay + jitter);
    }
  }

  // Fallback to alternative multimodal Gemini Flash model (gemini-4-hydrogen)
  // and if it hits a transient 503/429/network error, give primary model 2 final shots
  onStatus?.(dict.ai.tryingFallback);
  const fallbackSequence: boolean[] = [true, false, false];
  let finalError: Error = lastError;

  for (let fIdx = 0; fIdx < fallbackSequence.length; fIdx++) {
    const useFallback = fallbackSequence[fIdx];
    try {
      return await invokeOnce(useFallback);
    } catch (fallbackErr) {
      if (fallbackErr instanceof NonRetryableGeminiError) {
        throw new Error(fallbackErr.message);
      }
      finalError = fallbackErr instanceof Error ? fallbackErr : lastError;

      const isBusyOrNetwork =
        fallbackErr instanceof RetryableGeminiError &&
        (fallbackErr.kind === 'busy' || fallbackErr.kind === 'network');

      if (!isBusyOrNetwork || fIdx === fallbackSequence.length - 1) {
        break;
      }

      const extraDelay = Math.min(4000, backoffBaseMs * (fIdx + 2));
      await sleep(extraDelay);
    }
  }

  // Graceful plain-text or repaired JSON recovery when all retries exhausted
  if (lastRawText && onRecoverFromRawText) {
    const recovered = onRecoverFromRawText(lastRawText, lastFinishReason);
    if (recovered !== null) {
      return recovered;
    }
  }

  throw new Error(finalError.message);
}

export async function scanPrescriptionImage(
  file: File,
  language: Language = 'en',
  onStatus?: (statusText: string) => void
): Promise<ScannedPrescriptionItem[]> {
  const { base64, mimeType, logContext } = await prepareFileForGemini(
    file,
    ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
    language,
    'prescription_scanner'
  );

  const data = await callGeminiWithResilience<{ medicines?: ScannedPrescriptionItem[] } | ScannedPrescriptionItem[]>(
    '/api/scan-prescription',
    { imageBase64: base64, mimeType, language },
    {
      language,
      feature: 'prescription',
      onStatus,
      logContext,
      onRecoverFromRawText: (rawText) => {
        try {
          const repaired = repairTruncatedJson<{ medicines?: ScannedPrescriptionItem[] } | ScannedPrescriptionItem[]>(
            rawText
          );
          const list = Array.isArray(repaired)
            ? repaired
            : Array.isArray(repaired?.medicines)
            ? repaired.medicines
            : [];
          const valid = list.filter((m) => m && typeof m.name === 'string' && m.name.trim().length > 0);
          return valid.length > 0 ? { medicines: valid } : null;
        } catch {
          return null;
        }
      },
    }
  );

  if (Array.isArray(data)) return data;
  return Array.isArray(data.medicines) ? data.medicines : [];
}

export interface ExplainedReportResponse {
  title: string;
  tests: LabTestItem[];
  summary: string;
  disclaimer: string;
  possibleConditions: PossibleCondition[];
  urgency: ReportUrgency;
  urgencyReason: string;
  specialist: string;
  confirmatoryTests: string[];
  generalCare: string[];
  treatmentOverview: string[];
  warningSigns: string[];
  questionsForDoctor: string[];
  overallNote: string;
}

function normalizeLabTests(rawTests: unknown, language: Language): LabTestItem[] {
  if (!Array.isArray(rawTests)) return [];
  const unknownName = language === 'ur' ? 'نامعلوم ٹیسٹ' : 'Unknown Test';
  const unclearVal = language === 'ur' ? 'واضح نہیں' : 'Unclear';
  return rawTests
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((t) => {
      const st = String(t.status || '').toLowerCase().trim();
      const status: LabTestItem['status'] =
        st === 'low' ? 'low' : st === 'high' ? 'high' : st === 'normal' ? 'normal' : 'unknown';
      return {
        name: String(t.name || unknownName),
        value: String(t.value || unclearVal),
        unit: String(t.unit || ''),
        normalRange: String(t.normal_range ?? t.normalRange ?? unclearVal),
        status,
      };
    });
}

function normalizePossibleConditions(raw: unknown): PossibleCondition[] {
  if (!Array.isArray(raw)) return [];
  const rank: Record<'high' | 'medium' | 'low', number> = { high: 0, medium: 1, low: 2 };
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((c) => {
      const lk = String(c.likelihood || '').toLowerCase().trim();
      const likelihood: PossibleCondition['likelihood'] =
        lk === 'high' ? 'high' : lk === 'medium' ? 'medium' : 'low';
      return {
        name: String(c.name || '').trim(),
        likelihood,
        basedOn: String(c.basedOn ?? c.based_on ?? '').trim(),
        explanation: String(c.explanation || '').trim(),
      };
    })
    .filter((c) => c.name.length > 0 && c.explanation.length > 0)
    .sort((a, b) => rank[a.likelihood] - rank[b.likelihood])
    .slice(0, 4);
}

function normalizeUrgency(raw: unknown): ReportUrgency {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'urgent') return 'urgent';
  if (s === 'soon' || s.includes('soon')) return 'soon';
  return 'routine';
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => String(x || '').trim()).filter((x) => x.length > 0);
}

export async function explainLabReportFile(
  file: File,
  language: Language = 'en',
  onStatus?: (statusText: string) => void
): Promise<ExplainedReportResponse> {
  const dict = tFor(language);
  const { base64, mimeType, logContext } = await prepareFileForGemini(
    file,
    ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
    language,
    'report_explainer'
  );

  const data = await callGeminiWithResilience<
    Partial<ExplainedReportResponse> & Record<string, unknown>
  >(
    '/api/explain-report',
    { fileBase64: base64, mimeType, language },
    {
      language,
      feature: 'report',
      onStatus,
      logContext,
      onRecoverFromRawText: (rawText) => {
        // 1. Try repairing truncated structured JSON first
        try {
          const repaired = repairTruncatedJson<Record<string, unknown>>(rawText);
          const tests = normalizeLabTests(repaired.tests, language);
          let summary = String(repaired.summary || '').trim();
          if (tests.length > 0 || summary.length >= 20) {
            if (!summary.includes(dict.reports.disclaimer)) {
              summary = summary ? `${summary}\n\n${dict.reports.disclaimer}` : dict.reports.disclaimer;
            }
            return {
              title: String(repaired.title || dict.reports.fallbackTitle),
              tests,
              summary,
              disclaimer: dict.reports.disclaimer,
              possibleConditions: normalizePossibleConditions(
                repaired.possibleConditions ?? repaired.possible_conditions
              ),
              urgency: normalizeUrgency(repaired.urgency),
              urgencyReason: String(repaired.urgencyReason ?? repaired.urgency_reason ?? '').trim(),
              specialist: String(repaired.specialist ?? '').trim(),
              confirmatoryTests: normalizeStringArray(
                repaired.confirmatoryTests ?? repaired.confirmatory_tests
              ),
              generalCare: normalizeStringArray(repaired.generalCare ?? repaired.general_care),
              treatmentOverview: normalizeStringArray(
                repaired.treatmentOverview ?? repaired.treatment_overview
              ),
              warningSigns: normalizeStringArray(repaired.warningSigns ?? repaired.warning_signs),
              questionsForDoctor: normalizeStringArray(
                repaired.questionsForDoctor ?? repaired.questions_for_doctor
              ),
              overallNote: String(repaired.overallNote ?? repaired.overall_note ?? '').trim(),
            };
          }
        } catch {
          // Fall through to plain-text recovery
        }

        // 2. Fallback to readable plain text with medical disclaimer
        const plainText = extractReadablePlainText(rawText);
        if (!plainText) return null;
        const summaryWithDisclaimer = plainText.includes(dict.reports.disclaimer)
          ? plainText
          : `${plainText}\n\n${dict.reports.disclaimer}`;
        return {
          title: dict.reports.fallbackTitle,
          tests: [],
          summary: summaryWithDisclaimer,
          disclaimer: dict.reports.disclaimer,
          possibleConditions: [],
          urgency: 'routine',
          urgencyReason: '',
          specialist: '',
          confirmatoryTests: [],
          generalCare: [],
          treatmentOverview: [],
          warningSigns: [],
          questionsForDoctor: [],
          overallNote: '',
        };
      },
    }
  );

  const tests = normalizeLabTests(data.tests, language);
  const allNormal = tests.length > 0 && tests.every((item) => item.status === 'normal');

  return {
    title: data.title || dict.reports.fallbackTitle,
    tests,
    summary: data.summary || '',
    disclaimer: data.disclaimer || dict.reports.disclaimer,
    possibleConditions: allNormal
      ? []
      : normalizePossibleConditions(data.possibleConditions ?? data.possible_conditions),
    urgency: allNormal ? 'routine' : normalizeUrgency(data.urgency),
    urgencyReason: String(data.urgencyReason ?? data.urgency_reason ?? '').trim(),
    specialist: String(data.specialist ?? '').trim(),
    confirmatoryTests: normalizeStringArray(data.confirmatoryTests ?? data.confirmatory_tests),
    generalCare: normalizeStringArray(data.generalCare ?? data.general_care),
    treatmentOverview: normalizeStringArray(data.treatmentOverview ?? data.treatment_overview),
    warningSigns: normalizeStringArray(data.warningSigns ?? data.warning_signs),
    questionsForDoctor: normalizeStringArray(data.questionsForDoctor ?? data.questions_for_doctor),
    overallNote: String(data.overallNote ?? data.overall_note ?? '').trim(),
  };
}

export async function translateTextForSpeech(
  text: string,
  targetLanguage: Language,
  fetchFn: typeof fetch = fetch
): Promise<string> {
  const res = await callGeminiWithResilience<{ translatedText?: string }>(
    '/api/translate-text',
    { text, targetLanguage },
    {
      language: targetLanguage,
      feature: 'translate',
      backoffBaseMs: 800,
      fetchFn,
    }
  );
  return String(res.translatedText || text).trim();
}

export async function synthesizeSpeechChunk(
  text: string,
  language: Language,
  voiceName: string = 'Kore',
  fetchFn: typeof fetch = fetch
): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await callGeminiWithResilience<{ audioBase64?: string; mimeType?: string }>(
    '/api/tts',
    { text, language, voiceName },
    {
      language,
      feature: 'tts',
      backoffBaseMs: 800,
      fetchFn,
    }
  );
  if (!res.audioBase64) {
    throw new Error('EMPTY_TTS_AUDIO');
  }
  return {
    audioBase64: res.audioBase64,
    mimeType: res.mimeType || 'audio/wav',
  };
}
