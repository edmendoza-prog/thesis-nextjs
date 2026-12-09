import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export interface QuizRaceAiQuestion {
  q: string;
  a: string;
}

function getAnthropicApiKey(): string | null {
  const raw = process.env.ANTHROPIC_API_KEY || '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('your_')) return null;
  return trimmed;
}

function getOpenAiApiKey(): string | null {
  const raw = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY || '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'your_openai_api_key_here') return null;
  return trimmed;
}

function extractJsonArray(rawText: string): QuizRaceAiQuestion[] | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();

  const tryParse = (candidate: string): QuizRaceAiQuestion[] | null => {
    try {
      const parsed = JSON.parse(candidate);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.questions)
        ? parsed.questions
        : null;
      if (!list) return null;

      const cleaned = list
        .map((item: Record<string, unknown>) => ({
          q: String(item?.q ?? item?.question ?? '').trim(),
          a: String(item?.a ?? item?.answer ?? '').trim(),
        }))
        .filter((item: QuizRaceAiQuestion) => item.q.length > 0 && item.a.length > 0);

      return cleaned.length > 0 ? cleaned : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const codeBlock = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlock) {
    const fromBlock = tryParse(codeBlock[1].trim());
    if (fromBlock) return fromBlock;
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    const fromSlice = tryParse(trimmed.slice(firstBracket, lastBracket + 1));
    if (fromSlice) return fromSlice;
  }

  return null;
}

async function generateWithClaude(
  apiKey: string,
  prompt: string
): Promise<QuizRaceAiQuestion[] | null> {
  const model = (process.env.ANTHROPIC_MODEL || '').trim() || 'claude-3-5-haiku-latest';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.4,
        system:
          'You generate classroom quiz questions. Respond with ONLY a valid JSON array of objects in the exact shape [{"q":"...","a":"..."}]. Do not include markdown fences or any extra commentary.',
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Claude API error (${response.status}): ${errText}`);
    }

    const data = await response.json();
    const contentBlocks = Array.isArray(data?.content) ? data.content : [];
    const text = contentBlocks
      .filter((b: { type?: string }) => b?.type === 'text')
      .map((b: { text?: string }) => String(b?.text ?? ''))
      .join('\n');

    return extractJsonArray(text);
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithOpenAi(
  apiKey: string,
  prompt: string
): Promise<QuizRaceAiQuestion[] | null> {
  const envModel = (process.env.OPENAI_MODEL || '').trim();
  const candidates = [
    envModel && !envModel.includes('luna') && !envModel.includes('your_') ? envModel : null,
    'gpt-4o-mini',
    'gpt-4.1-mini',
  ].filter((m): m is string => Boolean(m));

  for (const model of [...new Set(candidates)]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.4,
          messages: [
            {
              role: 'system',
              content:
                'You generate classroom quiz questions. Respond with ONLY a valid JSON array of objects in the exact shape [{"q":"...","a":"..."}]. Do not include markdown fences or any extra commentary.',
            },
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (!response.ok) {
        if (response.status === 404 || response.status === 400) continue;
        throw new Error(`OpenAI API error (${response.status})`);
      }

      const data = await response.json();
      const text = String(data?.choices?.[0]?.message?.content ?? '');
      const parsed = extractJsonArray(text);
      if (parsed && parsed.length > 0) {
        return parsed;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function buildFallbackQuestions(
  topic: string,
  gradeLevel: string,
  count: number,
  language: string
): QuizRaceAiQuestion[] {
  const isFilipino = /filipino|tagalog/i.test(language);
  const levelLabel = gradeLevel || 'Elementary';
  const templates: QuizRaceAiQuestion[] = isFilipino
    ? [
        { q: `Ano ang pangunahing paksa tungkol sa ${topic} (${levelLabel})?`, a: topic },
        { q: `Magbigay ng isang halimbawa ng konsepto sa ${topic}.`, a: `Halimbawa ng ${topic}` },
        { q: `Bakit mahalagang pag-aralan ang ${topic}?`, a: 'Upang madagdagan ang kaalaman' },
        { q: `Anong asignatura o larangan ang kaugnay ng ${topic}?`, a: topic },
        { q: `Sa ${topic}, ano ang unang hakbang sa pag-unawa nito?`, a: 'Pagbabasa at pagsasanay' },
      ]
    : [
        { q: `What is the main topic of this ${levelLabel} quiz?`, a: topic },
        { q: `Name one key concept related to ${topic}.`, a: topic },
        { q: `Which subject area explores ${topic}?`, a: topic },
        { q: `True or False: ${topic} is an important concept for ${levelLabel} learners.`, a: 'True' },
        { q: `Give one short keyword connected to ${topic}.`, a: topic },
      ];

  return Array.from({ length: count }).map((_, idx) => {
    const base = templates[idx % templates.length];
    return {
      q: idx >= templates.length ? `${base.q} (#${idx + 1})` : base.q,
      a: base.a,
    };
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const topic = String(body?.topic ?? '').trim();
    const gradeLevel = String(body?.gradeLevel ?? 'Grade 1').trim() || 'Grade 1';
    const language = String(body?.language ?? 'English').trim() || 'English';
    const rawCount = Number(body?.count ?? 5);
    const count = Math.max(1, Math.min(20, Number.isFinite(rawCount) ? Math.round(rawCount) : 5));

    if (!topic) {
      return NextResponse.json(
        { error: 'Topic/Subject is required to generate questions.' },
        { status: 400 }
      );
    }

    const prompt = `Generate ${count} short, single-answer classroom quiz questions.

Topic/Subject: ${topic}
Grade/Level: ${gradeLevel}
Language: ${language}

Rules:
- Every question must be age-appropriate for ${gradeLevel} and written in ${language}.
- Every answer must be a short single answer (1 to 4 words, no multiple choice options, no long sentences).
- Return ONLY a JSON array in this exact format:
[{"q":"...","a":"..."}]`;

    const anthropicKey = getAnthropicApiKey();
    if (anthropicKey) {
      try {
        const claudeQuestions = await generateWithClaude(anthropicKey, prompt);
        if (claudeQuestions && claudeQuestions.length > 0) {
          return NextResponse.json({
            questions: claudeQuestions.slice(0, count),
            provider: 'claude',
          });
        }
      } catch (err) {
        console.warn('Claude generation failed, trying fallback provider:', err);
      }
    }

    const openAiKey = getOpenAiApiKey();
    if (openAiKey) {
      try {
        const openAiQuestions = await generateWithOpenAi(openAiKey, prompt);
        if (openAiQuestions && openAiQuestions.length > 0) {
          return NextResponse.json({
            questions: openAiQuestions.slice(0, count),
            provider: 'openai',
          });
        }
      } catch (err) {
        console.warn('OpenAI generation failed, using local fallback:', err);
      }
    }

    return NextResponse.json({
      questions: buildFallbackQuestions(topic, gradeLevel, count, language),
      provider: 'fallback',
    });
  } catch (error) {
    console.error('Quiz Race AI generation error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate questions' },
      { status: 500 }
    );
  }
}
