/**
 * OpenAI Apps domain verification challenge (set OPENAI_APPS_CHALLENGE when publishing).
 */
import { NextResponse } from 'next/server';
import { getOpenAiAppsChallenge } from '@/lib/mcp/config';

export const runtime = 'nodejs';

export async function GET() {
  const token = getOpenAiAppsChallenge();
  if (!token) {
    return new NextResponse('Not configured', { status: 404 });
  }
  return new NextResponse(token, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
