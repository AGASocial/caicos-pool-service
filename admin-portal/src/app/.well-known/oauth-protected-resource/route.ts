/**
 * RFC 9728 Protected Resource Metadata for the Cadenza MCP resource.
 */
import { NextResponse } from 'next/server';
import {
  generateProtectedResourceMetadata,
  metadataCorsOptionsRequestHandler,
} from 'mcp-handler';
import { getAuthServerIssuer, getMcpResourceUrl } from '@/lib/mcp/config';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const body = generateProtectedResourceMetadata({
      authServerUrls: [getAuthServerIssuer()],
      resourceUrl: getMcpResourceUrl(),
    });
    return NextResponse.json(body, {
      headers: {
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'misconfigured',
        message: err instanceof Error ? err.message : 'PRM unavailable',
      },
      { status: 503 },
    );
  }
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
